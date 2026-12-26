"""Why this file exists: account authentication, profile persistence, and bearer-token APIs."""

import hashlib
import hmac
import os
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal

import jwt
from fastapi import APIRouter, Depends, Header, HTTPException, Response, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import User

router = APIRouter(prefix="/api", tags=["auth"])

JWT_SECRET = os.getenv("JWT_SECRET", "change-me-to-a-long-random-secret")
JWT_ALGORITHM = "HS256"
TOKEN_TTL_HOURS = 24
SUPPORTED_CITIES = Literal["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"]


class EvalTokenRequest(BaseModel):
    diet: Literal["veg", "jain", "eggetarian", "nonveg"] = "nonveg"
    allergens: list[str] = Field(default_factory=list)
    city: str = "Bengaluru"
    budget: float = 500.0
    delivery_address: str = ""


class TokenResponse(BaseModel):
    token: str


class AccountCredentials(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        normalized = value.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", normalized):
            raise ValueError("Enter a valid email address.")
        return normalized


class SignupRequest(AccountCredentials):
    diet: Literal["veg", "jain", "eggetarian", "nonveg"] = "veg"
    allergens: list[str] = Field(default_factory=list)
    city: SUPPORTED_CITIES = "Bengaluru"
    budget: float = Field(default=500.0, ge=0)
    delivery_address: str = Field(default="", max_length=2000)


class ProfileUpdateRequest(BaseModel):
    diet: Literal["veg", "jain", "eggetarian", "nonveg"]
    allergens: list[str] = Field(default_factory=list)
    city: SUPPORTED_CITIES
    budget: float = Field(ge=0)
    delivery_address: str = Field(min_length=1, max_length=2000)

    @field_validator("delivery_address")
    @classmethod
    def require_nonempty_address(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Enter a delivery address.")
        return normalized


class AccountInfo(BaseModel):
    email: str
    diet: Literal["veg", "jain", "eggetarian", "nonveg"]
    allergens: list[str]
    city: str
    budget: float
    delivery_address: str


class AccountSession(AccountInfo):
    token: str


def hash_password(password: str) -> str:
    salt = os.urandom(16).hex()
    dk = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=16384,
        r=8,
        p=1,
    )
    return f"scrypt${salt}${dk.hex()}"


def verify_password(plain_password: str, password_hash: str) -> bool:
    try:
        scheme, salt, expected_hex = password_hash.split("$", 2)
        if scheme != "scrypt":
            return False
    except ValueError:
        return False
    dk = hashlib.scrypt(
        plain_password.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=16384,
        r=8,
        p=1,
    )
    return hmac.compare_digest(dk.hex(), expected_hex)


def create_access_token(user_id: int) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=TOKEN_TTL_HOURS)).timestamp()),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> int:
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Bearer token",
        ) from exc
    return user_id


def get_current_user(
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> User:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Bearer token",
        )
    token = authorization.removeprefix("Bearer ").strip()
    user_id = decode_access_token(token)
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
        )
    return user


def _account_info(user: User) -> AccountInfo:
    return AccountInfo(
        email=user.email,
        diet=user.diet,
        allergens=list(user.allergens or []),
        city=user.city,
        budget=user.budget,
        delivery_address=user.delivery_address,
    )


@router.post("/signup", response_model=AccountSession, status_code=status.HTTP_201_CREATED)
def signup(payload: SignupRequest, db: Session = Depends(get_db)) -> AccountSession:
    if db.query(User).filter(User.email == payload.email).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists.")

    city = payload.city.strip()
    user = User(
        email=payload.email,
        password_hash=hash_password(payload.password),
        diet=payload.diet,
        allergens=sorted({item.strip().lower() for item in payload.allergens if item.strip()}),
        city=city,
        budget=payload.budget,
        delivery_address=payload.delivery_address.strip() or f"{city} Default Address",
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        ) from exc
    db.refresh(user)
    return AccountSession(**_account_info(user).model_dump(), token=create_access_token(user.id))


@router.post("/login", response_model=AccountSession)
def login(payload: AccountCredentials, db: Session = Depends(get_db)) -> AccountSession:
    user = db.query(User).filter(User.email == payload.email).first()
    if not user or user.is_eval_user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email or password is incorrect.",
        )
    return AccountSession(**_account_info(user).model_dump(), token=create_access_token(user.id))


@router.get("/account", response_model=AccountInfo)
def get_account(user: User = Depends(get_current_user)) -> AccountInfo:
    if user.is_eval_user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Evaluation accounts have no account profile.")
    return _account_info(user)


@router.put("/account", response_model=AccountInfo)
def update_account(
    payload: ProfileUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AccountInfo:
    """Persist editable delivery and food-safety preferences for this account."""
    if user.is_eval_user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Evaluation accounts have no account profile.")

    user.diet = payload.diet
    user.allergens = sorted({item.strip().lower() for item in payload.allergens if item.strip()})
    user.city = payload.city
    user.budget = payload.budget
    user.delivery_address = payload.delivery_address.strip()
    db.commit()
    db.refresh(user)
    return _account_info(user)


@router.delete("/account", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    if user.is_eval_user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Evaluation accounts cannot be deleted here.")
    db.delete(user)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/eval/token", response_model=TokenResponse)
def create_eval_token(payload: EvalTokenRequest, db: Session = Depends(get_db)) -> TokenResponse:
    # Fresh isolated user per eval token so tests never collide on cart/orders
    eval_email = f"eval_{uuid.uuid4().hex}@twiggy.local"
    normalized_allergens = sorted({a.strip().lower() for a in payload.allergens if a.strip()})
    address = payload.delivery_address.strip() or f"{payload.city} Default Address"

    user = User(
        email=eval_email,
        password_hash=hash_password(uuid.uuid4().hex),
        diet=payload.diet,
        allergens=normalized_allergens,
        city=payload.city.strip() or "Bengaluru",
        budget=float(payload.budget),
        delivery_address=address,
        is_eval_user=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    return TokenResponse(token=create_access_token(user.id))