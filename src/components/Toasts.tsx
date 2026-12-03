import { createPortal } from "react-dom";
import { useToasts } from "../lib/toast.ts";

export function Toasts() {
  const toasts = useToasts((s) => s.toasts);
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-36 z-[60] flex flex-col items-center gap-2 md:bottom-28" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="page-enter rounded-lg bg-ink px-4 py-2.5 text-sm font-medium text-page shadow-xl shadow-plum/10">
          {t.message}
        </div>
      ))}
    </div>,
    document.body,
  );
}
