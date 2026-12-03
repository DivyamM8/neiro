import { useMemo, useRef, useState } from "react";
import { formatDuration } from "../lib/format.ts";
import { useSong } from "../lib/queries.ts";
import { placeholderWaveform, resample } from "../lib/waveform.ts";
import { seek } from "./engine.ts";
import { usePlayer } from "./store.ts";

/** Played bars run from the accent's deep shade to its soft shade (follows the chosen accent colour). */
const grade = (t: number) => `color-mix(in oklab, var(--a-strong), var(--a-soft) ${Math.round(t * 100)}%)`;

type Props = {
  bars?: number;
  className?: string;
  /** Show elapsed / total times either side. */
  times?: boolean;
};

/**
 * The song's own waveform as a seek bar: click or drag anywhere to jump.
 * Uses the stored waveform (computed at upload); falls back to a stable placeholder shape.
 */
export function WaveformScrubber({ bars = 80, className = "", times = true }: Props) {
  const song = usePlayer((s) => s.current);
  const currentTime = usePlayer((s) => s.currentTime);
  const duration = usePlayer((s) => s.duration);
  const { data } = useSong(song?.id ?? null);
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  const values = useMemo(
    () => resample(data?.waveform ?? placeholderWaveform(song?.id ?? 1), bars),
    [data?.waveform, song?.id, bars],
  );

  const progress = drag ?? (duration ? currentTime / duration : 0);
  const played = Math.round(progress * bars);
  const fromEvent = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  };

  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      {times && <span className="w-9 shrink-0 text-right text-[11px] tabular-nums text-muted">{formatDuration(drag !== null ? drag * duration : currentTime)}</span>}
      <div
        ref={ref}
        role="slider"
        tabIndex={song ? 0 : -1}
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        aria-valuetext={`${formatDuration(currentTime)} of ${formatDuration(duration)}`}
        className={`relative flex h-full min-w-0 flex-1 touch-none items-center gap-[2px] outline-none focus-visible:ring-2 focus-visible:ring-accent/60 rounded ${song ? "cursor-pointer" : "opacity-40"}`}
        onPointerDown={(e) => {
          if (!song) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setDrag(fromEvent(e));
        }}
        onPointerMove={(e) => {
          const v = fromEvent(e);
          if (drag !== null) setDrag(v);
          else if (e.pointerType === "mouse") setHover(v);
        }}
        onPointerUp={(e) => {
          if (drag === null) return;
          seek(fromEvent(e) * duration);
          setDrag(null);
        }}
        onPointerCancel={() => setDrag(null)}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 15 : 5;
          if (e.key === "ArrowRight") seek(currentTime + step);
          else if (e.key === "ArrowLeft") seek(currentTime - step);
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        {values.map((v, i) => (
          <span
            key={i}
            className="min-w-[2px] flex-1 rounded-full transition-[background-color] duration-150"
            style={{
              height: `${v}%`,
              background: i < played ? grade(i / Math.max(played - 1, 1)) : "var(--c-wave-off)",
            }}
          />
        ))}
        {hover !== null && drag === null && (
          <span className="pointer-events-none absolute inset-y-0 w-px bg-ink/50" style={{ left: `${hover * 100}%` }}>
            <span className="absolute -top-6 left-1/2 -translate-x-1/2 rounded bg-ink px-1.5 py-0.5 text-[10px] font-semibold text-page tabular-nums">
              {formatDuration(hover * duration)}
            </span>
          </span>
        )}
      </div>
      {times && <span className="w-9 shrink-0 text-[11px] tabular-nums text-muted">{formatDuration(duration)}</span>}
    </div>
  );
}
