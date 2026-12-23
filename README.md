# Twiggy Genie

Twiggy Genie is a food-delivery assistant with a React web app, a FastAPI backend, and an MCP server mounted at `/mcp`. Create an account to chat, preview orders, and manage delivery preferences. Backend data is stored locally in SQLite at `backend/twiggy.db` by default.

## Run locally

Configure `backend/.env` using `backend/.env.example` and set a private, random `JWT_SECRET`. Keep this file and its credentials out of Git.

Start the backend from `backend/`:

```powershell
pip install -r requirements.txt
python scripts/seed.py
uvicorn app.main:app --reload
```

In another terminal, start the frontend from `frontend/`:

```powershell
npm install
npm run dev
```

Open the Vite URL (usually `http://localhost:5173`). New users can sign up with an email and password; existing users can sign in. The profile panel provides sign-out and permanent account deletion.

The seed script loads restaurants and dishes from `data/` into SQLite. New accounts, preferences, carts, and orders persist in `backend/twiggy.db`. Passwords are stored as salted hashes, not plaintext. Set `DATABASE_URL` to use a different SQLite file if needed.

## Deploy on Render

This repository includes a Render Blueprint in `render.yaml`. In Render, choose **New + → Blueprint**, connect this repository, and apply the Blueprint. It creates a free web service for the API and a free static site for the frontend. The API uses SQLite at `/tmp/twiggy.db`, so no PostgreSQL database is created or required.

Enter your `GEMINI_API_KEY` when prompted during Blueprint setup. Render generates `JWT_SECRET` automatically. The API seeds the restaurant and dish data on startup, and the Blueprint wires the frontend API URL and backend CORS origin automatically.

Render's free API service may spin down when idle, so the first request after inactivity can be slow. Its filesystem is temporary: SQLite account, cart, and order data may be lost when Render restarts or redeploys the service. The restaurant and dish data are reseeded at startup. This setup is free, but it is suitable only if losing user data is acceptable.

## Account API

- `POST /api/signup` creates an account and returns a bearer token.
- `POST /api/login` signs in and returns a bearer token.
- `GET /api/account` returns the authenticated account profile.
- `DELETE /api/account` deletes the authenticated account and its related order data.
