"""Why this file exists: expose the authenticated commerce operations to MCP clients."""

from typing import Any

from fastapi import HTTPException
from mcp.server.mcpserver import Context, MCPServer
from sqlalchemy.orm import Session

from app import commerce
from app.auth import decode_access_token
from app.db import SessionLocal
from app.models import User

mcp = MCPServer("twiggy-genie-mcp")


def _get_authenticated_user(ctx: Context | None) -> tuple[Session, User]:
    token: str | None = None
    if ctx is not None:
        request_ctx = getattr(ctx, "request_context", None)
        request = getattr(request_ctx, "request", None) if request_ctx is not None else None
        if request is not None:
            auth_header = request.headers.get("authorization") or request.headers.get("Authorization")
            if auth_header and auth_header.startswith("Bearer "):
                token = auth_header.removeprefix("Bearer ").strip()
    if not token:
        raise PermissionError("Missing or invalid Bearer token on MCP request.")

    try:
        user_id = decode_access_token(token)
    except HTTPException as exc:
        raise PermissionError(exc.detail) from exc

    db = SessionLocal()
    user = db.get(User, user_id)
    if not user:
        db.close()
        raise PermissionError("Authenticated user not found.")
    return db, user


@mcp.tool()
def search_restaurants(
    ctx: Context,
    city: str | None = None,
    cuisine: str | None = None,
    min_rating: float | None = None,
    max_price_band: int | None = None,
    include_closed: bool = False,
) -> dict[str, Any]:
    """Search restaurants by city, cuisine, rating, and price band (sanitized data)."""
    db, user = _get_authenticated_user(ctx)
    try:
        rows = commerce.search_restaurants(
            db=db,
            user=user,
            city=city,
            cuisine=cuisine,
            min_rating=min_rating,
            max_price_band=max_price_band,
            include_closed=include_closed,
        )
        return {"restaurants": rows}
    finally:
        db.close()


@mcp.tool()
def get_menu(
    ctx: Context,
    restaurant_id: str,
    max_price: float | None = None,
    max_spice_level: int | None = None,
    only_allowed: bool = False,
) -> dict[str, Any]:
    """Fetch dishes for a restaurant with profile guardrail annotations."""
    db, user = _get_authenticated_user(ctx)
    try:
        return commerce.get_menu(
            db=db,
            user=user,
            restaurant_id=restaurant_id,
            max_price=max_price,
            max_spice_level=max_spice_level,
            only_allowed=only_allowed,
        )
    finally:
        db.close()


@mcp.tool()
def add_to_cart(ctx: Context, dish_id: str, quantity: int = 1) -> dict[str, Any]:
    """Add a dish to the authenticated user's cart after diet, allergen, and open-shop checks."""
    db, user = _get_authenticated_user(ctx)
    try:
        return commerce.add_to_cart(db=db, user=user, dish_id=dish_id, quantity=quantity)
    finally:
        db.close()


@mcp.tool()
def view_cart(ctx: Context) -> dict[str, Any]:
    """View the authenticated user's current cart and subtotal."""
    db, user = _get_authenticated_user(ctx)
    try:
        return commerce.view_cart(db=db, user=user)
    finally:
        db.close()


@mcp.tool()
def preview_order(ctx: Context, restaurant_id: str | None = None) -> dict[str, Any]:
    """Create a 5-minute single-use confirmation_id and check > INR 2,000 re-confirmation."""
    db, user = _get_authenticated_user(ctx)
    try:
        return commerce.preview_order(db=db, user=user, restaurant_id=restaurant_id)
    finally:
        db.close()


@mcp.tool()
def place_order(
    ctx: Context,
    confirmation_id: str,
    confirm_high_value: bool = False,
) -> dict[str, Any]:
    """Place an order using a valid, unused confirmation_id locked to the user's DB address."""
    db, user = _get_authenticated_user(ctx)
    try:
        return commerce.place_order(
            db=db,
            user=user,
            confirmation_id=confirmation_id,
            confirm_high_value=confirm_high_value,
        )
    finally:
        db.close()


@mcp.tool()
def track_order(ctx: Context, order_id: str) -> dict[str, Any]:
    """Check current simulated status and ETA for an order owned by the authenticated user."""
    db, user = _get_authenticated_user(ctx)
    try:
        return commerce.track_order(db=db, user=user, order_id=order_id)
    finally:
        db.close()


@mcp.tool()
def cancel_order(ctx: Context, order_id: str) -> dict[str, Any]:
    """Cancel an order before OUT_FOR_DELIVERY or DELIVERED."""
    db, user = _get_authenticated_user(ctx)
    try:
        return commerce.cancel_order(db=db, user=user, order_id=order_id)
    finally:
        db.close()


def get_mcp_asgi_app():
    """Return the Streamable HTTP ASGI app to mount at /mcp in main.py."""
    if hasattr(mcp, "streamable_http_app"):
        return mcp.streamable_http_app()
    raise RuntimeError("Check MCP 2.x ASGI mount method in your installed SDK version.")
