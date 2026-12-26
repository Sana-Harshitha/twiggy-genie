// Why this file exists: present tool-backed restaurant and dish results as clear, actionable cards.
import { useId, useState } from "react";
import type { DishRecommendation, Recommendation, RestaurantRecommendation } from "../types";

interface Props {
  recommendations: Recommendation[];
  budget: number;
  onAddDish: (dishId: string) => void;
}

type SortBy = "relevance" | "price-asc" | "price-desc" | "eta" | "rating";

function compareNullableNumbers(left: number | null, right: number | null): number {
  if (left === null) return right === null ? 0 : 1;
  if (right === null) return -1;
  return left - right;
}

function ClockIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="clock-icon">
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 4.5V8l2.25 1.5" />
    </svg>
  );
}

export function RecommendationCards({ recommendations, budget, onAddDish }: Props) {
  const [selectedDishId, setSelectedDishId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortBy>("relevance");
  const [underBudget, setUnderBudget] = useState(false);
  const [maxPrice, setMaxPrice] = useState("");
  const [restaurantFilter, setRestaurantFilter] = useState("");
  const [variantFilter, setVariantFilter] = useState("");
  const [minRating, setMinRating] = useState("");
  const filterId = useId();

  const restaurantRecommendations = recommendations.filter(
    (item): item is RestaurantRecommendation => item.kind === "restaurant",
  );
  const dishRecommendations = recommendations.filter(
    (item): item is DishRecommendation => item.kind === "dish" && item.allowed,
  );
  const restaurantNames = [...new Set(dishRecommendations.map((item) => item.restaurantName))]
    .sort((left, right) => left.localeCompare(right));
  const variants = [...new Set(dishRecommendations.flatMap((item) => item.variant ? [item.variant] : []))]
    .sort((left, right) => left.localeCompare(right));
  const parsedMaxPrice = maxPrice.trim() ? Number(maxPrice) : null;
  const effectiveMaxPrice = parsedMaxPrice !== null && Number.isFinite(parsedMaxPrice) && parsedMaxPrice >= 0
    ? parsedMaxPrice
    : null;
  const effectiveMinRating = minRating ? Number(minRating) : null;

  const filteredDishes = dishRecommendations.filter((item) => (
    (!underBudget || (item.price !== null && item.price <= budget))
    && (effectiveMaxPrice === null || (item.price !== null && item.price <= effectiveMaxPrice))
    && (!restaurantFilter || item.restaurantName === restaurantFilter)
    && (!variantFilter || item.variant === variantFilter)
    && (effectiveMinRating === null || item.rating >= effectiveMinRating)
  ));
  const sortedDishes = [...filteredDishes];
  if (sortBy === "price-asc") {
    sortedDishes.sort((left, right) => compareNullableNumbers(left.price, right.price));
  } else if (sortBy === "price-desc") {
    sortedDishes.sort((left, right) => compareNullableNumbers(right.price, left.price));
  } else if (sortBy === "eta") {
    sortedDishes.sort((left, right) => (
      compareNullableNumbers(left.etaMinutes, right.etaMinutes)
      || compareNullableNumbers(left.distanceKm, right.distanceKm)
    ));
  } else if (sortBy === "rating") {
    sortedDishes.sort((left, right) => right.rating - left.rating);
  }

  const hasActiveFilters = underBudget || Boolean(
    maxPrice || restaurantFilter || variantFilter || minRating || sortBy !== "relevance",
  );
  function resetFilters() {
    setSortBy("relevance");
    setUnderBudget(false);
    setMaxPrice("");
    setRestaurantFilter("");
    setVariantFilter("");
    setMinRating("");
  }

  return (
    <>
      {dishRecommendations.length > 0 && (
        <section className="dish-filter-panel" aria-label="Filter and sort dish recommendations">
          <div className="dish-filter-heading">
            <strong>Filter &amp; Sort</strong>
            <span aria-live="polite">
              Showing {sortedDishes.length} of {dishRecommendations.length} dishes
            </span>
          </div>
          <div className="dish-filter-controls">
            <label htmlFor={`${filterId}-sort`}>
              Sort by
              <select id={`${filterId}-sort`} value={sortBy} onChange={(event) => setSortBy(event.target.value as SortBy)}>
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
            <label htmlFor={`${filterId}-price`}>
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
            <label htmlFor={`${filterId}-restaurant`}>
              Restaurant
              <select
                id={`${filterId}-restaurant`}
                value={restaurantFilter}
                onChange={(event) => setRestaurantFilter(event.target.value)}
              >
                <option value="">All restaurants</option>
                {restaurantNames.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            {variants.length > 0 && (
              <label htmlFor={`${filterId}-variant`}>
                Variant
                <select id={`${filterId}-variant`} value={variantFilter} onChange={(event) => setVariantFilter(event.target.value)}>
                  <option value="">All variants</option>
                  {variants.map((variant) => <option key={variant} value={variant}>{variant}</option>)}
                </select>
              </label>
            )}
            <label htmlFor={`${filterId}-rating`}>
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
      <div className="recommendation-grid" aria-label="Food and restaurant recommendations">
      {[...restaurantRecommendations, ...sortedDishes].map((item) =>
        item.kind === "restaurant" ? (
          <article className="recommendation-card" key={`restaurant-${item.id}`}>
            <span className="recommendation-kicker">Restaurant</span>
            <h3>{item.name}</h3>
            <p>{item.cuisine} · {item.city}</p>
            <div className="recommendation-meta">
              <span>★ {item.rating.toFixed(1)}</span>
              <span><ClockIcon /> About {item.etaMinutes} min</span>
            </div>
            <p className="restaurant-price-band">Price band: {item.priceBand} / 4</p>
            <span className={item.isOpen ? "open-status" : "closed-status"}>
              {item.isOpen ? "Open now" : "Currently closed"}
            </span>
          </article>
        ) : (
          <article className="recommendation-card" key={`dish-${item.id}`}>
            <span className="recommendation-kicker">Dish</span>
            <h3>{item.name}</h3>
            <p>{item.restaurantName} · {item.city}</p>
            <div className="recommendation-meta">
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
        ),
      )}
      </div>
    </>
  );
}
