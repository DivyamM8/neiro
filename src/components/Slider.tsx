import { useRef, useState } from "react";

type Props = {
  /** 0–1 */
  value: number;
  /** Called continuously while dragging (for live preview). */
  onChange?: (value: number) => void;
  /** Called once when the drag ends / on click. */
  onCommit: (value: number) => void;
  label: string;
  className?: string;
  /** Format the value for screen readers, e.g. "1:23 of 3:45". */
  valueText?: string;
  /** Always show the thumb (touch screens have no hover). */
  showThumb?: boolean;
};

/** Pointer-driven slider used for seeking and volume. Works with mouse, touch and keyboard. */
export function Slider({ value, onChange, onCommit, label, className = "", valueText, showThumb }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const shown = Math.max(0, Math.min(1, drag ?? value));

  const fromEvent = (e: React.PointerEvent) => {
    const rect = ref.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  };

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(shown * 100)}
      aria-valuetext={valueText}
      className={`group relative flex h-4 cursor-pointer touch-none items-center outline-none ${className}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        const v = fromEvent(e);
        setDrag(v);
        onChange?.(v);
      }}
      onPointerMove={(e) => {
        if (drag === null) return;
        const v = fromEvent(e);
        setDrag(v);
        onChange?.(v);
      }}
      onPointerUp={(e) => {
        if (drag === null) return;
        const v = fromEvent(e);
        setDrag(null);
        onCommit(v);
      }}
      onPointerCancel={() => setDrag(null)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 0.1 : 0.05;
        if (e.key === "ArrowRight" || e.key === "ArrowUp") onCommit(Math.min(1, value + step));
        else if (e.key === "ArrowLeft" || e.key === "ArrowDown") onCommit(Math.max(0, value - step));
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div className="relative h-1 w-full overflow-hidden rounded-full bg-ink/20">
        <div
          className={`absolute inset-y-0 left-0 rounded-full ${drag !== null ? "bg-accent" : "bg-ink group-hover:bg-accent group-focus-visible:bg-accent"}`}
          style={{ width: `${shown * 100}%` }}
        />
      </div>
      <div
        className={`pointer-events-none absolute size-3 -translate-x-1/2 rounded-full bg-ink shadow-md shadow-plum/15 ${
          showThumb || drag !== null ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
        }`}
        style={{ left: `${shown * 100}%` }}
      />
    </div>
  );
}
