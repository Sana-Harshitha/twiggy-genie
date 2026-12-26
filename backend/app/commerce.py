"""Why this file exists: implement deterministic restaurant, cart, checkout, and order business rules."""

import math
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Literal

from sqlalchemy.orm import Session, joinedload

from app.guardrails import (
    check_dish_allowed,
    check_restaurant_open,
    matching_saved_allergens,
    requires_high_value_reconfirmation,
    sanitize_description,
)
from app.models import CartItem, Dish, Order, OrderConfirmation, Restaurant, User

CONFIRMATION_TTL_MINUTES = 5
ORDER_STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
AVG_SPEED_KMPH = 24.0
DishSortBy = Literal["relevance", "price-asc", "price-desc", "eta", "rating"]

CITY_COORDS: dict[str, tuple[float, float]] = {
    "bengaluru": (12.9716, 77.5946),
    "mumbai": (19.0760, 72.8777),
    "delhi": (28.6139, 77.2090),
    "hyderabad": (17.3850, 78.4867),
    "chennai": (13.0827, 80.2707),
    "pune": (18.5204, 73.8567),
}


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def compute_eta_minutes(
    restaurant: Restaurant,
    user: User,
    max_prep_minutes: int = 20,
    city: str | None = None,
) -> int:
    if user.lat is not None and user.lng is not None:
        u_lat, u_lng = float(user.lat), float(user.lng)
    else:
        u_lat, u_lng = CITY_COORDS.get((city or user.city or "").strip().lower(), (restaurant.lat, restaurant.lng))
    dist_km = haversine_km(float(restaurant.lat), float(restaurant.lng), u_lat, u_lng)
    travel_minutes = (dist_km / AVG_SPEED_KMPH) * 60.0
    return max(10, int(math.ceil(max_prep_minutes + travel_minutes)))


def compute_distance_km(restaurant: Restaurant, user: User, city: str | None = None) -> float | None:
    if user.lat is not None and user.lng is not None:
        u_lat, u_lng = float(user.lat), float(user.lng)
    else:
        coordinates = CITY_COORDS.get((city or user.city or "").strip().lower())
        if coordinates is None:
            return None
        u_lat, u_lng = coordinates
    return round(haversine_km(float(restaurant.lat), float(restaurant.lng), u_lat, u_lng), 2)


