import { useState } from "react";

export type Column = { key: string; label: string; value: number; tooltip: string };

/** Clean tick step (1, 2, 5 × 10ⁿ) giving about `target` intervals. */
function niceStep(max: number, target = 4) {
  const raw = Math.max(max, 1) / target;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}

const CHART_GREEN = "var(--a-chart)"; // the accent's chart shade: validated (≥3:1) for marks on both theme surfaces

/**
 * Single-series column chart: hairline grid, ≤24px columns with 4px rounded tops,
 * hover tooltip per column, and a table view for screen readers / exact values.
 */
export function ColumnChart({ title, columns, everyNthLabel = 1, height = 180 }: { title: string; columns: Column[]; everyNthLabel?: number; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...columns.map((c) => c.value), 0);
  const step = niceStep(max);
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);

  return (
    <figure>
      <figcaption className="sr-only">{title}</figcaption>
      <div className="flex gap-2">
        {/* Y axis */}
        <div className="relative w-8 shrink-0 text-right text-[11px] tabular-nums text-muted" style={{ height }}>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ bottom: `${(t / top) * 100}%`, transform: "translateY(50%)" }}>
              {t.toLocaleString()}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          {/* Gridlines */}
          <div className="pointer-events-none absolute inset-x-0 top-0" style={{ height }}>
            {ticks.map((t) => (
              <div key={t} className="absolute inset-x-0 h-px bg-ink/10" style={{ bottom: `${(t / top) * 100}%` }} />
            ))}
          </div>
          {/* Columns: each slot is a hover target taller than its mark */}
          <div className="relative flex items-end gap-[2px]" style={{ height }} onMouseLeave={() => setHover(null)}>
            {columns.map((c, i) => (
              <div
                key={c.key}
                className="relative flex h-full min-w-0 flex-1 cursor-default items-end justify-center"
                onMouseEnter={() => setHover(i)}
                onTouchStart={() => setHover(i)}
              >
                <div
                  className="w-full max-w-6 rounded-t-[4px] transition-opacity"
                  style={{
                    height: c.value ? `max(2px, ${(c.value / top) * 100}%)` : 0,
                    background: CHART_GREEN,
                    opacity: hover === null || hover === i ? 1 : 0.45,
                  }}
                />
                {hover === i && (
                  <div
                    className="pointer-events-none absolute z-10 rounded-md bg-ink px-2.5 py-1.5 text-xs whitespace-nowrap text-page shadow-lg"
                    style={{
                      bottom: `calc(${(c.value / top) * 100}% + 8px)`,
                      ...(i < columns.length / 2 ? { left: 0 } : { right: 0 }),
                    }}
                  >
                    {c.tooltip}
                  </div>
                )}
              </div>
            ))}
          </div>
          {/* X labels */}
          <div className="mt-1.5 flex gap-[2px] text-[10px] text-muted">
            {columns.map((c, i) => (
              <span key={c.key} className="min-w-0 flex-1 overflow-visible text-center whitespace-nowrap">
                {i % everyNthLabel === 0 ? c.label : ""}
              </span>
            ))}
          </div>
        </div>
      </div>
      <details className="mt-3 text-xs text-muted">
        <summary className="cursor-pointer hover:text-ink">View as table</summary>
        <table className="mt-2 w-full max-w-sm text-left">
          <tbody>
            {columns.filter((c) => c.value > 0).map((c) => (
              <tr key={c.key} className="border-b border-line">
                <td className="py-1 pr-4">{c.tooltip.split(" · ")[0]}</td>
                <td className="py-1 text-right tabular-nums text-ink">{c.value.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
