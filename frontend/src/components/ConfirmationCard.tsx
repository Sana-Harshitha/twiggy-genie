// Shows an order preview and collects the user's final confirmation.
import type { OrderPreview } from "../types";

interface Props {
  preview: OrderPreview | null;
  lastOrderId: string | null;
  disabled: boolean;
  onConfirm: () => void;
  onDismiss: () => void;
}

export function ConfirmationCard({
  preview,
  lastOrderId,
  disabled,
  onConfirm,
  onDismiss,
}: Props) {
  return (
    <aside className="panel">
      <div className="panel-header">
        <strong>Order Preview & Guardrails</strong>
      </div>
      <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {preview ? (
          <div className="preview-card">
            <div>
              <strong>Confirmation Required</strong>
              <div style={{ fontFamily: "monospace", fontSize: 12, marginTop: 2 }}>
                {preview.confirmationId}
              </div>
            </div>
            {preview.restaurant && <div>Restaurant: {preview.restaurant}</div>}
            {typeof preview.subtotal === "number" && (
              <div>Subtotal: INR {preview.subtotal.toLocaleString("en-IN")}</div>
            )}
            {typeof preview.etaMinutes === "number" && <div>ETA: ~{preview.etaMinutes} mins</div>}
            {preview.highValueWarning && (
              <div className="banner warn" style={{ margin: 0 }}>
                Subtotal exceeds INR 2,000. Explicit re-confirmation required before placing.
              </div>
            )}
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="btn primary"
                disabled={disabled}
                onClick={onConfirm}
              >
                Confirm Order
              </button>
              <button type="button" className="btn" disabled={disabled} onClick={onDismiss}>
                Dismiss
              </button>
            </div>
          </div>
        ) : (
          <p style={{ color: "var(--ink-muted)", fontSize: 13, margin: 0 }}>
            No pending order preview. Ask Twiggy Genie to add items or preview checkout.
          </p>
        )}

        {lastOrderId && (
          <div className="chip" style={{ borderRadius: 10, padding: 10 }}>
            Latest Order ID: <strong>{lastOrderId}</strong>
          </div>
        )}
      </div>
    </aside>
  );
}