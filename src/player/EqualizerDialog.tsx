import { useEffect } from "react";
import { createPortal } from "react-dom";
import { CloseIcon } from "../components/icons.tsx";
import { BANDS, MAX_DB, PRESETS, openEq, setBand, setEqEnabled, setPreset, useEq } from "./eq.ts";

export function EqualizerDialog() {
  const { open, enabled, preset, gains } = useEq();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && openEq(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] grid place-items-end bg-black/60 backdrop-blur-sm sm:place-items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && openEq(false)}>
      <div className="slide-up w-full max-w-lg rounded-t-2xl bg-elevated p-6 pb-[max(env(safe-area-inset-bottom),1.5rem)] shadow-2xl sm:rounded-2xl" role="dialog" aria-label="Equalizer">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">Equalizer</h2>
          <div className="flex items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-muted">
              {enabled ? "On" : "Off"}
              <button
                role="switch"
                aria-checked={enabled}
                aria-label="Equalizer on/off"
                onClick={() => setEqEnabled(!enabled)}
                className={`relative h-6 w-11 rounded-full transition-colors ${enabled ? "bg-accent" : "bg-hover"}`}
              >
                <span className={`absolute top-0.5 size-5 rounded-full bg-ink shadow transition-all ${enabled ? "left-[22px]" : "left-0.5"}`} />
              </button>
            </label>
            <button onClick={() => openEq(false)} className="rounded-full p-1.5 text-muted hover:bg-hover hover:text-ink" aria-label="Close"><CloseIcon className="size-5" /></button>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {Object.keys(PRESETS).map((name) => (
            <button
              key={name}
              onClick={() => setPreset(name)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                enabled && preset === name ? "bg-accent text-on-accent" : "bg-hover text-ink hover:bg-line"
              }`}
            >
              {name}
            </button>
          ))}
          {preset === "Custom" && <span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${enabled ? "bg-accent text-on-accent" : "bg-hover"}`}>Custom</span>}
        </div>

        <div className={`mt-6 grid grid-cols-5 gap-2 transition-opacity ${enabled ? "" : "opacity-50"}`}>
          {BANDS.map((b, i) => (
            <div key={b.freq} className="flex flex-col items-center gap-2">
              <span className="text-xs tabular-nums text-muted">{gains[i] > 0 ? "+" : ""}{gains[i]} dB</span>
              <input
                type="range"
                min={-MAX_DB}
                max={MAX_DB}
                step={1}
                value={gains[i]}
                onChange={(e) => setBand(i, Number(e.target.value))}
                aria-label={`${b.label} gain`}
                className="eq-slider h-40"
              />
              <span className="text-[11px] font-semibold">{b.label}</span>
            </div>
          ))}
        </div>
        <p className="mt-5 text-xs text-muted">Saved on this device. Bass is on the left, treble on the right.</p>
      </div>
    </div>,
    document.body,
  );
}
