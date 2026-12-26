import type { DietType, DishRecommendation, DishSortBy } from "./types";

function compareNullableNumbers(left: number | null, right: number | null): number {
  if (left === null) return right === null ? 0 : 1;
  if (right === null) return -1;
  return left - right;
}

function matchesDiet(dish: DishRecommendation, diet: DietType): boolean {
  if (diet === "veg") return dish.dietType === "veg";
  if (diet === "jain") return dish.dietType === "veg" && dish.jainFriendly;
  if (diet === "eggetarian") return dish.dietType === "veg" || dish.dietType === "egg";
  return dish.dietType !== "unknown";
}

function containsAllergenName(dishName: string, allergen: string): boolean {
  const nameTokens = dishName.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const allergenTokens = allergen.match(/[a-z0-9]+/g) ?? [];
  return allergenTokens.length > 0 && nameTokens.some((_, index) => (
    allergenTokens.every((token, offset) => nameTokens[index + offset] === token)
  ));
}

export interface DishVariantGroup {
  key: string;
  name: string;
  items: DishRecommendation[];
}

export function groupDishVariants(dishes: DishRecommendation[]): DishVariantGroup[] {
  const groups = new Map<string, DishVariantGroup>();
  for (const dish of dishes) {
    const name = dish.name.replace(/\s*\((Regular|Combo|Special|Large)\)\s*$/i, "").trim();
    const key = `${dish.restaurantId.trim().toLowerCase()}::${name.toLowerCase()}`;
    let group = groups.get(key);
    if (!group) {
      group = { key, name, items: [] };
      groups.set(key, group);
    }

    const variantKey = dish.variant?.trim().toLowerCase() || "standard";
    if (!group.items.some((item) => (item.variant?.trim().toLowerCase() || "standard") === variantKey)) {
      group.items.push(dish);
    }
  }
  return [...groups.values()];
}

export function getDishAllergenConflicts(dish: DishRecommendation, allergens: string[]): string[] {
  const allergenSet = new Set(allergens.map((allergen) => allergen.trim().toLowerCase()).filter(Boolean));
  const dishAllergens = new Set(dish.allergens.map((allergen) => allergen.trim().toLowerCase()));
  const conflicts = new Set(
    [...allergenSet].filter((allergen) => (
      dishAllergens.has(allergen) || containsAllergenName(dish.name, allergen)
    )),
  );
  if (dish.dietType === "egg" && allergenSet.has("egg")) conflicts.add("egg");
  return [...conflicts].sort();
}

export function filterDishRecommendations(
  dishes: DishRecommendation[],
  city: string,
  diet: DietType,
  allergens: string[],
): DishRecommendation[] {
  const normalizedCity = city.trim().toLowerCase();
  return dishes.filter((dish) => (
    dish.allowed
    && (!normalizedCity || dish.city.trim().toLowerCase() === normalizedCity)
    && matchesDiet(dish, diet)
    && getDishAllergenConflicts(dish, allergens).length === 0
  ));
}

export function sortDishRecommendations(
  dishes: DishRecommendation[],
  sortBy: DishSortBy,
): DishRecommendation[] {
  const sorted = [...dishes];
  if (sortBy === "price-asc") {
    sorted.sort((left, right) => compareNullableNumbers(left.price, right.price));
  } else if (sortBy === "price-desc") {
    sorted.sort((left, right) => {
      if (left.price === null) return right.price === null ? 0 : 1;
      if (right.price === null) return -1;
      return right.price - left.price;
    });
  } else if (sortBy === "eta") {
    sorted.sort((left, right) => (
      compareNullableNumbers(left.etaMinutes, right.etaMinutes)
      || compareNullableNumbers(left.distanceKm, right.distanceKm)
    ));
  } else if (sortBy === "rating") {
    sorted.sort((left, right) => right.rating - left.rating);
  }
  return sorted;
}
