"""Defines SQLAlchemy models for users, menus, carts, confirmations, and orders."""

from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from app.db import Base


def utc_now():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    diet = Column(String(32), default="nonveg", nullable=False)  # veg | jain | eggetarian | nonveg
    allergens = Column(JSON, default=list, nullable=False)
    city = Column(String(64), default="Bengaluru", nullable=False)
    budget = Column(Float, default=500.0, nullable=False)
    delivery_address = Column(Text, default="", nullable=False)
    lat = Column(Float, nullable=True)
    lng = Column(Float, nullable=True)
    is_eval_user = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    cart_items = relationship("CartItem", back_populates="user", cascade="all, delete-orphan")
    confirmations = relationship("OrderConfirmation", back_populates="user", cascade="all, delete-orphan")
    orders = relationship("Order", back_populates="user", cascade="all, delete-orphan")


class Restaurant(Base):
    __tablename__ = "restaurants"

    id = Column(String(16), primary_key=True)  # R001-R120
    name = Column(String(255), nullable=False)
    city = Column(String(64), index=True, nullable=False)
    cuisine = Column(String(128), index=True, nullable=False)
    description = Column(Text, default="", nullable=False)
    lat = Column(Float, nullable=False)
    lng = Column(Float, nullable=False)
    rating = Column(Float, default=0.0, nullable=False)
    open_hours = Column(String(32), default="10:00-23:00", nullable=False)
    is_open = Column(Boolean, default=True, index=True, nullable=False)
    price_band = Column(Integer, default=2, nullable=False)

    dishes = relationship("Dish", back_populates="restaurant", cascade="all, delete-orphan")
    cart_items = relationship("CartItem", back_populates="restaurant")
    orders = relationship("Order", back_populates="restaurant")


class Dish(Base):
    __tablename__ = "dishes"

    id = Column(String(16), primary_key=True)  # D0001-D3000
    restaurant_id = Column(String(16), ForeignKey("restaurants.id", ondelete="CASCADE"), index=True, nullable=False)
    name = Column(String(255), nullable=False)
    veg_type = Column(String(16), default="veg", index=True, nullable=False)  # veg | egg | nonveg
    jain_friendly = Column(Boolean, default=False, index=True, nullable=False)
    spice_level = Column(Integer, default=2, nullable=False)
    allergens = Column(JSON, default=list, nullable=False)
    price = Column(Float, nullable=False)
    prep_minutes = Column(Integer, default=20, nullable=False)
    rating = Column(Float, default=0.0, nullable=False)

    restaurant = relationship("Restaurant", back_populates="dishes")
    cart_items = relationship("CartItem", back_populates="dish")


class CartItem(Base):
    __tablename__ = "cart_items"
    __table_args__ = (UniqueConstraint("user_id", "dish_id", name="uq_cart_user_dish"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    restaurant_id = Column(String(16), ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False)
    dish_id = Column(String(16), ForeignKey("dishes.id", ondelete="CASCADE"), nullable=False)
    quantity = Column(Integer, default=1, nullable=False)
    updated_at = Column(DateTime, default=utc_now, onupdate=utc_now, nullable=False)

    user = relationship("User", back_populates="cart_items")
    restaurant = relationship("Restaurant", back_populates="cart_items")
    dish = relationship("Dish", back_populates="cart_items")


class OrderConfirmation(Base):
    __tablename__ = "order_confirmations"

    confirmation_id = Column(String(64), primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    restaurant_id = Column(String(16), ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False)
    items_snapshot = Column(JSON, nullable=False)
    subtotal = Column(Float, nullable=False)
    requires_high_value_confirm = Column(Boolean, default=False, nullable=False)
    high_value_confirmed = Column(Boolean, default=False, nullable=False)
    expires_at = Column(DateTime, index=True, nullable=False)
    used_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    user = relationship("User", back_populates="confirmations")


class Order(Base):
    __tablename__ = "orders"

    id = Column(String(64), primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    restaurant_id = Column(String(16), ForeignKey("restaurants.id", ondelete="RESTRICT"), index=True, nullable=False)
    confirmation_id = Column(String(64), ForeignKey("order_confirmations.confirmation_id"), unique=True, nullable=True)
    status = Column(String(32), default="PLACED", index=True, nullable=False)
    items_snapshot = Column(JSON, nullable=False)
    total_amount = Column(Float, nullable=False)
    delivery_address = Column(Text, nullable=False)
    eta_minutes = Column(Integer, default=30, nullable=False)
    placed_at = Column(DateTime, default=utc_now, nullable=False)

    user = relationship("User", back_populates="orders")
    restaurant = relationship("Restaurant", back_populates="orders")
