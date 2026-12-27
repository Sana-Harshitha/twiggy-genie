# Twiggy Genie Architecture

## System overview

Twiggy Genie is a React/TypeScript frontend, a FastAPI application, and a SQLAlchemy persistence layer. The chat agent uses Gemini through LangChain and LangGraph. Separately, the same backend mounts an MCP Streamable HTTP server at `/mcp`; both the agent's tool dispatcher and MCP tools call the deterministic commerce functions.

```text
Browser (React + TypeScript)
  ├─ Auth/profile, cart and order HTTP requests ──Bearer JWT──> FastAPI /api
  ├─ Chat POST /api/chat ──Bearer JWT──> authenticated user/profile
  │                                         └─> LangGraph agent <──> Gemini
  │                                               └─ tool dispatch ─┐
  └─ MCP client ──Bearer JWT──> Streamable HTTP /mcp                │
                                                                  v
                                                     commerce.py rules
                                                                  │
                                                     SQLAlchemy session
                                                                  │
                                                   SQLite or DATABASE_URL DB
```

`backend/app/main.py` creates the tables at startup, configures CORS, mounts the auth and commerce routers, defines `/health` and `/api/chat`, and mounts the MCP ASGI app. The chat endpoint runs the agent to completion before sending its SSE `done` event; it does not stream model token deltas. The frontend consumes that event and renders tool-backed recommendations. Agent tool calls are dispatched directly to `backend/app/commerce.py`; they do not call the MCP endpoint.

## Authentication and per-user isolation

- `POST /api/signup` normalizes email, validates credentials/profile input, hashes the password, creates a user, and returns profile fields plus a JWT. Passwords use salted `hashlib.scrypt` (`n=16384`, `r=8`, `p=1`); verification compares derived hashes with `hmac.compare_digest`.
- `POST /api/login` verifies credentials and returns the account profile and JWT. Tokens are HS256 JWTs with a 24-hour expiry, signed with `JWT_SECRET`.
- Protected HTTP routes resolve the `Authorization: Bearer <token>` header to a user. MCP reads the same bearer header from its request context and resolves the user before invoking tools.
- `POST /api/eval/token` **is implemented**. It accepts an `EvalTokenRequest`, creates a fresh `is_eval_user` record, and returns `{"token":"..."}`. It is an unauthenticated evaluation helper, not an account signup route. Eval users cannot use account-profile read/update/delete routes. The standalone evaluation script creates local eval users and deletes them after each case; the HTTP eval-token endpoint itself does not delete its user.
- Cart reads/writes filter by `user_id`; order previews are stored with `user_id` and placement verifies that owner; order listing/tracking/cancellation also scope by `user_id`. Foreign keys and user relationships are defined in `backend/app/models.py`.
- Signup, profile updates, and eval-token creation normalize saved allergens to lowercase trimmed values. The user profile sent to the agent includes diet, allergens, city, budget, and delivery address.

## Commerce API and rules

Authenticated HTTP commerce routes live under `/api`:

- `GET /api/recommendations/dishes` supports city, diet, max price, saved-budget cap (`under_budget`), minimum rating, restaurant ID, sort order, offset, and limit (1–50). Results are filtered by the saved profile's diet and allergens, sorted, and paginated in `commerce.search_dishes`.
- Restaurant search can filter by city, cuisine substring, minimum rating, maximum price band, and whether to include closed restaurants. Menu lookup supports a restaurant ID, maximum price, maximum spice level, and `only_allowed`.
- ETA is estimated from maximum preparation minutes plus travel time at 24 km/h using the Haversine distance between restaurant coordinates and user coordinates, or a city-center coordinate when user coordinates are absent. The result is rounded up and has a 10-minute minimum. There is no address geocoder or live courier ETA.
- Restaurant discovery normally omits closed restaurants. Add-to-cart, preview, and placement independently check that the restaurant is open; attempting these actions for a closed restaurant is rejected.
- A user's cart can contain dishes from multiple restaurants. Cart responses include the overall items/subtotal and restaurant groups; each restaurant group has its own subtotal and ETA. Preview/checkout requires a restaurant group when the cart has more than one.
- An order preview captures the selected restaurant's cart items and the current delivery address in an `order_confirmations` row. It expires after five minutes. Placement verifies the confirmation exists, belongs to the requesting user, is unused and unexpired, and still has an open restaurant. It then creates an order from the stored snapshot and subtotal, marks the confirmation used, and removes that restaurant's items from the user's cart.
- Subtotals strictly **greater than INR 2,000** require `confirm_high_value=true` at placement. The chat prompt also instructs the agent to request explicit re-confirmation. The deterministic placement check remains authoritative regardless of agent wording.
- Order status is a simulator, not an external delivery integration. `simulate_order_status` calculates a stage from elapsed time since placement (one stage per 45 seconds) when orders are read/tracked or cancellation is attempted: `PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`. Status changes are persisted during that request.
- Cancellation is rejected at `OUT_FOR_DELIVERY` and `DELIVERED`; earlier stages can be cancelled. Tracking and cancellation first verify the order belongs to the authenticated user.

## MCP Streamable HTTP server

