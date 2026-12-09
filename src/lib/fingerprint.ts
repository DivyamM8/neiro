// Duplicate detection for uploads.

/** SHA-256 of the whole file: identical files give identical fingerprints. */
export async function fingerprint(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Only whole junk phrases, so real titles like "Song 2" or "Video Games" keep their words.
const JUNK = /\b(official\s+(music\s+)?(video|audio|lyric(al)?\s+video)|lyric(al)?\s+video|full\s+(song|video)|music\s+video|visuali[sz]er|explicit|hd|4k)\b/g;

/** "Baaki | Saksham Sehgal | Official Video (2024)" → "baaki" */
export function normalTitle(title: string) {
  return title
    .split(/\s[|｜]\s/)[0] // YouTube-style "Song | Artist | Channel"
    .normalize("NFKD")
    .replace(/\p{M}/gu, "") // accents
    .toLowerCase()
    .replace(/[([{].*?[)\]}]/g, " ") // (Official Video), [HD], {…}
    .replace(JUNK, " ")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

const artistWords = (artist: string | null | undefined) =>
  new Set(
    (artist ?? "")
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 3 && w !== "unknown" && w !== "artist"),
  );

type Candidate = { title: string; artist: string | null; duration: number | null };

/**
 * Finds a library song that looks like the same track: same cleaned-up title, a shared
 * artist word (unless one side has no artist) and a length within 5 seconds (if both known).
 */
export function findSimilar<T extends Candidate>(track: Candidate, library: T[]): T | null {
  const title = normalTitle(track.title);
  if (title.length < 2) return null;
  const words = artistWords(track.artist);
  for (const song of library) {
    if (normalTitle(song.title) !== title) continue;
    const other = artistWords(song.artist);
    const artistOk = !words.size || !other.size || [...words].some((w) => other.has(w));
    const lengthOk = !track.duration || !song.duration || Math.abs(track.duration - song.duration) <= 5;
    if (artistOk && lengthOk) return song;
  }
  return null;
}
