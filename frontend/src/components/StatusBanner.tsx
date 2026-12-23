// Displays dismissible error and warning messages.
interface Props {
  kind: "error" | "warn";
  message: string;
  onDismiss?: () => void;
}

export function StatusBanner({ kind, message, onDismiss }: Props) {
  return (
    <div className={`banner ${kind}`} role="alert">
      <span>{message}</span>
      {onDismiss && (
        <button type="button" className="btn" onClick={onDismiss}>
          Dismiss
        </button>
      )}
    </div>
  );
}