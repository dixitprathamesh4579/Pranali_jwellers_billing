import { useEffect, useId } from "react";
import "./ConfirmDialog.css";

/**
 * Accessible in-app confirmation modal replacing native window.confirm popups.
 */
export default function ConfirmDialog({
  open,
  title,
  subtitle = "",
  message,
  details = [],
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  loading = false,
  error = "",
  onConfirm,
  onCancel,
}) {
  const titleId = useId();
  const messageId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !loading) {
        onCancel?.();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      className="pj-confirm-overlay"
      onClick={() => {
        if (!loading) onCancel?.();
      }}
    >
      <section
        className="pj-confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={message ? messageId : undefined}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="pj-confirm-header">
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button
            type="button"
            className="pj-confirm-close"
            disabled={loading}
            onClick={onCancel}
            aria-label="Close confirmation dialog"
          >
            ×
          </button>
        </div>

        {message && (
          <p id={messageId} className="pj-confirm-message">
            {message}
          </p>
        )}

        {details.length > 0 && (
          <div className="pj-confirm-details">
            {details.map((item) => (
              <div key={item.label} className="pj-confirm-detail-row">
                <span>{item.label}</span>
                <strong>{item.value}</strong>
              </div>
            ))}
          </div>
        )}

        {error && (
          <div className="pj-confirm-error" role="alert">
            {error}
          </div>
        )}

        <div className="pj-confirm-actions">
          <button
            type="button"
            className="pj-confirm-cancel"
            disabled={loading}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`pj-confirm-submit pj-confirm-submit-${tone}`}
            disabled={loading}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </section>
    </div>
  );
}
