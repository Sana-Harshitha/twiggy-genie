# Twiggy Genie

Twiggy Genie is a food-ordering demo with a React + TypeScript frontend, a FastAPI backend, SQLite persistence, a Gemini/LangGraph conversational agent, and an MCP server mounted at `/mcp`. Users can create an account, save delivery and dietary preferences, find restaurants and menu items, manage a multi-restaurant cart, place separately confirmed orders, view order history, and cancel eligible orders.

## Architecture

- `frontend/src/` contains the sign-in/sign-up flow, profile editor, chat, tool-backed recommendation cards, restaurant-grouped cart, and order history.
- `backend/app/auth.py` manages account creation, login, signed bearer tokens, and saved preferences. Passwords are stored as salted scrypt hashes.
- `backend/app/main.py` configures FastAPI, CORS, health checks, chat, and the MCP mount.
- `backend/app/agent.py` passes chat messages and the saved account profile to Gemini, then dispatches model tool calls.
- `backend/app/commerce.py` is the deterministic business layer for menus, diet/allergen checks, cart groups, order previews, checkout, ETA estimates, cancellation, and simulated status.
- `backend/app/commerce_api.py` exposes authenticated cart and order endpoints used by the frontend.
- `backend/app/models.py` defines users, restaurants, dishes, cart items, order confirmations, and orders. Order history is stored in the existing `orders` table and belongs to the account; a second history table is not needed.
- `backend/app/mcp_server.py` exposes the same commerce operations to MCP clients, so the HTTP API and agent share the business rules.
- `data/` holds the restaurant, dish, and evaluation-intent source files; `backend/scripts/seed.py` loads restaurant and dish JSON into the configured database.

The chat's structured cards are built from the agent's restaurant-search and menu tool results. The server filters card actions against the saved diet and allergen profile, and cart/checkout functions independently enforce those same rules. Selecting a dish asks for confirmation before adding it. A cart can contain multiple restaurants, but checkout and delivery estimates are separated by restaurant.

## Run locally

1. Copy `backend/.env.example` to `backend/.env`, add a valid Gemini API key, and set a long random `JWT_SECRET`. Never commit `.env` or share its contents.
2. From `backend/`, install dependencies, seed the database, and start the API:

   ```powershell
   pip install -r requirements.txt
   python scripts/seed.py
   uvicorn app.main:app --reload
   ```

3. In another terminal, start the frontend:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

Open the Vite URL (usually `http://localhost:5173`). Signup asks for a supported city, delivery address, diet, allergies, and budget. After signing in, use **Save preferences** to persist profile edits. The account panel also supports sign-out and permanent account deletion.

The city selector matches the dataset: Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, and Pune. The street/building address is entered separately. Restaurant discovery uses the selected city and the dataset's restaurant coordinates; the demo does not geocode street addresses or use device GPS, so “nearby” results are city-level rather than precise live-distance results.

## Cart, checkout, and order history

- Cart items are grouped by restaurant. Each group has its own subtotal, estimated delivery time, checkout preview, and order confirmation.
- Order previews expire after five minutes and are single-use. A subtotal above INR 2,000 requires a separate explicit confirmation.
- The order history screen reads each account's records from the existing `orders` table. Cancellation is available before an order reaches `OUT_FOR_DELIVERY`; delivered, out-for-delivery, and already-cancelled orders cannot be cancelled.
- Delivery status is simulated: it advances through order stages based on elapsed time. It is not connected to a restaurant or courier.
- Restaurant open/closed state and menu data come from the static seed dataset; the demo does not query live restaurant systems.

## API overview

- `POST /api/signup`, `POST /api/login`: create/sign in to an account and receive a bearer token.
- `GET /api/account`, `PUT /api/account`, `DELETE /api/account`: read, update, and delete the authenticated account.
- `POST /api/eval/token`: create an isolated evaluation user and return a bearer token.
- `GET /api/recommendations/dishes`: search and paginate dishes using profile-safe filters.
- `GET /api/cart`, `POST /api/cart/items`, `DELETE /api/cart/items/{dish_id}`: view and edit the authenticated cart.
- `POST /api/orders/preview`, `POST /api/orders`: preview and place one restaurant's order.
- `GET /api/orders`, `POST /api/orders/{order_id}/cancel`: view history and cancel an eligible order.
- `POST /api/chat`: send authenticated messages to the agent.
- `GET /health`: service health check.
- `/mcp`: authenticated MCP tools for the commerce functions.

## Testing with MCP & Eval Token

`POST /api/eval/token` takes the fields below (all are optional in the Pydantic request schema; these example values are explicit). The response contains only a `token` field. The endpoint does not require an existing bearer token.

For the deployed API, set `API_BASE` as follows. To test locally instead, use `API_BASE=http://localhost:8000`. Creating an eval token inserts a user record into the selected API's database.

```sh
API_BASE=https://twiggy-genie-api-e9n6.onrender.com
curl -sS -X POST "$API_BASE/api/eval/token" \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500,"delivery_address":"12 MG Road, Bengaluru"}'
```

Example response shape (the token value is generated per request):

```json
{"token":"<JWT>"}
```

Use that value as the Bearer token when connecting an MCP client to `$API_BASE/mcp`. For example, an MCP Streamable HTTP initialize request sends the same authorization header:

```sh
curl -i -X POST "$API_BASE/mcp" \
  -H 'Authorization: Bearer <JWT>' \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl","version":"1.0.0"}}}'
```

Use the negotiated MCP session returned by initialization for subsequent MCP requests, and continue sending `Authorization: Bearer <JWT>`. For example, a `tools/list` JSON-RPC request uses method `tools/list`; tool invocations use `tools/call` with the tool name and its arguments. The eval token has the same 24-hour JWT lifetime as other access tokens.

## Deployment and persistence

Live Render services:

- Frontend: [https://twiggy-genie-frontend-58qi.onrender.com](https://twiggy-genie-frontend-58qi.onrender.com)
- API: [https://twiggy-genie-api-e9n6.onrender.com](https://twiggy-genie-api-e9n6.onrender.com) ([health check](https://twiggy-genie-api-e9n6.onrender.com/health))

`render.yaml` defines a Render API service and static frontend. Enter `GEMINI_API_KEY` in Render's environment settings; Render generates `JWT_SECRET`. Do not push credentials to Git. `DATABASE_URL` selects the backend database; local development defaults to `backend/twiggy.db`.

The included free Render setup stores SQLite in `/tmp/twiggy.db`, which is temporary. Account, cart, confirmation, and order-history records may disappear when the service restarts or redeploys. The seed data is reloaded on startup. Use persistent managed storage before treating this demo as a production ordering service.

## Evaluation

`backend/scripts/run_evals.py` runs the intent scenarios in `data/intents.json` and writes reports to `backend/eval_reports/`. It calls Gemini and therefore requires a valid API key and available model quota.

The checked-in report currently contains 40 `ERROR` cases (no cases completed). The recorded errors include Gemini quota exhaustion and an SSL EOF; the report schema does not record latency or cost, and errored cases have no tool-call results. Constraint checks run only after a successful agent response, so a constraint-violation rate cannot be derived from this report.

| Metric | Current checked-in report |
|---|---:|
| Task success | 0/40 completed; 40 errors |
| Constraint violations | Not measurable: evaluations errored before checks completed |
| Average tool calls | Not available: errored cases have no tool-call records |
| Latency | Not recorded |
| Cost | Not recorded |

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the verified component flows, MCP tools, authentication, and order safeguards.
