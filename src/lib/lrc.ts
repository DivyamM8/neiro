export type LyricLine = { time: number | null; text: string };
export type Lyrics = { synced: boolean; lines: LyricLine[] };

const TIME = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;
const META = /^\[(ar|ti|al|au|by|length|re|ve|offset|#):?[^\]]*\]\s*$/i;

/**
 * Parses LRC ("[01:23.45]line") or plain-text lyrics.
 * Supports several timestamps per line and the [offset:±ms] tag.
 */
export function parseLyrics(raw: string | null | undefined): Lyrics | null {
  if (!raw?.trim()) return null;
  const offsetMatch = raw.match(/^\[offset:\s*([+-]?\d+)\s*\]/im);
  const offset = offsetMatch ? Number(offsetMatch[1]) / 1000 : 0;

  const timed: LyricLine[] = [];
  const plain: LyricLine[] = [];
  for (const rawLine of raw.replace(/\r/g, "").split("\n")) {
    if (META.test(rawLine.trim())) continue;
    const times = [...rawLine.matchAll(TIME)];
    const text = rawLine.replace(TIME, "").trim();
    if (times.length) {
      for (const t of times) {
        const seconds = Number(t[1]) * 60 + Number(t[2].replace(":", "."));
        timed.push({ time: Math.max(0, seconds - offset), text });
      }
    } else {
      plain.push({ time: null, text: rawLine.trim() });
    }
  }

  if (timed.length >= 2) return { synced: true, lines: timed.sort((a, b) => a.time! - b.time!) };
  // Trim leading/trailing blank lines of plain lyrics.
  while (plain.length && !plain[0].text) plain.shift();
  while (plain.length && !plain.at(-1)!.text) plain.pop();
  return plain.length ? { synced: false, lines: plain } : null;
}

/** Index of the line being sung at `t` seconds (-1 before the first line). */
export function activeLine(lines: LyricLine[], t: number) {
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if ((lines[mid].time ?? 0) <= t + 0.15) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}
