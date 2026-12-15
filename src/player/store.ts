import { create } from "zustand";
import type { Song } from "../lib/types.ts";

export type RepeatMode = "off" | "all" | "one";

/** Where the current queue came from, e.g. an album: shown as "Playing from …". */
export type QueueSource = { label: string; href: string } | null;

type PlayerState = {
  /** The list being played through (album, artist, library…), possibly shuffled. */
  queue: Song[];
  /** Original order of `queue`, used to restore when shuffle is turned off. */
  originalQueue: Song[];
  index: number;
  /** Songs the user added with "Add to queue". These play before the rest of `queue`. */
  upNext: Song[];
  /** The song actually loaded (from `queue[index]` or taken from `upNext`). */
  current: Song | null;
  source: QueueSource;

  isPlaying: boolean;
  isLoading: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  /** When the queue runs out, keep going with similar songs from the library. */
  autoplay: boolean;
  error: string | null;
  /** Full-screen "Now playing" view is open. */
  expanded: boolean;
};

export const usePlayer = create<PlayerState>(() => ({
  queue: [],
  originalQueue: [],
  index: -1,
  upNext: [],
  current: null,
  source: null,
  isPlaying: false,
  isLoading: false,
  currentTime: 0,
  duration: 0,
  volume: 0.8,
  muted: false,
  shuffle: false,
  repeat: "off",
  autoplay: true,
  error: null,
  expanded: false,
}));

export const get = usePlayer.getState;
export const set = usePlayer.setState;

export function shuffled<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
