import assert from "node:assert/strict";
import { test } from "node:test";
import {
  filterDishRecommendations,
  groupDishVariants,
  hasMenuMatch,
  sortDishRecommendations,
} from "../src/dishRecommendations.ts";
import { normalizeDishRecommendation } from "../src/recommendations.ts";

function dish(id, price, overrides = {}) {
  return {
    kind: "dish",
    id,
    dishId: id,
    name: id,
    restaurantId: "R001",
    restaurantName: "Test Kitchen",
    city: "Bengaluru",
    price,
    etaMinutes: 30,
    distanceKm: 2,
    rating: 4.2,
    restaurantRating: 4.5,
    dietType: "veg",
    jainFriendly: true,
    spiceLevel: 1,
    prepMinutes: 15,
    allergens: [],
    variant: null,
    allowed: true,
    guardrailReasons: [],
    ...overrides,
  };
}

test("price sorting compares numeric INR values and keeps missing prices last", () => {
  const dishes = [
    dish("D286", 286),
    dish("D228", 228),
    dish("D343", 343),
    dish("DUnknown", null),
  ];

  assert.deepEqual(
    sortDishRecommendations(dishes, "price-asc").map((item) => item.id),
    ["D228", "D286", "D343", "DUnknown"],
  );
  assert.deepEqual(
    sortDishRecommendations(dishes, "price-desc").map((item) => item.id),
    ["D343", "D286", "D228", "DUnknown"],
  );
  assert.deepEqual(sortDishRecommendations(dishes, "relevance").map((item) => item.id), [
    "D286",
    "D228",
    "D343",
    "DUnknown",
  ]);
});

test("ETA normalization parses display strings and safely rejects missing or invalid values", () => {
  const base = { allowed_for_profile: true, dish_id: "D0001", restaurant_id: "R001" };
  assert.equal(normalizeDishRecommendation({ ...base, eta_minutes: "About 51 min" }).etaMinutes, 51);
  assert.equal(normalizeDishRecommendation({ ...base, eta_minutes: "not available" }).etaMinutes, null);
  assert.equal(normalizeDishRecommendation({ ...base, eta_minutes: null }).etaMinutes, null);
});

test("profile filtering never returns a dish containing a saved allergen", () => {
  const visible = filterDishRecommendations(
    [
      dish("Safe"),
      dish("Peanut", 250, { allergens: ["Peanut"] }),
      dish("Peanut Chikki Large"),
      dish("Blocked", 250, { allowed: false }),
    ],
    "Bengaluru",
    "veg",
    [" peanut "],
  );

  assert.deepEqual(visible.map((item) => item.id), ["Safe"]);
});

test("allergen matching catches saved allergens in dish names even when metadata is missing", () => {
  const visible = filterDishRecommendations(
    [dish("Peanut Chikki Large"), dish("Fruit Custard")],
    "Bengaluru",
    "veg",
    [" PEANUT "],
  );

  assert.deepEqual(visible.map((item) => item.id), ["Fruit Custard"]);
});

test("dish variants group by restaurant and base name without duplicate variant options", () => {
  const groups = groupDishVariants([
    dish("Fruit-Regular", 120, { name: "Fruit Custard", variant: "Regular" }),
    dish("Fruit-Regular-Duplicate", 130, { name: "Fruit Custard", variant: "Regular" }),
    dish("Fruit-Combo", 180, { name: "Fruit Custard", variant: "Combo" }),
    dish("Other-Restaurant", 120, { name: "Fruit Custard", restaurantId: "R002", variant: "Regular" }),
  ]);

  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].items.map((item) => item.id), ["Fruit-Regular", "Fruit-Combo"]);
  assert.equal(groups[1].items.length, 1);
});

test("normalization extracts known variant suffixes from dish names", () => {
  const recommendation = normalizeDishRecommendation({
    allowed_for_profile: true,
    dish_id: "D0001",
    restaurant_id: "R001",
    name: "Fruit Custard (Large)",
  });

  assert.equal(recommendation.name, "Fruit Custard");
  assert.equal(recommendation.variant, "Large");
});

test("no-match detection does not treat dessert alternatives as a biryani menu match", () => {
  const desserts = [
    dish("Custard", 120, { name: "Fruit Custard" }),
    dish("Jamun", 90, { name: "Gulab Jamun" }),
  ];

  assert.equal(hasMenuMatch("Find me biryani under INR 400", desserts), false);
  assert.equal(hasMenuMatch("Show me desserts", desserts), true);
  assert.equal(hasMenuMatch("Suggest a light lunch under INR 400", desserts), true);
});
