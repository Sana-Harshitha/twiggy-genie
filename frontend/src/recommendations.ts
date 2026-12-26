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

export function parseEtaMinutes(value: unknown): number | null {
  const numeric = finiteNumber(value);
  if (numeric !== null) return numeric >= 0 ? numeric : null;
  if (typeof value !== "string") return null;

  const match = value.match(/^(?:eta\s*:\s*)?(?:about\s*)?(\d+(?:\.\d+)?)\s*(?:min(?:ute)?s?)?$/i);
  if (!match) return null;
  const minutes = Number(match[1]);
  return Number.isFinite(minutes) && minutes >= 0 ? minutes : null;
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
  const rawName = normalizedString(row.name) ?? dishId;
  const variantSuffix = rawName.match(/\s*\((Regular|Combo|Special|Large)\)\s*$/i);
  return {
    kind: "dish",
    id: dishId,
    dishId,
    name: variantSuffix ? rawName.slice(0, variantSuffix.index).trim() : rawName,
    restaurantId,
    restaurantName: normalizedString(row.restaurant_name)
      ?? normalizedString(restaurant?.name)
      ?? restaurantId,
    city: normalizedString(row.city) ?? normalizedString(restaurant?.city) ?? "",
    price: finiteNumber(row.price_inr) ?? finiteNumber(row.price),
    etaMinutes: parseEtaMinutes(row.eta_minutes) ?? parseEtaMinutes(restaurant?.eta_minutes),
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
    variant: normalizedString(row.variant) ?? variantSuffix?.[1] ?? null,
    allowed: true,
    guardrailReasons: Array.isArray(row.guardrail_reasons)
      ? row.guardrail_reasons.map(String)
      : [],
  };
}
