"""Creates the FastAPI application and mounts its API, chat, and MCP routes."""

import json
import os
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field


def _load_dotenv_if_present() -> None:
    backend_dir = Path(__file__).resolve().parent.parent
    for env_path in (backend_dir / ".env", backend_dir.parent / ".env"):
        if not env_path.exists():
            continue
        for line in env_path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            os.environ.setdefault(key.strip(), val.strip().strip('"').strip("'"))


_load_dotenv_if_present()

from app.agent import run_agent_async
from app.auth import decode_access_token, get_current_user
from app.auth import router as auth_router
from app.db import Base, engine
from app.mcp_server import get_mcp_asgi_app
from app.models import User


Base.metadata.create_all(bind=engine)
app = FastAPI(title="Twiggy Genie API", version="0.1.0")

allowed_origins = [
    (origin if "://" in origin else f"https://{origin}").rstrip("/")
    for origin in (
        item.strip()
        for item in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:3000,http://localhost:5173,http://127.0.0.1:3000,http://127.0.0.1:5173,https://twiggy-genie-frontend-58qi.onrender.com",
        ).split(",")
    )
    if origin
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)


class ChatMessage(BaseModel):
    role: str = "user"
    content: str


class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(default_factory=list)
    profile_override: dict[str, Any] | None = None


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/chat")
async def chat_sse(
    payload: ChatRequest,
    authorization: str | None = Header(default=None),
    user: User = Depends(get_current_user),
) -> StreamingResponse:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing Bearer token")

    token = authorization.removeprefix("Bearer ").strip()
    # Confirm token decodes cleanly even if auth dependency is overridden in tests
    decode_access_token(token)

    profile = {
        "user_id": user.id,
        "diet": user.diet,
        "allergens": list(user.allergens or []),
        "city": user.city,
        "budget": user.budget,
        "delivery_address": user.delivery_address,
    }
    if payload.profile_override:
        profile.update(payload.profile_override)

    msg_dicts = [{"role": m.role, "content": m.content} for m in payload.messages]

    async def event_stream():
        try:
            result = await run_agent_async(
                messages=msg_dicts,
                profile=profile,
                bearer_token=token,
            )
            done_event = {
                "type": "done",
                "reply": result.get("reply", ""),
                "requires_confirmation": bool(result.get("requires_confirmation", False)),
                "confirmation_id": result.get("confirmation_id"),
                "tool_results": result.get("tool_results", []),
            }
            yield f"data: {json.dumps(done_event)}\n\n"
        except Exception as exc:
            err_event = {"type": "error", "detail": str(exc)}
            yield f"data: {json.dumps(err_event)}\n\n"

    return StreamingResponse(event_stream(), media_type="text/event-stream")


try:
    mcp_app = get_mcp_asgi_app()
    app.mount("/mcp", mcp_app)
except Exception as exc:
    # Keep FastAPI importable if MCP 2.x ASGI mount signature needs adjustment
    @app.get("/mcp/status")
    def mcp_status(err: str = str(exc)) -> dict[str, str]:
        return {"status": "degraded", "reason": err}