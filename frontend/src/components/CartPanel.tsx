// Why this file exists: show restaurant-separated cart checkout and the user's saved order history.
import { useState } from "react";
import type { CartSnapshot, OrderPreview, OrderRecord } from "../types";

interface Props {
  section: "cart" | "orders";
  cart: CartSnapshot | null;
  orders: OrderRecord[];
  previews: Record<string, OrderPreview>;
  busy: boolean;
  onRemoveItem: (dishId: string) => void;
  onPreview: (restaurantId: string) => void;
  onPlaceOrder: (preview: OrderPreview, confirmHighValue: boolean) => void;
  onCancelOrder: (orderId: string) => void;
}

function ClockIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="clock-icon">
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 4.5V8l2.25 1.5" />
    </svg>
  );
}

function RestaurantCheckout({
  group,
  preview,
  busy,
  onRemoveItem,
  onPreview,
  onPlaceOrder,
}: {
  group: NonNullable<CartSnapshot["groups"]>[number];
  preview?: OrderPreview;
  busy: boolean;
  onRemoveItem: Props["onRemoveItem"];
  onPreview: Props["onPreview"];
  onPlaceOrder: Props["onPlaceOrder"];
}) {
  const [confirmedPreviewId, setConfirmedPreviewId] = useState<string | null>(null);
  const highValueConfirmed = confirmedPreviewId === preview?.confirmationId;

  return (
    <section className="cart-restaurant">
      <header className="cart-restaurant-heading">
        <div><h3>{group.restaurant_name}</h3><span>{group.city}</span></div>
        <span className="eta-label"><ClockIcon /> About {group.eta_minutes} min</span>
      </header>
      <ul className="cart-items">
        {group.items.map((item) => (
          <li key={item.dish_id}>
            <span>{item.name} × {item.quantity}</span>
            <span>INR {item.line_total.toLocaleString("en-IN")}</span>
            <button type="button" className="text-button danger-text" onClick={() => onRemoveItem(item.dish_id)} disabled={busy}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      <div className="cart-subtotal"><strong>Subtotal</strong><strong>INR {group.subtotal.toLocaleString("en-IN")}</strong></div>
      {group.requires_high_value_confirm && (
        <p className="high-value-note">This restaurant's subtotal is over INR 2,000 and needs an extra confirmation.</p>
      )}
      {!preview ? (
        <button type="button" className="btn primary" onClick={() => onPreview(group.restaurant_id)} disabled={busy}>
          Review and checkout
        </button>
      ) : (
        <div className="checkout-preview">
          <p>Deliver to: {preview.deliveryAddress}</p>
          <p>Estimated delivery: about {preview.etaMinutes} min</p>
          {preview.highValueWarning && (
            <label className="high-value-confirm">
              <input
                type="checkbox"
                checked={highValueConfirmed}
                onChange={(event) => setConfirmedPreviewId(event.target.checked ? preview.confirmationId : null)}
              />
              I explicitly confirm this high-value order.
            </label>
          )}
          <button
            type="button"
            className="btn primary"
            disabled={busy || (Boolean(preview.highValueWarning) && !highValueConfirmed)}
            onClick={() => onPlaceOrder(preview, highValueConfirmed)}
          >
            Place order
          </button>
        </div>
      )}
    </section>
  );
}

export function CartPanel({
  section,
  cart,
  orders,
  previews,
  busy,
  onRemoveItem,
  onPreview,
  onPlaceOrder,
  onCancelOrder,
}: Props) {
  return (
    <aside className="panel cart-panel">
      <div className="panel-header"><strong>{section === "cart" ? "Your cart" : "Previous orders"}</strong></div>
      <div className="panel-body">
        {section === "cart" ? (
          !cart || cart.groups.length === 0 ? (
            <p className="empty-panel-message">Your cart is empty. Choose a dish from the recommendations to add it.</p>
          ) : (
            <div className="cart-groups">
              {cart.groups.map((group) => (
                <RestaurantCheckout
                  key={group.restaurant_id}
                  group={group}
                  preview={previews[group.restaurant_id]}
                  busy={busy}
                  onRemoveItem={onRemoveItem}
                  onPreview={onPreview}
                  onPlaceOrder={onPlaceOrder}
                />
              ))}
            </div>
          )
        ) : (
          <section className="order-history">
            {orders.length === 0 ? (
              <p className="empty-panel-message">Orders placed with this account will appear here.</p>
            ) : orders.map((order) => {
              const canCancel = !["OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"].includes(order.status);
              return (
                <article className="order-history-card" key={order.order_id}>
                  <div className="order-history-heading">
                    <strong>{order.restaurant_name}</strong>
                    <span className={`order-status ${order.status.toLowerCase()}`}>{order.status.replaceAll("_", " ")}</span>
                  </div>
                  <p>{order.items.map((item) => `${item.name} × ${item.quantity}`).join(", ")}</p>
                  <div className="recommendation-meta">
                    <span>INR {order.total_amount.toLocaleString("en-IN")}</span>
                    <span><ClockIcon /> About {order.eta_minutes} min</span>
                  </div>
                  <small>Order ID: {order.order_id}</small>
                  {canCancel && (
                    <button type="button" className="text-button danger-text" onClick={() => onCancelOrder(order.order_id)} disabled={busy}>
                      Cancel order
                    </button>
                  )}
                </article>
              );
            })}
          </section>
        )}
      </div>
    </aside>
  );
}
