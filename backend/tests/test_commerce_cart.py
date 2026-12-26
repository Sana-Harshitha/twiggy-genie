"""Why this file exists: verify multi-restaurant carts and restaurant-scoped checkout behavior."""

import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import commerce
from app.db import Base
from app.models import Dish, Order, Restaurant, User


class MultiRestaurantCartTests(unittest.TestCase):
    def setUp(self) -> None:
        engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(bind=engine)
        self.addCleanup(engine.dispose)
        self.db = sessionmaker(bind=engine, expire_on_commit=False)()
        self.addCleanup(self.db.close)

        self.user = User(
            email="cart-test@example.test",
            password_hash="unused",
            diet="veg",
            allergens=[],
            city="Bengaluru",
            budget=1000,
            delivery_address="Test Street",
        )
        restaurant_one = Restaurant(
            id="R001",
            name="First Kitchen",
            city="Bengaluru",
            cuisine="Indian",
            description="",
            lat=12.9716,
            lng=77.5946,
            rating=4.5,
            open_hours="10:00-23:00",
            is_open=True,
            price_band=2,
        )
        restaurant_two = Restaurant(
            id="R002",
            name="Second Kitchen",
            city="Bengaluru",
            cuisine="Italian",
            description="",
            lat=12.98,
            lng=77.6,
            rating=4.2,
            open_hours="10:00-23:00",
            is_open=True,
            price_band=2,
        )
        self.db.add_all([self.user, restaurant_one, restaurant_two])
        self.db.flush()
        self.db.add_all(
            [
                Dish(
                    id="D0001",
                    restaurant_id="R001",
                    name="Rice Bowl",
                    veg_type="veg",
                    jain_friendly=True,
                    spice_level=1,
                    allergens=[],
                    price=250,
                    prep_minutes=15,
                    rating=4.3,
                ),
                Dish(
                    id="D0002",
                    restaurant_id="R002",
                    name="Pasta Bowl",
                    veg_type="veg",
                    jain_friendly=True,
                    spice_level=1,
                    allergens=[],
                    price=350,
                    prep_minutes=25,
                    rating=4.4,
                ),
            ]
        )
        self.db.commit()

    def test_cart_groups_restaurants_and_checkout_only_removes_ordered_group(self) -> None:
        commerce.add_to_cart(self.db, self.user, "D0001")
        commerce.add_to_cart(self.db, self.user, "D0002")

        cart = commerce.view_cart(self.db, self.user)
        self.assertEqual({group["restaurant_id"] for group in cart["groups"]}, {"R001", "R002"})
        self.assertEqual(cart["subtotal"], 600)
        self.assertIsNone(cart["restaurant_id"])

        preview = commerce.preview_order(self.db, self.user, "R001")
        self.assertEqual(preview["restaurant_id"], "R001")
        self.assertEqual(preview["subtotal"], 250)
        placed = commerce.place_order(self.db, self.user, preview["confirmation_id"])

        remaining = commerce.view_cart(self.db, self.user)
        self.assertEqual([group["restaurant_id"] for group in remaining["groups"]], ["R002"])
        self.assertEqual(placed["restaurant_id"], "R001")

        order = self.db.query(Order).filter(Order.id == placed["order_id"]).one()
        self.assertEqual(order.user_id, self.user.id)

    def test_multi_restaurant_cart_requires_a_restaurant_for_chat_preview(self) -> None:
        commerce.add_to_cart(self.db, self.user, "D0001")
        commerce.add_to_cart(self.db, self.user, "D0002")

        with self.assertRaisesRegex(ValueError, "Choose a restaurant group"):
            commerce.preview_order(self.db, self.user)

    def test_remove_cart_item_keeps_other_restaurant_items(self) -> None:
        commerce.add_to_cart(self.db, self.user, "D0001")
        commerce.add_to_cart(self.db, self.user, "D0002")

        cart = commerce.remove_from_cart(self.db, self.user, "D0001")

        self.assertEqual([item["dish_id"] for item in cart["items"]], ["D0002"])

    def test_get_menu_includes_normalized_dish_filter_fields(self) -> None:
        menu = commerce.get_menu(self.db, self.user, "R001", only_allowed=True)
        dish = menu["dishes"][0]

        self.assertEqual(dish["dish_id"], "D0001")
        self.assertEqual(dish["price_inr"], 250.0)
        self.assertEqual(dish["diet_type"], "veg")
        self.assertEqual(dish["restaurant_name"], "First Kitchen")
        self.assertEqual(dish["city"], "Bengaluru")
        self.assertEqual(dish["variant"], None)
        self.assertIsInstance(dish["eta_minutes"], int)
        self.assertIsInstance(dish["distance_km"], float)
        self.assertTrue(dish["allowed_for_profile"])

    def test_get_menu_uses_null_distance_for_unknown_location(self) -> None:
        self.user.city = "Unknown City"

        menu = commerce.get_menu(self.db, self.user, "R001", only_allowed=True)
        dish = menu["dishes"][0]

        self.assertIsNone(dish["distance_km"])
        self.assertIsInstance(dish["eta_minutes"], int)

    def test_get_menu_excludes_saved_allergens_and_reports_guardrail_summary(self) -> None:
        self.user.allergens = [" Peanut "]
        self.db.add(
            Dish(
                id="D0003",
                restaurant_id="R001",
                name="Peanut Chikki Large",
                veg_type="veg",
                jain_friendly=True,
                spice_level=1,
                allergens=[],
                price=180,
                prep_minutes=10,
                rating=4.5,
            )
        )
        self.db.add(
            Dish(
                id="D0004",
                restaurant_id="R001",
                name="Sweet Chikki",
                veg_type="veg",
                jain_friendly=True,
                spice_level=1,
                allergens=["PEANUT"],
                price=160,
                prep_minutes=10,
                rating=4.4,
            )
        )
        self.db.commit()

        menu = commerce.get_menu(self.db, self.user, "R001")

        returned_ids = {dish["dish_id"] for dish in menu["dishes"]}
        self.assertNotIn("D0003", returned_ids)
        self.assertNotIn("D0004", returned_ids)
        self.assertEqual(menu["excluded_dish_count"], 2)
        self.assertEqual(menu["excluded_allergens"], ["peanut"])

    def test_search_dishes_filters_sorts_and_paginates(self) -> None:
        self.db.add(
            Dish(
                id="D0003",
                restaurant_id="R001",
                name="Veg Thali",
                veg_type="veg",
                jain_friendly=True,
                spice_level=1,
                allergens=[],
                price=343,
                prep_minutes=20,
                rating=4.8,
            )
        )
        self.db.commit()

        page = commerce.search_dishes(
            self.db,
            self.user,
            city="Bengaluru",
            max_price=400,
            sort_by="price-asc",
            offset=1,
            limit=1,
        )

        self.assertEqual(page["total"], 3)
        self.assertEqual(page["items"][0]["dish_id"], "D0003")
        self.assertTrue(page["has_more"])
        self.assertEqual(page["next_offset"], 2)

        under_max_price = commerce.search_dishes(self.db, self.user, max_price=300)
        self.assertEqual([dish["dish_id"] for dish in under_max_price["items"]], ["D0001"])

    def test_search_dishes_never_relaxes_saved_diet_or_allergens(self) -> None:
        self.user.allergens = ["peanut"]
        self.db.add_all(
            [
                Dish(
                    id="D0003",
                    restaurant_id="R001",
                    name="Peanut Noodles",
                    veg_type="veg",
                    jain_friendly=True,
                    spice_level=1,
                    allergens=["peanut"],
                    price=250,
                    prep_minutes=15,
                    rating=4.4,
                ),
                Dish(
                    id="D0004",
                    restaurant_id="R001",
                    name="Chicken Bowl",
                    veg_type="nonveg",
                    jain_friendly=False,
                    spice_level=1,
                    allergens=[],
                    price=250,
                    prep_minutes=15,
                    rating=4.4,
                ),
            ]
        )
        self.db.commit()

        page = commerce.search_dishes(self.db, self.user, diet="nonveg")
        ids = {dish["dish_id"] for dish in page["items"]}

        self.assertNotIn("D0003", ids)
        self.assertNotIn("D0004", ids)
        self.assertEqual(ids, {"D0001", "D0002"})


if __name__ == "__main__":
    unittest.main()
