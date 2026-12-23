"""Seeds the database with restaurant and dish records from the project data files."""

import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent
DATA_DIR = REPO_ROOT / "data"

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db import Base, SessionLocal, engine
from app.models import Dish, Restaurant


def load_json(filename: str) -> list[dict]:
    path = DATA_DIR / filename
    with path.open(encoding="utf-8") as file:
        return json.load(file)


def seed() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        for row in load_json("restaurants.json"):
            db.merge(Restaurant(**row))
        for row in load_json("dishes.json"):
            db.merge(Dish(**row))
        db.commit()
        restaurant_count = db.query(Restaurant).count()
        dish_count = db.query(Dish).count()
        print(f"Seed ok -> restaurants: {restaurant_count}, dishes: {dish_count}")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    seed()