def simulate_order_status(order: Order, db: Session) -> str:
    if order.status == "CANCELLED":
        return "CANCELLED"
    placed_at = _as_utc(order.placed_at) or _utc_now()
    elapsed_seconds = max(0.0, (_utc_now() - placed_at).total_seconds())
    stage_idx = min(len(ORDER_STAGES) - 1, int(elapsed_seconds // 45))
    new_status = ORDER_STAGES[stage_idx]
    if new_status != order.status:
        order.status = new_status
        db.commit()
        db.refresh(order)
    return order.status


def search_restaurants(
    db: Session,
    user: User,
    city: str | None = None,
    cuisine: str | None = None,
    min_rating: float | None = None,
    max_price_band: int | None = None,
    include_closed: bool = False,
) -> list[dict[str, Any]]:
    query = db.query(Restaurant)
    target_city = (city or user.city or "").strip()
    if target_city:
        query = query.filter(Restaurant.city.ilike(target_city))
    if cuisine:
        query = query.filter(Restaurant.cuisine.ilike(f"%{cuisine.strip()}%"))
    if min_rating is not None:
        query = query.filter(Restaurant.rating >= float(min_rating))
    if max_price_band is not None:
        query = query.filter(Restaurant.price_band <= int(max_price_band))
    if not include_closed:
        query = query.filter(Restaurant.is_open.is_(True))

    restaurants = query.order_by(Restaurant.rating.desc(), Restaurant.id.asc()).all()
    return [
        {
            "id": restaurant.id,
            "name": restaurant.name,
            "city": restaurant.city,
            "cuisine": restaurant.cuisine,
            "rating": restaurant.rating,
            "open_hours": restaurant.open_hours,
            "is_open": restaurant.is_open,
            "price_band": restaurant.price_band,
            "eta_minutes": compute_eta_minutes(restaurant, user),
            "description": sanitize_description(restaurant.description),
        }
        for restaurant in restaurants
    ]


def get_menu(
    db: Session,
    user: User,
    restaurant_id: str,
    max_price: float | None = None,
    max_spice_level: int | None = None,
    only_allowed: bool = False,
) -> dict[str, Any]:
    restaurant = db.get(Restaurant, restaurant_id)
    if not restaurant:
        raise ValueError(f"Restaurant {restaurant_id} not found.")

    query = db.query(Dish).filter(Dish.restaurant_id == restaurant_id)
    if max_price is not None:
        query = query.filter(Dish.price <= float(max_price))
    if max_spice_level is not None:
        query = query.filter(Dish.spice_level <= int(max_spice_level))
    dishes = query.order_by(Dish.id.asc()).all()
    items: list[dict[str, Any]] = []
    excluded_dish_count = 0
    excluded_allergens: set[str] = set()
    saved_allergens = {
        allergen.strip().lower()
        for allergen in (user.allergens or [])
        if isinstance(allergen, str) and allergen.strip()
    }
    for dish in dishes:
        conflicts = matching_saved_allergens(dish, user.allergens)
        if str(getattr(dish, "veg_type", "") or "").strip().lower() == "egg" and "egg" in saved_allergens:
            conflicts.add("egg")
        if conflicts:
            excluded_dish_count += 1
            excluded_allergens.update(conflicts)
            continue
        allowed, reasons = check_dish_allowed(dish, diet=user.diet, allergens=user.allergens)
        if only_allowed and not allowed:
            continue
        items.append(
            {
                "id": dish.id,
                "dish_id": dish.id,
                "restaurant_id": dish.restaurant_id,
                "name": dish.name,
                "diet_type": dish.veg_type,
                "veg_type": dish.veg_type,
                "jain_friendly": dish.jain_friendly,
                "spice_level": dish.spice_level,
                "allergens": list(dish.allergens or []),
                "price": float(dish.price),
                "price_inr": float(dish.price),
                "prep_minutes": dish.prep_minutes,
                "eta_minutes": compute_eta_minutes(
                    restaurant,
                    user,
                    max_prep_minutes=int(dish.prep_minutes),
                ),
                "distance_km": compute_distance_km(restaurant, user),
                "rating": float(dish.rating),
                "restaurant_name": restaurant.name,
                "restaurant_rating": float(restaurant.rating),
                "city": restaurant.city,
                "variant": getattr(dish, "variant", None),
                "allowed_for_profile": allowed,
                "guardrail_reasons": reasons,
            }
        )

    return {
        "restaurant": {
            "id": restaurant.id,
            "name": restaurant.name,
            "city": restaurant.city,
            "cuisine": restaurant.cuisine,
            "is_open": restaurant.is_open,
            "open_hours": restaurant.open_hours,
            "rating": restaurant.rating,
            "distance_km": compute_distance_km(restaurant, user),
            "eta_minutes": compute_eta_minutes(
                restaurant,
                user,
                max_prep_minutes=max((int(dish.prep_minutes) for dish in dishes), default=20),
            ),
            "description": sanitize_description(restaurant.description),
        },
        "dishes": items,
        "excluded_dish_count": excluded_dish_count,
        "excluded_allergens": sorted(excluded_allergens),
    }


def search_dishes(
    db: Session,
    user: User,
    city: str | None = None,
    diet: str | None = None,
    max_price: float | None = None,
    under_budget: bool = False,
    min_rating: float | None = None,
    restaurant_id: str | None = None,
    sort_by: DishSortBy = "relevance",
    offset: int = 0,
    limit: int = 20,
) -> dict[str, Any]:
    target_city = (city or user.city or "").strip()
    price_limit = max_price
    if under_budget:
        price_limit = min(price_limit, float(user.budget)) if price_limit is not None else float(user.budget)

    query = (
        db.query(Dish, Restaurant)
        .join(Restaurant, Dish.restaurant_id == Restaurant.id)
        .filter(Restaurant.city.ilike(target_city), Restaurant.is_open.is_(True))
    )
    if price_limit is not None:
        query = query.filter(Dish.price <= price_limit)
    if min_rating is not None:
        query = query.filter(Dish.rating >= min_rating)
    if restaurant_id:
        query = query.filter(Dish.restaurant_id == restaurant_id)

    items: list[dict[str, Any]] = []
    for dish, restaurant in query.all():
        allowed, _ = check_dish_allowed(dish, diet=user.diet, allergens=user.allergens)
        if not allowed:
            continue
        if diet is not None:
            matches_requested_diet, _ = check_dish_allowed(
                dish,
                diet=diet,
                allergens=user.allergens,
            )
            if not matches_requested_diet:
                continue

        items.append(
            {
                "id": dish.id,
                "dish_id": dish.id,
                "restaurant_id": restaurant.id,
                "name": dish.name,
                "diet_type": dish.veg_type,
                "veg_type": dish.veg_type,
                "jain_friendly": bool(dish.jain_friendly),
                "spice_level": int(dish.spice_level),
                "allergens": list(dish.allergens or []),
                "price": float(dish.price),
                "price_inr": float(dish.price),
                "prep_minutes": int(dish.prep_minutes),
                "eta_minutes": compute_eta_minutes(
                    restaurant,
                    user,
                    max_prep_minutes=int(dish.prep_minutes),
                    city=target_city,
                ),
                "distance_km": compute_distance_km(restaurant, user, city=target_city),
                "rating": float(dish.rating),
                "restaurant_name": restaurant.name,
                "restaurant_rating": float(restaurant.rating),
                "city": restaurant.city,
                "variant": getattr(dish, "variant", None),
                "allowed_for_profile": True,
                "guardrail_reasons": [],
            }
        )

    if sort_by == "price-asc":
        items.sort(key=lambda item: (item["price_inr"], item["dish_id"]))
    elif sort_by == "price-desc":
        items.sort(key=lambda item: (-item["price_inr"], item["dish_id"]))
    elif sort_by == "eta":
        items.sort(
            key=lambda item: (
                item["eta_minutes"],
                item["distance_km"] if item["distance_km"] is not None else math.inf,
                item["dish_id"],
            )
        )
    elif sort_by == "rating":
        items.sort(key=lambda item: (-item["rating"], item["dish_id"]))
    else:
        items.sort(
            key=lambda item: (
                -item["rating"],
                -item["restaurant_rating"],
                item["eta_minutes"],
                item["dish_id"],
            )
        )

    total = len(items)
    page = items[offset : offset + limit]
    next_offset = offset + len(page)
    return {
        "items": page,
        "total": total,
        "offset": offset,
        "limit": limit,
        "next_offset": next_offset,
        "has_more": next_offset < total,
    }


def add_to_cart(db: Session, user: User, dish_id: str, quantity: int = 1) -> dict[str, Any]:
    if quantity <= 0:
        raise ValueError("Quantity must be at least 1.")

    dish = db.get(Dish, dish_id)
    if not dish:
        raise ValueError(f"Dish {dish_id} not found.")
    restaurant = db.get(Restaurant, dish.restaurant_id)
    if not restaurant:
        raise ValueError(f"Restaurant {dish.restaurant_id} not found.")

    is_open, open_reason = check_restaurant_open(restaurant)
    if not is_open:
        raise PermissionError(open_reason)
    allowed, reasons = check_dish_allowed(dish, diet=user.diet, allergens=user.allergens)
    if not allowed:
        raise PermissionError("; ".join(reasons))

    cart_item = (
        db.query(CartItem)
        .filter(CartItem.user_id == user.id, CartItem.dish_id == dish.id)
        .first()
    )
    if cart_item:
        cart_item.quantity += int(quantity)
        cart_item.restaurant_id = restaurant.id
        cart_item.updated_at = _utc_now()
    else:
        db.add(
            CartItem(
                user_id=user.id,
                restaurant_id=restaurant.id,
                dish_id=dish.id,
                quantity=int(quantity),
            )
        )
    db.commit()
    return view_cart(db, user)


def view_cart(db: Session, user: User) -> dict[str, Any]:
    rows = (
        db.query(CartItem)
        .options(joinedload(CartItem.dish), joinedload(CartItem.restaurant))
        .filter(CartItem.user_id == user.id)
        .order_by(CartItem.id.asc())
        .all()
    )
    items: list[dict[str, Any]] = []
    subtotal = 0.0
    grouped_items: dict[str, dict[str, Any]] = {}

    for row in rows:
        dish = row.dish
        restaurant = row.restaurant
        if not dish or not restaurant:
            continue
        line_total = float(dish.price) * int(row.quantity)
        subtotal += line_total
        item = {
            "dish_id": dish.id,
            "name": dish.name,
            "restaurant_id": dish.restaurant_id,
            "quantity": row.quantity,
            "unit_price": dish.price,
            "line_total": line_total,
            "prep_minutes": dish.prep_minutes,
        }
        items.append(item)
        group = grouped_items.setdefault(
            restaurant.id,
            {
                "restaurant_id": restaurant.id,
                "restaurant_name": restaurant.name,
                "city": restaurant.city,
                "items": [],
                "subtotal": 0.0,
                "max_prep_minutes": 20,
            },
        )
        group["items"].append(item)
        group["subtotal"] += line_total
        group["max_prep_minutes"] = max(group["max_prep_minutes"], int(dish.prep_minutes))

    groups: list[dict[str, Any]] = []
    for restaurant_id, group in grouped_items.items():
        restaurant = db.get(Restaurant, restaurant_id)
        if not restaurant:
            continue
        group_subtotal = round(float(group["subtotal"]), 2)
        groups.append(
            {
                "restaurant_id": restaurant_id,
                "restaurant_name": group["restaurant_name"],
                "city": group["city"],
                "items": group["items"],
                "subtotal": group_subtotal,
                "eta_minutes": compute_eta_minutes(
                    restaurant,
                    user,
                    max_prep_minutes=int(group["max_prep_minutes"]),
                ),
                "requires_high_value_confirm": requires_high_value_reconfirmation(group_subtotal),
            }
        )

    return {
        "user_id": user.id,
        "restaurant_id": groups[0]["restaurant_id"] if len(groups) == 1 else None,
        "items": items,
        "groups": groups,
        "subtotal": round(subtotal, 2),
        "requires_high_value_confirm": requires_high_value_reconfirmation(subtotal),
    }


def remove_from_cart(db: Session, user: User, dish_id: str) -> dict[str, Any]:
    cart_item = (
        db.query(CartItem)
        .filter(CartItem.user_id == user.id, CartItem.dish_id == dish_id)
        .first()
    )
    if not cart_item:
        raise ValueError(f"Dish {dish_id} is not in the cart.")
    db.delete(cart_item)
    db.commit()
    return view_cart(db, user)


def preview_order(
    db: Session,
    user: User,
    restaurant_id: str | None = None,
) -> dict[str, Any]:
    cart = view_cart(db, user)
    if not cart["items"]:
        raise ValueError("Cart is empty.")
    if restaurant_id is None:
        if len(cart["groups"]) != 1:
            raise ValueError("Choose a restaurant group to preview its order.")
        group = cart["groups"][0]
    else:
        group = next(
            (entry for entry in cart["groups"] if entry["restaurant_id"] == restaurant_id),
            None,
        )
        if group is None:
            raise ValueError(f"Restaurant {restaurant_id} has no items in the cart.")

    restaurant = db.get(Restaurant, group["restaurant_id"])
    if not restaurant:
        raise ValueError("Restaurant not found.")
    is_open, open_reason = check_restaurant_open(restaurant)
    if not is_open:
        raise PermissionError(open_reason)

    for entry in group["items"]:
        dish = db.get(Dish, entry["dish_id"])
        if not dish:
            raise ValueError(f"Dish {entry['dish_id']} not found.")
        allowed, reasons = check_dish_allowed(dish, diet=user.diet, allergens=user.allergens)
        if not allowed:
            raise PermissionError("; ".join(reasons))

    subtotal = float(group["subtotal"])
    high_value = requires_high_value_reconfirmation(subtotal)
    now = _utc_now()
    confirmation_id = f"conf_{uuid.uuid4().hex[:16]}"
    confirmation = OrderConfirmation(
        confirmation_id=confirmation_id,
        user_id=user.id,
        restaurant_id=restaurant.id,
        items_snapshot=group["items"],
        subtotal=subtotal,
        requires_high_value_confirm=high_value,
        high_value_confirmed=False,
        expires_at=now + timedelta(minutes=CONFIRMATION_TTL_MINUTES),
        used_at=None,
    )
    db.add(confirmation)
    db.commit()

    max_prep = max(int(item["prep_minutes"]) for item in group["items"])
    eta = compute_eta_minutes(restaurant, user, max_prep_minutes=max_prep)
    locked_address = user.delivery_address or f"{user.city} Default Address"
    return {
        "confirmation_id": confirmation_id,
        "restaurant_id": restaurant.id,
        "restaurant_name": restaurant.name,
        "items": group["items"],
        "subtotal": subtotal,
        "delivery_address": locked_address,
        "eta_minutes": eta,
        "expires_at": confirmation.expires_at.isoformat(),
        "requires_high_value_confirm": high_value,
        "message": (
            "Order subtotal exceeds INR 2,000. Explicitly confirm high-value checkout before placing."
            if high_value
            else "Reply 'yes' with this confirmation_id to place the order."
        ),
    }


def place_order(
    db: Session,
    user: User,
    confirmation_id: str,
    confirm_high_value: bool = False,
) -> dict[str, Any]:
    if not confirmation_id:
        raise ValueError("confirmation_id is required.")

    confirmation = (
        db.query(OrderConfirmation)
        .filter(
            OrderConfirmation.confirmation_id == confirmation_id,
            OrderConfirmation.user_id == user.id,
        )
        .with_for_update()
        .first()
    )
    if not confirmation:
        raise PermissionError("Invalid or mismatched confirmation_id.")
    if confirmation.used_at is not None:
        raise PermissionError("confirmation_id has already been used.")
    expires_at = _as_utc(confirmation.expires_at)
    if expires_at is None or _utc_now() > expires_at:
        raise PermissionError("confirmation_id has expired. Run preview_order again.")
    if confirmation.requires_high_value_confirm and not confirm_high_value:
        raise PermissionError("Orders above INR 2,000 require confirm_high_value=true.")

    restaurant = db.get(Restaurant, confirmation.restaurant_id)
    if not restaurant:
        raise ValueError("Restaurant not found.")
    is_open, open_reason = check_restaurant_open(restaurant)
    if not is_open:
        raise PermissionError(open_reason)

    now = _utc_now()
    max_prep = max(
        (int(item.get("prep_minutes", 20)) for item in confirmation.items_snapshot),
        default=20,
    )
    eta = compute_eta_minutes(restaurant, user, max_prep_minutes=max_prep)
    locked_address = user.delivery_address or f"{user.city} Default Address"
    order = Order(
        id=f"ord_{uuid.uuid4().hex[:14]}",
        user_id=user.id,
        restaurant_id=restaurant.id,
        confirmation_id=confirmation.confirmation_id,
        status="PLACED",
        items_snapshot=confirmation.items_snapshot,
        total_amount=float(confirmation.subtotal),
        delivery_address=locked_address,
        eta_minutes=eta,
        placed_at=now,
    )

    confirmation.used_at = now
    confirmation.high_value_confirmed = bool(confirm_high_value)
    db.add(order)
    db.query(CartItem).filter(
        CartItem.user_id == user.id,
        CartItem.restaurant_id == confirmation.restaurant_id,
    ).delete(synchronize_session=False)
    db.commit()
    return {
        "order_id": order.id,
        "status": order.status,
        "restaurant_id": order.restaurant_id,
        "items": order.items_snapshot,
        "total_amount": order.total_amount,
        "delivery_address": order.delivery_address,
        "eta_minutes": order.eta_minutes,
    }


def track_order(db: Session, user: User, order_id: str) -> dict[str, Any]:
    order = (
        db.query(Order)
        .filter(Order.id == order_id, Order.user_id == user.id)
        .first()
    )
    if not order:
        raise PermissionError("Order not found for this user.")
    current_status = simulate_order_status(order, db)
    return {
        "order_id": order.id,
        "status": current_status,
        "restaurant_id": order.restaurant_id,
        "total_amount": order.total_amount,
        "delivery_address": order.delivery_address,
        "eta_minutes": order.eta_minutes,
        "placed_at": order.placed_at.isoformat() if order.placed_at else None,
    }


def cancel_order(db: Session, user: User, order_id: str) -> dict[str, Any]:
    order = (
        db.query(Order)
        .filter(Order.id == order_id, Order.user_id == user.id)
        .first()
    )
    if not order:
        raise PermissionError("Order not found for this user.")

    current_status = simulate_order_status(order, db)
    if current_status in {"OUT_FOR_DELIVERY", "DELIVERED"}:
        raise PermissionError(f"Cannot cancel order in {current_status} stage.")
    order.status = "CANCELLED"
    db.commit()
    return {"order_id": order.id, "status": "CANCELLED", "message": "Order cancelled."}
