// Why this file exists: present tool-backed restaurant and dish results as clear, actionable cards.
import { useId, useState } from "react";
import type {
  DietType,
  DishRecommendation,
  DishSortBy,
  Recommendation,
  RestaurantRecommendation,
} from "../types";
import {
  filterDishRecommendations,
  groupDishVariants,
  hasMenuMatch,
  sortDishRecommendations,
} from "../dishRecommendations";

interface Props {
  recommendations: Recommendation[];
  budget: number;
  city: string;
  diet: DietType;
  allergens: string[];
  query: string;
  onAddDish: (dishId: string) => void;
  onFollowUp: (prompt: string) => void;
}

function isDishSortBy(value: string): value is DishSortBy {
  return value === "relevance"
    || value === "price-asc"
    || value === "price-desc"
    || value === "eta"
    || value === "rating";
}

function ClockIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="clock-icon">
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 4.5V8l2.25 1.5" />
    </svg>
  );
}

export function RecommendationCards({
  recommendations,
  budget,
  city,
  diet,
  allergens,
  query,
  onAddDish,
  onFollowUp,
}: Props) {
  const [selectedDishId, setSelectedDishId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<DishSortBy>("relevance");
  const [underBudget, setUnderBudget] = useState(false);
  const [maxPrice, setMaxPrice] = useState("");
  const [restaurantFilter, setRestaurantFilter] = useState("");
  const [variantFilter, setVariantFilter] = useState("");
  const [minRating, setMinRating] = useState("");
  const [selectedVariantByGroup, setSelectedVariantByGroup] = useState<Record<string, string>>({});
  const filterId = useId();
  const normalizedAllergens = allergens.map((allergen) => allergen.trim().toLowerCase()).filter(Boolean);
  const parsedMaxPrice = maxPrice.trim() ? Number(maxPrice) : null;
  const effectiveMaxPrice = parsedMaxPrice !== null && Number.isFinite(parsedMaxPrice) && parsedMaxPrice >= 0
    ? parsedMaxPrice
    : null;
  const parsedMinRating = minRating ? Number(minRating) : null;
  const effectiveMinRating = parsedMinRating !== null && Number.isFinite(parsedMinRating)
    ? parsedMinRating
    : null;

  const sourceDishes = recommendations.filter(
    (item): item is DishRecommendation => item.kind === "dish" && item.allowed,
  );
  const dishRecommendations = filterDishRecommendations(sourceDishes, city, diet, normalizedAllergens);
  const hasMatchingDish = hasMenuMatch(query, dishRecommendations);
  const restaurantRecommendations = recommendations.filter(
    (item): item is RestaurantRecommendation => (
      item.kind === "restaurant"
      && (!city.trim() || item.city.trim().toLowerCase() === city.trim().toLowerCase())
    ),
  );
  const restaurantOptions = [...new Map(
    dishRecommendations.map((item) => [item.restaurantId, item.restaurantName]),
  ).entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((left, right) => left.name.localeCompare(right.name));
  const variants = [...new Set(dishRecommendations.flatMap((item) => item.variant ? [item.variant] : []))]
    .sort((left, right) => left.localeCompare(right));

  const filteredDishes = dishRecommendations.filter((item) => (
    (!underBudget || (item.price !== null && item.price <= budget))
    && (effectiveMaxPrice === null || (item.price !== null && item.price <= effectiveMaxPrice))
    && (!restaurantFilter || item.restaurantId === restaurantFilter)
    && (!variantFilter || item.variant === variantFilter)
    && (effectiveMinRating === null || item.rating >= effectiveMinRating)
  ));
  const sortedDishes = sortDishRecommendations(filteredDishes, sortBy);
  const dishGroups = groupDishVariants(sortedDishes);

  const hasActiveFilters = underBudget || Boolean(
    maxPrice || restaurantFilter || variantFilter || minRating || sortBy !== "relevance",
  );
  const showFilterPanel = sourceDishes.length > 0 && hasMatchingDish;

  function resetFilters() {
    setSortBy("relevance");
    setUnderBudget(false);
    setMaxPrice("");
    setRestaurantFilter("");
    setVariantFilter("");
    setMinRating("");
  }

  return (
    <div className="recommendation-results">
      {showFilterPanel && (
        <section className="dish-filter-panel" aria-label="Filter and sort dish recommendations">
          <div className="dish-filter-heading">
            <strong>Filter &amp; Sort</strong>
            <span className="dish-filter-count" aria-live="polite">
              Showing {sortedDishes.length} of {dishRecommendations.length} dishes
            </span>
          </div>
          <div className="dish-filter-controls">
            <label className="dish-filter-field dish-filter-sort" htmlFor={`${filterId}-sort`}>
              Sort by
              <select
                id={`${filterId}-sort`}
                value={sortBy}
                onChange={(event) => {
                  if (isDishSortBy(event.target.value)) setSortBy(event.target.value);
                }}
              >
                <option value="relevance">Relevance</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="eta">Fastest ETA / Nearest</option>
                <option value="rating">Highest Rated</option>
              </select>
            </label>
            <label className="dish-filter-toggle">
              <input type="checkbox" checked={underBudget} onChange={(event) => setUnderBudget(event.target.checked)} />
              Under budget
            </label>
            <label className="dish-filter-field dish-filter-max-price" htmlFor={`${filterId}-price`}>
              Max price
              <input
                id={`${filterId}-price`}
                type="number"
                min="0"
                step="50"
                value={maxPrice}
                onChange={(event) => setMaxPrice(event.target.value)}
                placeholder="Any"
              />
            </label>
            <label className="dish-filter-field dish-filter-restaurant" htmlFor={`${filterId}-restaurant`}>
              Restaurant
              <select
                id={`${filterId}-restaurant`}
                value={restaurantFilter}
                onChange={(event) => setRestaurantFilter(event.target.value)}
              >
                <option value="">All restaurants</option>
                {restaurantOptions.map((restaurant) => (
                  <option key={restaurant.id} value={restaurant.id}>{restaurant.name}</option>
                ))}
              </select>
            </label>
            {variants.length > 0 && (
              <label className="dish-filter-field dish-filter-variant" htmlFor={`${filterId}-variant`}>
                Variant
                <select id={`${filterId}-variant`} value={variantFilter} onChange={(event) => setVariantFilter(event.target.value)}>
                  <option value="">All variants</option>
                  {variants.map((variant) => <option key={variant} value={variant}>{variant}</option>)}
                </select>
              </label>
            )}
            <label className="dish-filter-field dish-filter-rating" htmlFor={`${filterId}-rating`}>
              Min rating
              <select id={`${filterId}-rating`} value={minRating} onChange={(event) => setMinRating(event.target.value)}>
                <option value="">Any rating</option>
                <option value="4">4.0+</option>
                <option value="4.5">4.5+</option>
              </select>
            </label>
            <button type="button" className="btn dish-filter-reset" onClick={resetFilters} disabled={!hasActiveFilters}>
              Reset
            </button>
          </div>
        </section>
      )}
      {showFilterPanel && sortedDishes.length === 0 && (
        <p className="empty-recommendations">
          No dishes match your current filters.
          <button type="button" className="text-button" onClick={resetFilters}>Clear filters</button>
        </p>
      )}
      {!hasMatchingDish && dishGroups.length > 0 && (
        <section className="nearby-alternatives" aria-label="Nearby alternatives">
          <div>
            <h3>Nearby alternatives</h3>
            <p>These dishes are available nearby, but do not match your request.</p>
          </div>
          <div className="nearby-alternative-prompts">
            {dishGroups.slice(0, 3).map((group) => (
              <button
                key={group.key}
                type="button"
                className="suggestion-chip"
                onClick={() => onFollowUp(`Tell me about ${group.name} at ${group.items[0].restaurantName}`)}
              >
                Ask about {group.name}<span aria-hidden="true">→</span>
              </button>
            ))}
          </div>
        </section>
      )}
      <div className="recommendation-grid" aria-label="Food and restaurant recommendations">
        {restaurantRecommendations.map((item) => (
          <article className="recommendation-card" key={`restaurant-${item.id}`}>
            <span className="recommendation-kicker">Restaurant</span>
            <h3>{item.name}</h3>
            <p>{item.cuisine} · {item.city}</p>
            <div className="recommendation-meta">
              <span>★ {item.rating.toFixed(1)}</span>
              <span><ClockIcon /> {item.etaMinutes === null ? "ETA unavailable" : `About ${item.etaMinutes} min`}</span>
            </div>
            <p className="restaurant-price-band">Price band: {item.priceBand} / 4</p>
            <span className={item.isOpen ? "open-status" : "closed-status"}>
              {item.isOpen ? "Open now" : "Currently closed"}
            </span>
          </article>
        ))}
        {dishGroups.map((group) => {
          const item = group.items.find((candidate) => candidate.id === selectedVariantByGroup[group.key])
            ?? group.items[0];
          return (
            <article className="recommendation-card dish-card" key={group.key}>
              <span className="recommendation-kicker">Dish</span>
              <div className="dish-card-title">
                <h3>{group.name}</h3>
                {group.items.length > 1 ? (
                  <select
                    className="dish-variant-select"
                    aria-label={`Choose a variant of ${group.name}`}
                    value={item.id}
                    onChange={(event) => setSelectedVariantByGroup((current) => ({
                      ...current,
                      [group.key]: event.target.value,
                    }))}
                  >
                    {group.items.map((variant) => (
                      <option key={variant.id} value={variant.id}>
                        {variant.variant ?? "Standard"}
                        {variant.price === null ? "" : ` · INR ${variant.price.toLocaleString("en-IN")}`}
                      </option>
                    ))}
                  </select>
                ) : item.variant ? (
                  <span className="dish-variant">{item.variant}</span>
                ) : null}
              </div>
              <p>{item.restaurantName} · {item.city}</p>
              <div className="recommendation-meta dish-recommendation-meta">
                <strong>{item.price === null ? "Price unavailable" : `INR ${item.price.toLocaleString("en-IN")}`}</strong>
                <span>
                  <ClockIcon />
                  {item.etaMinutes === null ? "ETA unavailable" : `About ${item.etaMinutes} min`}
                </span>
                <span>★ {item.rating.toFixed(1)}</span>
                {item.distanceKm !== null && <span>{item.distanceKm.toFixed(1)} km away</span>}
              </div>
              <div className="recommendation-actions">
                {selectedDishId === item.id ? (
                  <>
                    <span>Add this item to your cart?</span>
                    <button type="button" className="btn primary" onClick={() => {
                      onAddDish(item.id);
                      setSelectedDishId(null);
                    }}>
                      Yes, add it
                    </button>
                    <button type="button" className="text-button" onClick={() => setSelectedDishId(null)}>
                      Not now
                    </button>
                  </>
                ) : (
                  <button type="button" className="btn primary" onClick={() => setSelectedDishId(item.id)}>
                    Select item
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
