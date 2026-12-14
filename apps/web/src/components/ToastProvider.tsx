import React, { createContext, useCallback, useContext, useState } from "react";

export type ToastType = "success" | "info" | "error";

interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
});

export const useToast = (): ToastContextValue => useContext(ToastContext);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((message: string, type: ToastType = "info") => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const colors: Record<ToastType, { bg: string; border: string; icon: string }> = {
    success: { bg: "#065f46", border: "#10b981", icon: "✓" },
    info: { bg: "#1e3a8a", border: "#3b82f6", icon: "ℹ" },
    error: { bg: "#7f1d1d", border: "#ef4444", icon: "✕" },
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        style={{
          position: "fixed",
          bottom: "1.25rem",
          right: "1.25rem",
          zIndex: 9999,
          display: "flex",
          flexDirection: "column",
          gap: "0.5rem",
          pointerEvents: "none",
        }}
      >
        {toasts.map((t) => {
          const c = colors[t.type];
          return (
            <div
              key={t.id}
              style={{
                pointerEvents: "auto",
                backgroundColor: c.bg,
                color: "#ffffff",
                borderLeft: `4px solid ${c.border}`,
                padding: "0.65rem 1rem",
                borderRadius: "8px",
                boxShadow: "0 10px 25px rgba(0, 0, 0, 0.25)",
                fontSize: "0.86rem",
                fontWeight: 500,
                display: "flex",
                alignItems: "center",
                gap: "0.6rem",
                minWidth: "240px",
                maxWidth: "380px",
              }}
            >
              <span style={{ fontWeight: 800 }}>{c.icon}</span>
              <span style={{ flex: 1 }}>{t.message}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                style={{
                  background: "none",
                  border: "none",
                  color: "rgba(255,255,255,0.75)",
                  cursor: "pointer",
                  fontSize: "0.9rem",
                  padding: 0,
                }}
              >
                ×
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};
