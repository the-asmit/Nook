import { createContext, type ReactNode, use, useCallback, useMemo, useRef, useState } from "react";

interface Toast {
  id: number;
  message: string;
  tone: "success" | "danger";
}

const ToastContext = createContext<((message: string, tone?: Toast["tone"]) => void) | null>(null);

/** Short confirmations of completed actions, announced politely to screen readers. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);
  const notify = useCallback((message: string, tone: Toast["tone"] = "success") => {
    const id = next.current++;
    setToasts((list) => [...list, { id, message, tone }]);
    setTimeout(() => {
      setToasts((list) => list.filter((t) => t.id !== id));
    }, 4000);
  }, []);
  const value = useMemo(() => notify, [notify]);
  return (
    <ToastContext value={value}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-80 flex-col gap-2"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-lg border bg-surface px-4 py-3 text-sm shadow-lg ${
              t.tone === "danger" ? "border-danger/40 text-danger" : "border-line text-fg"
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext>
  );
}

/** notify(message) shows a toast. */
export function useToast() {
  const notify = use(ToastContext);
  if (!notify) throw new Error("useToast needs a ToastProvider");
  return notify;
}
