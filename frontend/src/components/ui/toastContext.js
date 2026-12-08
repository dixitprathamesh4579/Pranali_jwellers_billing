import { createContext, useContext } from "react";

export const ToastContext = createContext(null);

/**
 * Access app-wide non-blocking toast notifications.
 */
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider.");
  }
  return ctx;
}
