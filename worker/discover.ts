import { Hono } from "hono";
import { songSelect } from "./db";
import type { AppEnv } from "./types";

/** Search and listening history. */
export const discover = new Hono<AppEnv>();

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);

discover.get("/search", async (c) => {
  const q = (c.req.query("q") ?? "").trim().slice(0, 100);
  if (!q) return c.json({ songs: [], artists: [], albums: [], playlists: [] });

  // Every word must appear somewhere (title, artist or album); exact/prefix title matches rank first.
  const terms = q.split(/\s+/).slice(0, 6).map((t) => `%${escapeLike(t)}%`);
  const haystack = "(s.title || ' ' || COALESCE(ar.name, '') || ' ' || COALESCE(al.title, ''))";
  const songWhere = terms.map(() => `${haystack} LIKE ? ESCAPE '\\'`).join(" AND ");
  const like = `%${escapeLike(q)}%`;
  const prefix = `${escapeLike(q)}%`;
  const db = c.env.DB;

  const [songs, artists, albums, playlists] = await Promise.all([
    db
      .prepare(
        `${songSelect()} WHERE ${songWhere}
         ORDER BY (s.title = ? COLLATE NOCASE) DESC, (s.title LIKE ? ESCAPE '\\') DESC, s.title COLLATE NOCASE LIMIT 30`,
      )
      .bind(...terms, q, prefix)
      .all(),
    db
      .prepare(
        `SELECT ar.id, ar.name,
                COALESCE(ar.image_key,
                  (SELECT al.cover_key FROM albums al WHERE al.artist_id = ar.id AND al.cover_key IS NOT NULL LIMIT 1),
                  (SELECT s.cover_key FROM visible_songs s WHERE s.artist_id = ar.id AND s.cover_key IS NOT NULL LIMIT 1)) AS cover,
                (SELECT COUNT(*) FROM visible_songs WHERE artist_id = ar.id) AS song_count
           FROM artists ar WHERE ar.name LIKE ? ESCAPE '\\' AND EXISTS (SELECT 1 FROM visible_songs WHERE artist_id = ar.id)
          ORDER BY (ar.name LIKE ? ESCAPE '\\') DESC, ar.name COLLATE NOCASE LIMIT 12`,
      )
      .bind(like, prefix)
      .all(),
    db
      .prepare(
        `SELECT al.id, al.title, al.year, ar.name AS artist,
                COALESCE(al.cover_key, (SELECT cover_key FROM visible_songs WHERE album_id = al.id AND cover_key IS NOT NULL LIMIT 1)) AS cover
           FROM albums al LEFT JOIN artists ar ON ar.id = al.artist_id
          WHERE (al.title LIKE ? ESCAPE '\\' OR ar.name LIKE ? ESCAPE '\\') AND EXISTS (SELECT 1 FROM visible_songs WHERE album_id = al.id)
          ORDER BY (al.title LIKE ? ESCAPE '\\') DESC, al.title COLLATE NOCASE LIMIT 12`,
      )
      .bind(like, like, prefix)
      .all(),
    db
      .prepare(
        `SELECT p.id, p.name,
                (SELECT COUNT(*) FROM playlist_songs ps JOIN visible_songs s ON s.id = ps.song_id WHERE ps.playlist_id = p.id) AS song_count,
                (SELECT json_group_array(cover) FROM (
                   SELECT DISTINCT COALESCE(s.cover_key, al.cover_key) AS cover FROM playlist_songs ps
                     JOIN visible_songs s ON s.id = ps.song_id LEFT JOIN albums al ON al.id = s.album_id
                    WHERE ps.playlist_id = p.id AND COALESCE(s.cover_key, al.cover_key) IS NOT NULL
                    ORDER BY ps.position LIMIT 4)) AS covers
           FROM playlists p WHERE p.user_id = ? AND p.name LIKE ? ESCAPE '\\'
          ORDER BY p.name COLLATE NOCASE LIMIT 12`,
      )
      .bind(c.get("user").id, like)
      .all<{ covers: string }>(),
  ]);

  return c.json({
    songs: songs.results,
    artists: artists.results,
    albums: albums.results,
    playlists: playlists.results.map((p) => ({ ...p, covers: JSON.parse(p.covers ?? "[]") })),
  });
});

/** Distinct songs the user played most recently (for Home). */
discover.get("/history/recent", async (c) => {
  const { results } = await c.env.DB.prepare(
    `${songSelect("h.last_played")}
       JOIN (SELECT song_id, MAX(played_at) AS last_played, MAX(id) AS last_id
               FROM play_history WHERE user_id = ? GROUP BY song_id) h
         ON h.song_id = s.id
      ORDER BY h.last_id DESC LIMIT 12`,
  )
    .bind(c.get("user").id)
    .all();
  return c.json(results);
});

/** Full listening history, newest first, paged by `before` (a history row id). */
discover.get("/history", async (c) => {
  const before = Number(c.req.query("before")) || Number.MAX_SAFE_INTEGER;
  const { results } = await c.env.DB.prepare(
    `${songSelect("h.id AS history_id, h.played_at")}
       JOIN play_history h ON h.song_id = s.id
      WHERE h.user_id = ? AND h.id < ?
      ORDER BY h.id DESC LIMIT 100`,
  )
    .bind(c.get("user").id, before)
    .all();
  return c.json(results);
});

discover.delete("/history", async (c) => {
  await c.env.DB.prepare("DELETE FROM play_history WHERE user_id = ?").bind(c.get("user").id).run();
  return c.json({ ok: true });
});
