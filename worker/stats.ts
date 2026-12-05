import { Hono } from "hono";
import type { AppEnv } from "./types";

/** Personal listening statistics (and library/storage figures for the admin). */
export const stats = new Hono<AppEnv>();

const RANGES: Record<string, number | null> = { "7d": 7, "30d": 30, "365d": 365, all: null };
const FREE_STORAGE_BYTES = 10 * 1024 ** 3; // Cloudflare R2 free tier

stats.get("/stats", async (c) => {
  const user = c.get("user");
  const range = c.req.query("range") ?? "30d";
  const days = range in RANGES ? RANGES[range] : 30;
  // Browser's UTC offset in minutes (e.g. +330 for India) so days/hours are local.
  const tz = Math.max(-840, Math.min(840, Number(c.req.query("tz")) || 0)) * 60;
  const since = days ? Math.floor(Date.now() / 1000) - days * 86400 : 0;
  const db = c.env.DB;
  const base = "FROM play_history h JOIN visible_songs s ON s.id = h.song_id WHERE h.user_id = ?1 AND h.played_at >= ?2";

  const [totals, topSongs, topArtists, topGenres, perDay, perHour] = await Promise.all([
    // Listening time = actual seconds listened (older plays without it count as the song length).
    db.prepare(`SELECT COUNT(*) AS plays, COALESCE(SUM(COALESCE(h.seconds, s.duration)), 0) AS seconds,
                       COUNT(DISTINCT h.song_id) AS songs, COUNT(DISTINCT s.artist_id) AS artists ${base}`)
      .bind(user.id, since).first(),
    db.prepare(`SELECT s.id, s.title, ar.name AS artist, s.artist_id, s.album_id,
                       COALESCE(s.cover_key, al.cover_key) AS cover, s.duration, COUNT(*) AS plays
                  FROM play_history h JOIN visible_songs s ON s.id = h.song_id
                  LEFT JOIN artists ar ON ar.id = s.artist_id LEFT JOIN albums al ON al.id = s.album_id
                 WHERE h.user_id = ?1 AND h.played_at >= ?2
                 GROUP BY s.id ORDER BY plays DESC, MAX(h.id) DESC LIMIT 10`)
      .bind(user.id, since).all(),
    db.prepare(`SELECT ar.id, ar.name, COUNT(*) AS plays,
                       COALESCE(ar.image_key, MAX(COALESCE(s.cover_key, al.cover_key))) AS cover
                  FROM play_history h JOIN visible_songs s ON s.id = h.song_id
                  JOIN artists ar ON ar.id = s.artist_id LEFT JOIN albums al ON al.id = s.album_id
                 WHERE h.user_id = ?1 AND h.played_at >= ?2
                 GROUP BY ar.id ORDER BY plays DESC LIMIT 8`)
      .bind(user.id, since).all(),
    db.prepare(`SELECT s.genre AS name, COUNT(*) AS plays ${base} AND s.genre IS NOT NULL AND s.genre <> ''
                 GROUP BY s.genre COLLATE NOCASE ORDER BY plays DESC LIMIT 6`)
      .bind(user.id, since).all(),
    db.prepare(`SELECT date(h.played_at + ?3, 'unixepoch') AS day, COUNT(*) AS plays,
                       COALESCE(SUM(COALESCE(h.seconds, s.duration)), 0) AS seconds ${base} GROUP BY day ORDER BY day`)
      .bind(user.id, since, tz).all(),
    db.prepare(`SELECT CAST(strftime('%H', h.played_at + ?3, 'unixepoch') AS INTEGER) AS hour, COUNT(*) AS plays
                  ${base} GROUP BY hour`)
      .bind(user.id, since, tz).all(),
  ]);

  const library =
    user.role === "admin"
      ? await db.prepare(
          `SELECT (SELECT COUNT(*) FROM visible_songs) AS songs, (SELECT COUNT(*) FROM albums) AS albums,
                  (SELECT COUNT(*) FROM artists) AS artists, (SELECT COALESCE(SUM(file_size), 0) FROM visible_songs) AS bytes,
                  (SELECT COALESCE(SUM(duration), 0) FROM visible_songs) AS seconds, ${FREE_STORAGE_BYTES} AS free_bytes`,
        ).first()
      : null;

  return c.json({
    range: range in RANGES ? range : "30d",
    totals,
    topSongs: topSongs.results,
    topArtists: topArtists.results,
    topGenres: topGenres.results,
    perDay: perDay.results,
    perHour: perHour.results,
    library,
  });
});