`backend/app/mcp_server.py` registers these tools. Each tool requires the authenticated request `Context` and obtains a database session/user from the Bearer token. Listed arguments are the tool parameters other than transport context; `?` denotes an optional nullable parameter.

| Tool | Typed arguments | Result |
|---|---|---|
| `search_restaurants` | `city: str \| None = None`, `cuisine: str \| None = None`, `min_rating: float \| None = None`, `max_price_band: int \| None = None`, `include_closed: bool = False` | `{"restaurants": list[restaurant]}` |
| `get_menu` | `restaurant_id: str`, `max_price: float \| None = None`, `max_spice_level: int \| None = None`, `only_allowed: bool = False` | Restaurant metadata, dish records/guardrail annotations, and excluded allergen counts/details |
| `add_to_cart` | `dish_id: str`, `quantity: int = 1` | Updated cart snapshot |
| `view_cart` | No tool arguments | Cart snapshot |
| `preview_order` | `restaurant_id: str \| None = None` | Preview data including `confirmation_id`, item snapshot, subtotal, address, ETA, expiry, and high-value requirement |
| `place_order` | `confirmation_id: str`, `confirm_high_value: bool = False` | Created order fields (ID, status, restaurant, items, total, address, ETA) |
| `track_order` | `order_id: str` | Order status and tracking fields |
| `cancel_order` | `order_id: str` | Cancellation result or a rejection when the stage is no longer cancellable |

The transport is mounted at `/mcp` by `get_mcp_asgi_app()` using the SDK's Streamable HTTP ASGI app. MCP clients must send `Authorization: Bearer <JWT>` on requests. The server validates the token and looks up the user before executing a tool.

`place_order` does not accept a client-supplied item list or subtotal: it requires the `confirmation_id` produced by `preview_order`. The database confirmation is scoped to the user and restaurant, contains an item snapshot and locked subtotal, expires after five minutes, and can be consumed only once. The placement function checks ownership, expiry, prior use, restaurant availability, and the high-value confirmation before creating the order. This prevents a caller from bypassing the preview/confirmation checks by invoking the tool directly.

## Agent and code-level guardrails

- The agent receives the saved profile and supplied conversation messages. Its system prompt instructs it to ask a concise clarifying question for vague requests, use commerce tools for menu/cart/order actions, preview before placing orders, and request a separate confirmation for totals above INR 2,000. It is a model-directed decision rather than a deterministic intent classifier; deterministic commerce checks remain in force.
- Multi-turn context comes from the messages supplied to `/api/chat`; cart contents and order/confirmation state are persisted in the database, not in LangGraph conversation memory. On later turns, the agent can re-read the cart with `view_cart` or add/increment a dish with `add_to_cart`; the chat agent has no remove-item tool, while the frontend can remove an item through `DELETE /api/cart/items/{dish_id}`. The prompt directs the agent not to repeat identical tool calls; the dispatcher also skips repeated calls with the same name/arguments in one agent run (except `preview_order`).
- `check_dish_allowed` enforces veg/Jain/eggetarian constraints and saved allergens. Allergen matching checks normalized dish allergen metadata and dish-name tokens; egg is also blocked when egg is saved as an allergen. Menu results can exclude saved-allergen dishes, and add-to-cart and preview recheck diet/allergens. The UI additionally filters recommendations, but it is not the security boundary.
- `check_restaurant_open` is applied in cart/preview/placement paths. High-value re-confirmation is enforced during placement, not only in the user interface or model prompt.
- Restaurant descriptions are treated as untrusted data in the agent system prompt. `sanitize_description` redacts several instruction-like patterns before descriptions are returned by restaurant/menu tools. This is a targeted sanitizer plus a model instruction, not a general guarantee that arbitrary prompt injection is eliminated.

## Persistence, deployment, and limitations

- SQLAlchemy models are `users`, `restaurants`, `dishes`, `cart_items`, `order_confirmations`, and `orders`. `Base.metadata.create_all()` creates missing tables; no migration framework is configured.
- The database URL comes from `DATABASE_URL`; local default is `backend/twiggy.db`. SQLite connections enable WAL, `synchronous=NORMAL`, a 5-second busy timeout, and foreign keys. A configured non-SQLite URL uses the installed PostgreSQL psycopg driver.
- `backend/scripts/seed.py` merges `data/restaurants.json` and `data/dishes.json` into the database. The source dataset is static (120 restaurants, 3,000 dishes); the CSV files are not used by that seed script. Evaluation intents are in `data/intents.json`.
- `render.yaml` defines a Render Python API and static frontend, runs the seed script before Uvicorn, checks `/health`, and sets `DATABASE_URL=sqlite:////tmp/twiggy.db`. That `/tmp` database is ephemeral; user/cart/order records may disappear on restart or redeploy. Render generates `JWT_SECRET`; `GEMINI_API_KEY` must be supplied.
- The demo has no live restaurant, payment, courier, address-geocoding, or device-location integration. Distance/ETA and delivery stages are estimates/simulations. SQLite `with_for_update()` does not provide PostgreSQL-equivalent row-level locking guarantees for concurrent order-placement attempts.
