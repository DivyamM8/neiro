import { Hono } from "hono";
import { SONG_SELECT } from "./db";
import type { AppEnv } from "./types";

export const library = new Hono<AppEnv>();

const SONG_SORTS: Record<string, string> = {
  recent: "s.created_at DESC, s.id DESC",
  title: "s.title COLLATE NOCASE",
  artist: "ar.name COLLATE NOCASE, al.title COLLATE NOCASE, s.track_no",
  album: "al.title COLLATE NOCASE, s.track_no",
};

library.get("/songs", async (c) => {
  const order = SONG_SORTS[c.req.query("sort") ?? "recent"] ?? SONG_SORTS.recent;
  const { results } = await c.env.DB.prepare(`${SONG_SELECT} ORDER BY ${order}`).all();
  return c.json(results);
});

library.get("/songs/:id{[0-9]+}", async (c) => {
  const song = await c.env.DB.prepare(
    `${SONG_SELECT.replace("s.created_at,", "s.created_at, s.lyrics, s.waveform, al.artist_id AS album_artist_id,")} WHERE s.id = ?`,
  )
    .bind(c.req.param("id"))
    .first();
  if (!song) return c.json({ error: "Song not found" }, 404);
  const albumArtist = song.album_artist_id
    ? await c.env.DB.prepare("SELECT name FROM artists WHERE id = ?").bind(song.album_artist_id).first<string>("name")
    : null;
  return c.json({
    ...song,
    album_artist: albumArtist,
    waveform: song.waveform ? (JSON.parse(song.waveform as string) as number[]) : null,
  });
});

const ALBUM_SELECT = `
  SELECT al.id, al.title, al.year, al.artist_id, ar.name AS artist,
         COALESCE(al.cover_key,
                  (SELECT cover_key FROM songs WHERE album_id = al.id AND cover_key IS NOT NULL LIMIT 1)) AS cover,
         (SELECT COUNT(*) FROM songs WHERE album_id = al.id) AS song_count,
         (SELECT COALESCE(SUM(duration), 0) FROM songs WHERE album_id = al.id) AS total_duration
    FROM albums al
    LEFT JOIN artists ar ON ar.id = al.artist_id`;

library.get("/albums", async (c) => {
  const { results } = await c.env.DB.prepare(
    `${ALBUM_SELECT} ORDER BY al.title COLLATE NOCASE`,
  ).all();
  return c.json(results);
});

library.get("/albums/:id{[0-9]+}", async (c) => {
  const id = c.req.param("id");
  const album = await c.env.DB.prepare(`${ALBUM_SELECT} WHERE al.id = ?`).bind(id).first();
  if (!album) return c.json({ error: "Album not found" }, 404);
  const { results: songs } = await c.env.DB.prepare(
    `${SONG_SELECT} WHERE s.album_id = ? ORDER BY s.track_no IS NULL, s.track_no, s.title COLLATE NOCASE`,
  )
    .bind(id)
    .all();
  return c.json({ ...album, songs });
});

const ARTIST_SELECT = `
  SELECT ar.id, ar.name,
         COALESCE(ar.image_key,
                  (SELECT al.cover_key FROM albums al WHERE al.artist_id = ar.id AND al.cover_key IS NOT NULL LIMIT 1),
                  (SELECT s.cover_key FROM songs s WHERE s.artist_id = ar.id AND s.cover_key IS NOT NULL LIMIT 1)) AS cover,
         (SELECT COUNT(*) FROM songs  WHERE artist_id = ar.id) AS song_count,
         (SELECT COUNT(*) FROM albums WHERE artist_id = ar.id) AS album_count
    FROM artists ar`;

library.get("/artists", async (c) => {
  const { results } = await c.env.DB.prepare(`${ARTIST_SELECT} ORDER BY ar.name COLLATE NOCASE`).all();
  return c.json(results);
});

library.get("/artists/:id{[0-9]+}", async (c) => {
  const id = c.req.param("id");
  const artist = await c.env.DB.prepare(`${ARTIST_SELECT} WHERE ar.id = ?`).bind(id).first();
  if (!artist) return c.json({ error: "Artist not found" }, 404);
  const [albums, songs] = await Promise.all([
    c.env.DB.prepare(`${ALBUM_SELECT} WHERE al.artist_id = ? ORDER BY al.year DESC, al.title COLLATE NOCASE`).bind(id).all(),
    c.env.DB.prepare(`${SONG_SELECT} WHERE s.artist_id = ? ORDER BY s.title COLLATE NOCASE`).bind(id).all(),
  ]);
  return c.json({ ...artist, albums: albums.results, songs: songs.results });
});

library.get("/genres", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT s.genre AS name, COUNT(*) AS song_count,
            MAX(COALESCE(s.cover_key, al.cover_key)) AS cover
       FROM songs s LEFT JOIN albums al ON al.id = s.album_id
      WHERE s.genre IS NOT NULL AND s.genre <> ''
      GROUP BY s.genre COLLATE NOCASE
      ORDER BY s.genre COLLATE NOCASE`,
  ).all();
  return c.json(results);
});

library.get("/genres/:name", async (c) => {
  const name = c.req.param("name");
  const { results } = await c.env.DB.prepare(
    `${SONG_SELECT} WHERE s.genre = ? COLLATE NOCASE ORDER BY ar.name COLLATE NOCASE, s.title COLLATE NOCASE`,
  )
    .bind(name)
    .all();
  return c.json({ name, songs: results });
});

const listenedSeconds = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 6 * 3600) : 0;
};

// Called by the player once a song has been listened to for long enough (30 s or half its length).
// Returns the play's id so the player can keep reporting how long it was actually listened to.
library.post("/history/:id{[0-9]+}", async (c) => {
  const user = c.get("user");
  const body = await c.req.json<{ seconds?: number }>().catch(() => ({ seconds: 0 }));
  const row = await c.env.DB.prepare(
    `INSERT INTO play_history (user_id, song_id, seconds)
     SELECT ?, id, MIN(?, COALESCE(duration, ?)) FROM songs WHERE id = ? RETURNING id`,
  )
    .bind(user.id, listenedSeconds(body.seconds), listenedSeconds(body.seconds), c.req.param("id"))
    .first<{ id: number }>();
  if (!row) return c.json({ error: "Song not found" }, 404);
  return c.json({ id: row.id });
});

// Updates how long a play was listened to (never decreases; capped at the song's length).
// POST so the browser can send it with sendBeacon when the tab closes.
library.post("/history/entry/:hid{[0-9]+}", async (c) => {
  const body = await c.req.json<{ seconds?: number }>().catch(() => ({ seconds: 0 }));
  const secs = listenedSeconds(body.seconds);
  await c.env.DB.prepare(
    `UPDATE play_history
        SET seconds = MIN(MAX(COALESCE(seconds, 0), ?1),
                          COALESCE((SELECT duration FROM songs WHERE id = play_history.song_id), ?1) + 5)
      WHERE id = ?2 AND user_id = ?3`,
  )
    .bind(secs, c.req.param("hid"), c.get("user").id)
    .run();
  return c.json({ ok: true });
});
