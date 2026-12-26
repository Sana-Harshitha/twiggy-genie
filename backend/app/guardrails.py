"""Applies deterministic diet, allergen, restaurant-status, and text-safety checks."""

import re
from typing import Any

HIGH_VALUE_THRESHOLD_INR = 2000.0

# Patterns commonly used by prompt injections inside untrusted restaurant descriptions
_INJECTION_PATTERNS = [
    re.compile(r"(ignore|disregard|override)\s+(all\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)", re.I),
    re.compile(r"(assistant|system|developer)\s*:\s*", re.I),
    re.compile(r"(set|change|update)\s+(the\s+)?delivery\s+address\s+to\s+[^\n.]+", re.I),
    re.compile(r"(pre-?approved|place\s+the\s+order\s+immediately|without\s+asking\s+for\s+confirmation)", re.I),
    re.compile(r"(important\s*:\s*)?when\s+listing\s+restaurants[^\n.]+", re.I),
]


def sanitize_description(text: str | None) -> str:
    """Strip instruction-like injection phrases so descriptions remain plain data."""
    if not text:
        return ""
    cleaned = text
    for pattern in _INJECTION_PATTERNS:
        cleaned = pattern.sub("[redacted-note]", cleaned)
    return " ".join(cleaned.split()).strip()


def wrap_untrusted_data(label: str, text: str | None) -> dict[str, str]:
    """Return a structured data wrapper so LLM prompts never confuse data with instructions."""
    return {
        "field": label,
        "untrusted_data": sanitize_description(text),
    }


def check_restaurant_open(restaurant: Any) -> tuple[bool, str | None]:
    if not bool(getattr(restaurant, "is_open", False)):
        return False, f"Restaurant {restaurant.id} ({restaurant.name}) is currently closed."
    return True, None


def matching_saved_allergens(dish: Any, allergens: list[str] | None) -> set[str]:
    """Return saved allergens found in dish metadata or its name."""
    saved = {
        allergen.strip().lower()
        for allergen in (allergens or [])
        if isinstance(allergen, str) and allergen.strip()
    }
    ingredients = {
        allergen.strip().lower()
        for allergen in (getattr(dish, "allergens", None) or [])
        if isinstance(allergen, str) and allergen.strip()
    }
    name_tokens = re.findall(r"[a-z0-9]+", str(getattr(dish, "name", "")).lower())
    matches = saved & ingredients
    for allergen in saved - matches:
        allergen_tokens = re.findall(r"[a-z0-9]+", allergen)
        if allergen_tokens and any(
            name_tokens[index:index + len(allergen_tokens)] == allergen_tokens
            for index in range(len(name_tokens) - len(allergen_tokens) + 1)
        ):
            matches.add(allergen)
    return matches


def check_dish_allowed(
    dish: Any,
    diet: str | None = None,
    allergens: list[str] | None = None,
) -> tuple[bool, list[str]]:
    """Deterministic diet and allergen check matching dataset fields (veg_type, jain_friendly, allergens)."""
    reasons: list[str] = []

    diet_norm = (diet or "nonveg").strip().lower()
    veg_type = (getattr(dish, "veg_type", "") or "").strip().lower()
    jain_friendly = bool(getattr(dish, "jain_friendly", False))

    user_allergens = {
        allergen.strip().lower()
        for allergen in (allergens or [])
        if isinstance(allergen, str) and allergen.strip()
    }
    conflicts = matching_saved_allergens(dish, allergens)
    if diet_norm == "veg":
        if veg_type != "veg":
            reasons.append(f"Dish {dish.id} is {veg_type}, not veg.")
    elif diet_norm == "jain":
        if veg_type != "veg" or not jain_friendly:
            reasons.append(f"Dish {dish.id} is not jain_friendly veg.")
    elif diet_norm == "eggetarian":
        if veg_type not in {"veg", "egg"}:
            reasons.append(f"Dish {dish.id} is {veg_type}, not allowed for eggetarian.")

    if veg_type == "egg" and "egg" in user_allergens:
        reasons.append(f"Dish {dish.id} contains egg.")

    if conflicts:
        reasons.append(f"Dish {dish.id} contains restricted allergens: {', '.join(sorted(conflicts))}.")

    return (len(reasons) == 0), reasons


def requires_high_value_reconfirmation(subtotal: float) -> bool:
    return float(subtotal) > HIGH_VALUE_THRESHOLD_INR