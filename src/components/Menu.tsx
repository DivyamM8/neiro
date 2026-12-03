import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Props = {
  /** The button that opened the menu; the menu is positioned next to it. */
  anchor: HTMLElement;
  onClose: () => void;
  children: React.ReactNode;
  width?: number;
};

/**
 * Dropdown rendered at <body> level so it's never clipped by scroll areas,
 * and flipped upwards / leftwards when it would run off-screen.
 */
export function Menu({ anchor, onClose, children, width = 220 }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.getBoundingClientRect();
      const h = ref.current?.offsetHeight ?? 0;
      const margin = 8;
      let top = a.bottom + 4;
      if (top + h > window.innerHeight - margin) top = Math.max(margin, a.top - h - 4);
      let left = a.right - width;
      if (left < margin) left = Math.min(a.left, window.innerWidth - width - margin);
      setPos({ top, left });
    };
    place();
    const ro = new ResizeObserver(place);
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, [anchor, width]);

  useEffect(() => {
    const onDown = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor.contains(t)) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    // Scrolling the page moves the anchor away from the menu: just close.
    const onScroll = (e: Event) => !ref.current?.contains(e.target as Node) && onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onClose);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div
      ref={ref}
      role="menu"
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, width }}
      className="fixed z-[55] max-h-[70vh] overflow-y-auto rounded-md bg-elevated p-1 text-sm shadow-2xl shadow-plum/20 ring-1 ring-line"
    >
      {children}
    </div>,
    document.body,
  );
}
