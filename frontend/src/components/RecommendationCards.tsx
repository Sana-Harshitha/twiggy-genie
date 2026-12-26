// Why this file exists: present tool-backed restaurant and dish results as clear, actionable cards.
import { useState } from "react";
import type { Recommendation } from "../types";

interface Props {
  recommendations: Recommendation[];
  onAddDish: (dishId: string) => void;
}

function ClockIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="clock-icon">
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 4.5V8l2.25 1.5" />
    </svg>
  );
}

export function RecommendationCards({ recommendations, onAddDish }: Props) {
  const [selectedDishId, setSelectedDishId] = useState<string | null>(null);

  return (
    <div className="recommendation-grid" aria-label="Food and restaurant recommendations">
      {recommendations.map((item) =>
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
  );
}
