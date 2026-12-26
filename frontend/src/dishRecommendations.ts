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

function matchesAllergens(dish: DishRecommendation, allergens: Set<string>): boolean {
  if (dish.dietType === "egg" && allergens.has("egg")) return false;
  return !dish.allergens.some((allergen) => allergens.has(allergen.trim().toLowerCase()));
}

export function filterDishRecommendations(
  dishes: DishRecommendation[],
  city: string,
  diet: DietType,
  allergens: string[],
): DishRecommendation[] {
  const normalizedCity = city.trim().toLowerCase();
  const allergenSet = new Set(allergens.map((allergen) => allergen.trim().toLowerCase()).filter(Boolean));
  return dishes.filter((dish) => (
    dish.allowed
    && (!normalizedCity || dish.city.trim().toLowerCase() === normalizedCity)
    && matchesDiet(dish, diet)
    && matchesAllergens(dish, allergenSet)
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
