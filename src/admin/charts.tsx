import { useId, useState } from "react";

/** Series colour: the accent's chart shade, validated (≥3:1) for marks on dark surfaces. */
const SERIES = "var(--a-chart)";

export type Point = { label: string; value: number; tip: string };

const niceMax = (max: number) => {
  if (max <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(max));
  const n = max / pow;
  return (n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
};


/** Single-series area/line chart with a crosshair tooltip. */
export function LineChart({ points, height = 180, format = (v: number) => v.toLocaleString(), label }: { points: Point[]; height?: number; format?: (v: number) => string; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const gid = useId().replace(/:/g, "");
  const W = 600;
  const H = height;
  const pad = { l: 36, r: 8, t: 10, b: 22 };
  const max = niceMax(Math.max(1, ...points.map((p) => p.value)));
  const x = (i: number) => pad.l + (i * (W - pad.l - pad.r)) / Math.max(1, points.length - 1);
  const y = (v: number) => pad.t + (1 - v / max) * (H - pad.t - pad.b);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(points.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const ticks = [0, max / 2, max];
  const every = Math.ceil(points.length / 6);

  return (
    <figure className="relative">
      <figcaption className="sr-only">{label}</figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label={label}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          const i = Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (points.length - 1));
          setHover(Math.max(0, Math.min(points.length - 1, i)));
        }}
      >
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={SERIES} stopOpacity="0.22" />
            <stop offset="100%" stopColor={SERIES} stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--c-line)" strokeWidth="1" />
            <text x={pad.l - 6} y={y(t) + 3} textAnchor="end" fontSize="10" fill="var(--c-muted)" className="console-mono">{format(t)}</text>
          </g>
        ))}
        {points.map((p, i) => (i % every === 0 || i === points.length - 1 ? (
          <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize="10" fill="var(--c-muted)">{p.label}</text>
        ) : null))}
        <path d={area} fill={`url(#${gid})`} />
        <path d={line} fill="none" stroke={SERIES} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={y(0)} stroke="var(--c-muted)" strokeDasharray="0" strokeOpacity="0.5" />
            <circle cx={x(hover)} cy={y(points[hover].value)} r="4.5" fill={SERIES} stroke="var(--c-surface)" strokeWidth="2" />
          </g>
        )}
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute top-1 rounded-md border border-line bg-elevated px-2 py-1 text-xs whitespace-nowrap shadow-lg"
          style={{ left: `${(x(hover) / W) * 100}%`, transform: `translateX(${hover > points.length / 2 ? "-105%" : "5%"})` }}
        >
          {points[hover].tip}
        </div>
      )}
    </figure>
  );
}

/** Single-series column chart (days or hours) with per-bar tooltip. */
export function BarChart({ points, height = 150, label }: { points: Point[]; height?: number; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(1, ...points.map((p) => p.value)));
  const every = Math.ceil(points.length / 8);
  return (
    <figure className="relative" aria-label={label}>
      <figcaption className="sr-only">{label}</figcaption>
      <div className="flex items-end gap-[2px]" style={{ height }} onMouseLeave={() => setHover(null)}>
        {points.map((p, i) => (
          <div key={i} className="relative flex h-full min-w-0 flex-1 items-end justify-center" onMouseEnter={() => setHover(i)}>
            <div
              className="w-full max-w-5 rounded-t-[3px] transition-opacity"
              style={{ height: p.value ? `max(2px, ${(p.value / max) * 100}%)` : 0, background: SERIES, opacity: hover === null || hover === i ? 1 : 0.45 }}
            />
            {hover === i && (
              <div className={`pointer-events-none absolute bottom-full z-10 mb-1 rounded-md border border-line bg-elevated px-2 py-1 text-xs whitespace-nowrap shadow-lg ${i > points.length / 2 ? "right-0" : "left-0"}`}>
                {p.tip}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-[2px] text-[10px] text-muted">
        {points.map((p, i) => (
          <span key={i} className="min-w-0 flex-1 text-center whitespace-nowrap">{i % every === 0 ? p.label : ""}</span>
        ))}
      </div>
    </figure>
  );
}

/** Tiny trend line for KPI tiles. */
export function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const max = Math.max(1, ...values);
  const W = 100;
  const H = 28;
  const d = values.map((v, i) => `${i ? "L" : "M"}${((i / (values.length - 1)) * W).toFixed(1)},${(H - 2 - (v / max) * (H - 4)).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-7 w-full" preserveAspectRatio="none" aria-hidden="true">
      <path d={d} fill="none" stroke={SERIES} strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}
