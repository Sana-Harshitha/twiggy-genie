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

const MENU_QUERY_STOP_WORDS = new Set([
  "a", "about", "and", "any", "are", "at", "below", "budget", "can", "comfort", "could", "deliver",
  "desserts", "dinner", "do", "find", "food", "for", "fresh", "give", "healthy", "help", "in", "indian",
  "into", "is", "jain", "light", "lunch", "me", "meal", "menu", "near", "nearby", "need", "of", "on",
  "or", "order", "options", "please", "recommend", "recommendation", "rs", "rupee", "rupees", "show",
  "some", "something", "spicy", "suggest", "tasty", "the", "to", "under", "vegetarian", "veg", "want",
  "what", "with", "would", "₹", "inr",
]);

const MENU_CATEGORY_ALIASES: Record<string, string[]> = {
  dessert: ["dessert", "sweet", "custard", "jamun", "rasmalai", "halwa", "kheer", "laddu", "ladoo", "pudding", "cake"],
  biryani: ["biryani", "biriyani"],
  rice: ["rice", "pulao", "pulav"],
};

const MENU_CATEGORY_BY_TERM = new Map(
  Object.entries(MENU_CATEGORY_ALIASES).flatMap(([category, aliases]) => aliases.map((alias) => [alias, category])),
);

function normalizedMenuTokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).map((token) => {
    if (token.endsWith("ies") && token.length > 4) return `${token.slice(0, -3)}y`;
    if (token.endsWith("s") && token.length > 3 && !token.endsWith("ss")) return token.slice(0, -1);
    return token;
  });
}

function menuConcept(token: string): string {
  return MENU_CATEGORY_BY_TERM.get(token) ?? token;
}

export function hasMenuMatch(query: string, dishes: DishRecommendation[]): boolean {
  const queryTerms = normalizedMenuTokens(query)
    .filter((token) => !MENU_QUERY_STOP_WORDS.has(token) && !/^\d+$/.test(token))
    .map(menuConcept);
  if (queryTerms.length === 0) return true;

  return dishes.some((dish) => {
    const dishTerms = new Set(normalizedMenuTokens(dish.name).map(menuConcept));
    return queryTerms.some((term) => dishTerms.has(term));
  });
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
