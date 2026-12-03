// Finds lyrics on LRCLIB (https://lrclib.net), a free, open lyrics database with time-synced lyrics.
// Runs on the server so the site's strict Content-Security-Policy stays untouched.

const API = "https://lrclib.net/api";
// LRCLIB asks clients to identify themselves; a generic name, no personal details.
const HEADERS = { "User-Agent": "neiro/1.0 (self-hosted music player)" };

type LrcRecord = {
  trackName: string;
  artistName: string;
  albumName: string | null;
  duration: number;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
};

export type LyricsResult =
  | { found: true; synced: boolean; lyrics: string; match: { title: string; artist: string; duration: number } }
  | { found: false; reason: "not-found" | "instrumental" | "error" };

/** "Aas (Music Video) | Divyam Sodhi | Khwaab" → "Aas"; strips (feat. …), (Live), (From "…"), "Lyrical |" etc. */
export function cleanTitle(title: string) {
  let t = title;
  if (/^lyrical\s*\|/i.test(t)) t = t.replace(/^lyrical\s*\|\s*/i, "");
  t = t.split(/\s+\|\s+/)[0];
  t = t.replace(/\((?:[^)]*\b(?:music video|official|lyric(?:al)?s?|video|audio|live|feat\.?|ft\.?|from|full song|remaster(?:ed)?)\b[^)]*)\)/gi, "");
  t = t.replace(/\[(?:[^\]]*)\]/g, "");
  t = t.replace(/\s+-\s+(?:official|lyric|lyrics|audio|video).*$/i, "");
  t = t.replace(/\((?:male|female)\)/gi, "");
  return t.replace(/\s{2,}/g, " ").trim() || title.trim();
}

const firstArtist = (artist: string) => artist.split(/\s*(?:,|&|\bx\b|\bfeat\.?|\bft\.?)\s*/i)[0].trim();
const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

async function lrc<T>(path: string, params: Record<string, string>): Promise<T | null> {
  const res = await fetch(`${API}${path}?${new URLSearchParams(params)}`, { headers: HEADERS });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`LRCLIB ${res.status}`);
  return (await res.json()) as T;
}

/**
 * How well a candidate matches: the title must match; closer duration is better.
 * `hints` is everything we know as text (raw title + artist), e.g. YouTube-style
 * "Moh Moh Ke Dhaage (Male) | … | Papon, Anu Malik" names the singer and the version.
 */
function score(rec: LrcRecord, title: string, hints: string, duration: number | null) {
  const t = norm(title);
  const rt = norm(cleanTitle(rec.trackName));
  if (!(rt === t || rt.startsWith(t) || t.startsWith(rt))) return -1;
  let s = rt === t ? 100 : 70;
  // Any of the record's artists named in our hints (title or artist field)?
  const recArtists = rec.artistName.split(/\s*(?:,|&|\bx\b|\band\b)\s*/i).map(norm).filter((x) => x.length > 2);
  if (recArtists.some((a) => hints.includes(a))) s += 45;
  // Respect male/female versions when the title says which one.
  const recText = norm(`${rec.trackName} ${rec.albumName ?? ""}`);
  const wantsFemale = /\bfemale\b/.test(hints);
  const wantsMale = !wantsFemale && /\bmale\b/.test(hints);
  if (wantsMale && /\bfemale\b/.test(recText)) s -= 80;
  if (wantsFemale && !/\bfemale\b/.test(recText)) s -= 40;
  if (duration) s -= Math.min(60, Math.abs(rec.duration - duration) * 3);
  if (rec.syncedLyrics) s += 10;
  return s;
}

export async function findLyrics(rawTitle: string, rawArtist: string | null, album: string | null, duration: number | null): Promise<LyricsResult> {
  const title = cleanTitle(rawTitle);
  const artist = rawArtist ? firstArtist(rawArtist) : "";
  const hints = norm(`${rawTitle} ${rawArtist ?? ""}`);
  try {
    // 1. Exact lookup (LRCLIB matches duration within ±2 s).
    let best: LrcRecord | null = null;
    if (artist && duration) {
      best = await lrc<LrcRecord>("/get", {
        track_name: title,
        artist_name: artist,
        ...(album ? { album_name: album } : {}),
        duration: String(Math.round(duration)),
      });
    }
    // 2. Search and pick the best candidate.
    if (!best) {
      let list = (await lrc<LrcRecord[]>("/search", { track_name: title, ...(artist ? { artist_name: artist } : {}) })) ?? [];
      // Artist field unhelpful (e.g. a label like "YRF")? Search by title alone.
      if (!list.length) list = (await lrc<LrcRecord[]>("/search", { track_name: title })) ?? [];
      const ranked = list
        .filter((r) => r.plainLyrics || r.syncedLyrics || r.instrumental)
        .map((r) => ({ r, s: score(r, title, hints, duration) }))
        .filter((x) => x.s >= 60)
        .sort((a, b) => b.s - a.s);
      best = ranked[0]?.r ?? null;
    }
    if (!best) return { found: false, reason: "not-found" };
    if (best.instrumental) return { found: false, reason: "instrumental" };

    // Timed lyrics only line up if the recording is the same length; otherwise use plain text.
    const sameLength = !duration || Math.abs(best.duration - duration) <= 3;
    const lyrics = sameLength && best.syncedLyrics ? best.syncedLyrics : (best.plainLyrics ?? best.syncedLyrics?.replace(/^\[[^\]]*\]\s?/gm, "") ?? "");
    if (!lyrics.trim()) return { found: false, reason: "not-found" };
    return {
      found: true,
      synced: sameLength && !!best.syncedLyrics,
      lyrics: lyrics.trim(),
      match: { title: best.trackName, artist: best.artistName, duration: best.duration },
    };
  } catch (err) {
    console.error("lyrics lookup failed", err);
    return { found: false, reason: "error" };
  }
}
