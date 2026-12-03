import { api } from "./api.ts";

export type OnlineLyrics =
  | { found: true; synced: boolean; lyrics?: string; match: { title: string; artist: string; duration: number } }
  | { found: false; reason: "not-found" | "instrumental" | "error" };

/** Look up lyrics for a song on LRCLIB (through our server) without saving. */
export const lookupLyrics = (songId: number) => api<OnlineLyrics>(`/admin/songs/${songId}/lyrics/online`);

/** Look up and save lyrics for a song that has none yet. */
export const fetchAndSaveLyrics = (songId: number) => api<OnlineLyrics>(`/admin/songs/${songId}/lyrics/fetch`, { method: "POST", json: {} });
