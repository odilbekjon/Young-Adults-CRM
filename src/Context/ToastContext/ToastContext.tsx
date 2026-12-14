import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from "react";
import { Snackbar, Alert, type AlertColor } from "@mui/material";

// How long a toast stays, by kind. The plain "done" / "heads-up" ones (the yellow
// toasts) are a glance and gone; an error carries a reason worth reading, so it
// stays a little longer.
const TOAST_DURATION_MS: Record<AlertColor, number> = {
  success: 2000,
  info: 2000,
  warning: 2500,
  error: 4000,
};

// ─── Types ────────────────────────────────────────────────────────────────────

interface ToastContextValue {
  showToast: (message: string, severity?: AlertColor) => void;
  success: (message: string) => void;
  error: (message: string) => void;
}

interface ToastState {
  message: string;
  severity: AlertColor;
  key: number;
}

// ─── Context ──────────────────────────────────────────────────────────────────

const ToastContext = createContext<ToastContextValue | null>(null);

export const useToast = (): ToastContextValue => {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
};

// ─── Provider ─────────────────────────────────────────────────────────────────

interface ProviderProps {
  children: ReactNode;
}

export const ToastProvider = ({ children }: ProviderProps) => {
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, severity: AlertColor = "success") => {
    setToast({ message, severity, key: Date.now() });
  }, []);

  const success = useCallback((message: string) => showToast(message, "success"), [showToast]);
  const error = useCallback((message: string) => showToast(message, "error"), [showToast]);

  // A click elsewhere on the page does not close it: the toast runs out on its own
  // within seconds, and a click that raises a NEW toast while an old one is up
  // would otherwise reach the old toast's click-away listener right after the new
  // one is set - and close it before anyone saw it.
  const handleClose = (_event?: unknown, reason?: string) => {
    if (reason === "clickaway") return;
    setToast(null);
  };

  // The toast's own clock, not the Snackbar's: MUI's one stops counting while the
  // pointer is over the toast or the window has lost focus, so a toast could sit
  // on the screen for as long as that lasted. This one always runs out.
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_DURATION_MS[toast.severity]);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <ToastContext.Provider value={{ showToast, success, error }}>
      {children}
      <Snackbar
        key={toast?.key}
        open={Boolean(toast)}
        autoHideDuration={null}
        onClose={handleClose}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
        sx={{ mt: 1 }}
      >
        <Alert
          onClose={handleClose}
          severity={toast?.severity ?? "success"}
          variant="filled"
          sx={{
            fontSize: 13,
            fontWeight: 500,
            boxShadow: "0 4px 20px rgba(0,0,0,0.15)",
            // Brand accent for status/success toasts — the project has no
            // dedicated "brand yellow" token, so this reuses the existing
            // amber --color-warning var (light/dark aware) instead of MUI's
            // default green. Errors keep MUI's red for clear severity.
            ...((toast?.severity ?? "success") === "success" && {
              backgroundColor: "var(--color-warning)",
              color: "#1a2332",
              "& .MuiAlert-icon": { color: "#1a2332" },
              "& .MuiAlert-action .MuiIconButton-root": { color: "#1a2332" },
            }),
          }}
        >
          {toast?.message}
        </Alert>
      </Snackbar>
    </ToastContext.Provider>
  );
};
