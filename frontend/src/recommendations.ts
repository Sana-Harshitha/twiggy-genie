import type { DishRecommendation } from "./types";

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function finiteNumber(value: unknown): number | null {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim()
      ? Number(value)
      : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizedString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function normalizeDishRecommendation(
  value: unknown,
  restaurant: Record<string, unknown> | null = null,
): DishRecommendation | null {
  const row = asRecord(value);
  if (!row || row.allowed_for_profile !== true) return null;

  const dishId = normalizedString(row.dish_id) ?? normalizedString(row.id);
  const restaurantId = normalizedString(row.restaurant_id) ?? normalizedString(restaurant?.id);
  if (!dishId || !restaurantId) return null;

  const rawDietType = normalizedString(row.diet_type) ?? normalizedString(row.veg_type);
  return {
    kind: "dish",
    id: dishId,
    dishId,
    name: normalizedString(row.name) ?? dishId,
    restaurantId,
    restaurantName: normalizedString(row.restaurant_name)
      ?? normalizedString(restaurant?.name)
      ?? restaurantId,
    city: normalizedString(row.city) ?? normalizedString(restaurant?.city) ?? "",
    price: finiteNumber(row.price_inr) ?? finiteNumber(row.price),
    etaMinutes: finiteNumber(row.eta_minutes) ?? finiteNumber(restaurant?.eta_minutes),
    distanceKm: finiteNumber(row.distance_km) ?? finiteNumber(restaurant?.distance_km),
    rating: finiteNumber(row.rating) ?? 0,
    restaurantRating: finiteNumber(row.restaurant_rating) ?? finiteNumber(restaurant?.rating) ?? 0,
    dietType: rawDietType === "veg" || rawDietType === "egg" || rawDietType === "nonveg"
      ? rawDietType
      : "unknown",
    jainFriendly: row.jain_friendly === true,
    spiceLevel: finiteNumber(row.spice_level),
    prepMinutes: finiteNumber(row.prep_minutes),
    allergens: Array.isArray(row.allergens)
      ? row.allergens.filter((allergen): allergen is string => typeof allergen === "string")
      : [],
    variant: normalizedString(row.variant),
    allowed: true,
    guardrailReasons: Array.isArray(row.guardrail_reasons)
      ? row.guardrail_reasons.map(String)
      : [],
  };
}
