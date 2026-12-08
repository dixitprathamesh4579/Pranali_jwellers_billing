import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ToastContext } from "./toastContext.js";
import "./Toast.css";

const DEFAULT_DURATION = 4200;
const MAX_TOASTS = 4;

const TYPE_ICONS = {
  success: "✓",
  error: "!",
  info: "ℹ",
};

/**
 * Provides non-blocking, app-wide toast notifications in place of browser alerts.
 */
export default function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  const dismissToast = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    ({ type = "info", title = "", message = "", duration = DEFAULT_DURATION }) => {
      if (!message && !title) return null;
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      setToasts((prev) => [...prev.slice(-(MAX_TOASTS - 1)), { id, type, title, message }]);

      if (duration > 0) {
        const timer = setTimeout(() => {
          dismissToast(id);
        }, duration);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [dismissToast]
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const value = useMemo(
    () => ({
      showToast,
      dismissToast,
      success: (message, options = {}) =>
        showToast({ ...options, type: "success", message }),
      error: (message, options = {}) =>
        showToast({ ...options, type: "error", message }),
      info: (message, options = {}) =>
        showToast({ ...options, type: "info", message }),
    }),
    [showToast, dismissToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}

      <div className="pj-toast-region" aria-live="polite" aria-atomic="false">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pj-toast pj-toast-${toast.type}`}
            role={toast.type === "error" ? "alert" : "status"}
          >
            <span className="pj-toast-icon" aria-hidden="true">
              {TYPE_ICONS[toast.type] || TYPE_ICONS.info}
            </span>

            <div className="pj-toast-body">
              {toast.title && <strong className="pj-toast-title">{toast.title}</strong>}
              {toast.message && <p className="pj-toast-message">{toast.message}</p>}
            </div>

            <button
              type="button"
              className="pj-toast-close"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
