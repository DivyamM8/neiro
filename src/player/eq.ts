// 5-band equalizer using the Web Audio API.
// The audio graph is only created once the EQ is switched on (routing audio through
// Web Audio can't be undone, and on some phones it affects background playback).

import { create } from "zustand";
import { audioElement, onBeforePlay } from "./engine.ts";

export const BANDS = [
  { freq: 60, label: "60 Hz", type: "lowshelf" },
  { freq: 230, label: "230 Hz", type: "peaking" },
  { freq: 910, label: "910 Hz", type: "peaking" },
  { freq: 3600, label: "3.6 kHz", type: "peaking" },
  { freq: 14000, label: "14 kHz", type: "highshelf" },
] as const;

export const MAX_DB = 12;

export const PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0],
  "Bass boost": [6, 4, 0, 0, 0],
  "Treble boost": [0, 0, 0, 3, 6],
  Vocal: [-2, -1, 3, 4, 1],
  Rock: [4, 2, -1, 2, 4],
  Electronic: [5, 3, 0, 2, 4],
  Acoustic: [3, 1, 1, 2, 2],
  Loudness: [5, 1, -1, 1, 4],
  "Late night": [-4, -1, 1, 0, -3],
};

type EqState = { enabled: boolean; preset: string; gains: number[]; open: boolean };

const STORAGE_KEY = "eq:v1";
const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<EqState> | null;
  } catch {
    return null;
  }
})();

export const useEq = create<EqState>(() => ({
  enabled: saved?.enabled ?? false,
  preset: saved?.preset ?? "Flat",
  gains: saved?.gains?.length === 5 ? saved.gains : [...PRESETS.Flat],
  open: false,
}));

let ctx: AudioContext | null = null;
let filters: BiquadFilterNode[] = [];
let preamp: GainNode | null = null;

function ensureGraph() {
  if (ctx) return;
  ctx = new AudioContext();
  const source = ctx.createMediaElementSource(audioElement);
  filters = BANDS.map((b) => {
    const f = ctx!.createBiquadFilter();
    f.type = b.type;
    f.frequency.value = b.freq;
    if (b.type === "peaking") f.Q.value = 1.1;
    return f;
  });
  preamp = ctx.createGain();
  // <audio> → 60 Hz → 230 Hz → 910 Hz → 3.6 kHz → 14 kHz → preamp → speakers
  source.connect(filters[0]);
  for (let i = 0; i < filters.length - 1; i++) filters[i].connect(filters[i + 1]);
  filters.at(-1)!.connect(preamp);
  preamp.connect(ctx.destination);
  apply();
}

function apply() {
  if (!ctx) return;
  const { enabled, gains } = useEq.getState();
  const now = ctx.currentTime;
  filters.forEach((f, i) => f.gain.setTargetAtTime(enabled ? gains[i] : 0, now, 0.03));
  // Lower the overall level when boosting, so loud songs don't distort.
  const boost = enabled ? Math.max(0, ...gains) : 0;
  preamp!.gain.setTargetAtTime(Math.pow(10, -(boost * 0.6) / 20), now, 0.03);
}

function persist() {
  const { enabled, preset, gains } = useEq.getState();
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ enabled, preset, gains }));
}

function update(patch: Partial<EqState>) {
  useEq.setState(patch);
  if (useEq.getState().enabled) {
    ensureGraph();
    void ctx!.resume();
  }
  apply();
  persist();
}

export const setEqEnabled = (enabled: boolean) => update({ enabled });
export const setPreset = (preset: string) => update({ preset, gains: [...PRESETS[preset]], enabled: true });
export const setBand = (i: number, db: number) => {
  const gains = [...useEq.getState().gains];
  gains[i] = Math.max(-MAX_DB, Math.min(MAX_DB, db));
  const match = Object.entries(PRESETS).find(([, g]) => g.every((v, j) => v === gains[j]))?.[0];
  update({ gains, preset: match ?? "Custom", enabled: true });
};
export const openEq = (open: boolean) => useEq.setState({ open });

// Before each play: build the graph if the EQ was left on, and wake a suspended context
// (browsers only allow audio to start after a user gesture).
onBeforePlay(() => {
  if (useEq.getState().enabled) ensureGraph();
  if (ctx?.state === "suspended") void ctx.resume();
});
