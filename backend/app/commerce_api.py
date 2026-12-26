"""Why this file exists: authenticated HTTP endpoints for cart, checkout, and order history."""

from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app import commerce
from app.auth import SUPPORTED_CITIES, get_current_user
from app.db import get_db
from app.models import Order, Restaurant, User

router = APIRouter(prefix="/api", tags=["commerce"])

class AddCartItemRequest(BaseModel):
    dish_id: str = Field(min_length=1, max_length=16)
    quantity: int = Field(default=1, ge=1, le=50)


class OrderPreviewRequest(BaseModel):
    restaurant_id: str = Field(min_length=1, max_length=16)


class PlaceOrderRequest(BaseModel):
    confirmation_id: str = Field(min_length=1, max_length=64)
    confirm_high_value: bool = False


class DishSearchItem(BaseModel):
    id: str
    dish_id: str
    restaurant_id: str
    name: str
    diet_type: str
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: list[str]
    price: float
    price_inr: float
    prep_minutes: int
    eta_minutes: int
    distance_km: float | None
    rating: float
    restaurant_name: str
    restaurant_rating: float
    city: str
    variant: str | None = None
    allowed_for_profile: Literal[True]
    guardrail_reasons: list[str]


class DishSearchPage(BaseModel):
    items: list[DishSearchItem]
    total: int
    offset: int
    limit: int
    next_offset: int
    has_more: bool


@router.get("/recommendations/dishes", response_model=DishSearchPage)
def search_recommended_dishes(
    city: SUPPORTED_CITIES | None = None,
    diet: Literal["veg", "jain", "eggetarian", "nonveg"] | None = None,
    max_price: float | None = Query(default=None, ge=0),
    under_budget: bool = False,
    min_rating: float | None = Query(default=None, ge=0, le=5),
    restaurant_id: str | None = Query(default=None, min_length=1, max_length=16),
    sort_by: commerce.DishSortBy = "relevance",
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=50),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return commerce.search_dishes(
        db=db,
        user=user,
        city=city,
        diet=diet,
        max_price=max_price,
        under_budget=under_budget,
        min_rating=min_rating,
        restaurant_id=restaurant_id,
        sort_by=sort_by,
        offset=offset,
        limit=limit,
    )


def _commerce_error(exc: ValueError | PermissionError) -> HTTPException:
    code = status.HTTP_403_FORBIDDEN if isinstance(exc, PermissionError) else status.HTTP_400_BAD_REQUEST
    return HTTPException(status_code=code, detail=str(exc))


@router.get("/cart")
def get_cart(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return commerce.view_cart(db, user)


@router.post("/cart/items")
def add_cart_item(
    payload: AddCartItemRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return commerce.add_to_cart(db, user, payload.dish_id, payload.quantity)
    except (ValueError, PermissionError) as exc:
        raise _commerce_error(exc) from exc


@router.delete("/cart/items/{dish_id}")
def delete_cart_item(
    dish_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return commerce.remove_from_cart(db, user, dish_id)
    except (ValueError, PermissionError) as exc:
        raise _commerce_error(exc) from exc


@router.post("/orders/preview")
def create_order_preview(
    payload: OrderPreviewRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return commerce.preview_order(db, user, payload.restaurant_id)
    except (ValueError, PermissionError) as exc:
        raise _commerce_error(exc) from exc


@router.post("/orders")
def create_order(
    payload: PlaceOrderRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return commerce.place_order(
            db,
            user,
            payload.confirmation_id,
            confirm_high_value=payload.confirm_high_value,
        )
    except (ValueError, PermissionError) as exc:
        raise _commerce_error(exc) from exc


@router.get("/orders")
def list_orders(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    orders = (
        db.query(Order)
        .filter(Order.user_id == user.id)
        .order_by(Order.placed_at.desc(), Order.id.desc())
        .all()
    )
    result: list[dict[str, Any]] = []
    for order in orders:
        restaurant = db.get(Restaurant, order.restaurant_id)
        result.append(
            {
                "order_id": order.id,
                "restaurant_id": order.restaurant_id,
                "restaurant_name": restaurant.name if restaurant else order.restaurant_id,
                "items": order.items_snapshot,
                "total_amount": order.total_amount,
                "delivery_address": order.delivery_address,
                "eta_minutes": order.eta_minutes,
                "status": commerce.simulate_order_status(order, db),
                "placed_at": order.placed_at.isoformat() if order.placed_at else None,
            }
        )
    return result


@router.post("/orders/{order_id}/cancel")
def cancel_existing_order(
    order_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return commerce.cancel_order(db, user, order_id)
    except (ValueError, PermissionError) as exc:
        raise _commerce_error(exc) from exc
