import { useCallback, useState } from "react";

export const menuItem = "flex w-full items-center gap-3 rounded px-3 py-2 text-left hover:bg-hover disabled:opacity-50";

/** `toggle` from the trigger's onClick; `anchor` is the open menu's trigger element, or null. */
export function useMenu() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);
  return {
    anchor,
    toggle: (e: React.MouseEvent<HTMLElement>) => {
      e.stopPropagation();
      const el = e.currentTarget;
      setAnchor((a) => (a ? null : el));
    },
    close,
  };
}
