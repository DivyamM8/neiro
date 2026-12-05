import { Hono, type Context } from "hono";
import { audit } from "./audit";
import { songSelect } from "./db";
import type { AppEnv } from "./types";

export const playlists = new Hono<AppEnv>();

const MAX_NAME = 100;
const MAX_DESC = 300;

// Up to 4 distinct covers from the first songs, for the 2×2 collage.
const PLAYLIST_SELECT = `
  SELECT p.id, p.name, p.description, p.created_at, p.updated_at,
         (SELECT COUNT(*) FROM playlist_songs ps JOIN visible_songs s ON s.id = ps.song_id WHERE ps.playlist_id = p.id) AS song_count,
         (SELECT COALESCE(SUM(s.duration), 0) FROM playlist_songs ps JOIN visible_songs s ON s.id = ps.song_id WHERE ps.playlist_id = p.id) AS total_duration,
         (SELECT json_group_array(cover) FROM (
            SELECT DISTINCT COALESCE(s.cover_key, al.cover_key) AS cover
              FROM playlist_songs ps
              JOIN visible_songs s ON s.id = ps.song_id
              LEFT JOIN albums al ON al.id = s.album_id
             WHERE ps.playlist_id = p.id AND COALESCE(s.cover_key, al.cover_key) IS NOT NULL
             ORDER BY ps.position LIMIT 4)) AS covers
    FROM playlists p`;

type PlaylistRow = { covers: string } & Record<string, unknown>;
const parse = (row: PlaylistRow) => ({ ...row, covers: JSON.parse(row.covers ?? "[]") as string[] });

/** Playlists are private to their owner: returns the row only if the user owns it. */
async function owned(c: Context<AppEnv>, id: string) {
  return c.env.DB.prepare("SELECT id FROM playlists WHERE id = ? AND user_id = ?")
    .bind(id, c.get("user").id)
    .first<{ id: number }>();
}

const touch = (db: D1Database, id: number | string) =>
  db.prepare("UPDATE playlists SET updated_at = unixepoch() WHERE id = ?").bind(id);

playlists.get("/playlists", async (c) => {
  const { results } = await c.env.DB.prepare(`${PLAYLIST_SELECT} WHERE p.user_id = ? ORDER BY p.updated_at DESC, p.id DESC`)
    .bind(c.get("user").id)
    .all<PlaylistRow>();
  return c.json(results.map(parse));
});

playlists.post("/playlists", async (c) => {
  const body = await c.req.json<{ name?: string; description?: string; songIds?: number[] }>();
  const user = c.get("user");
  let name = (body.name ?? "").trim().slice(0, MAX_NAME);
  if (!name) {
    const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM playlists WHERE user_id = ?").bind(user.id).first<number>("n");
    name = `My Playlist #${(n ?? 0) + 1}`;
  }
  const row = await c.env.DB.prepare("INSERT INTO playlists (user_id, name, description) VALUES (?, ?, ?) RETURNING id")
    .bind(user.id, name, (body.description ?? "").trim().slice(0, MAX_DESC) || null)
    .first<{ id: number }>();
  if (body.songIds?.length) await appendSongs(c.env.DB, row!.id, body.songIds);
  await audit(c, "playlist.create", { type: "playlist", id: row!.id, detail: name });
  return c.json({ id: row!.id, name }, 201);
});

playlists.get("/playlists/:id{[0-9]+}", async (c) => {
  const id = c.req.param("id");
  const playlist = await c.env.DB.prepare(`${PLAYLIST_SELECT} WHERE p.id = ? AND p.user_id = ?`)
    .bind(id, c.get("user").id)
    .first<PlaylistRow>();
  if (!playlist) return c.json({ error: "Playlist not found" }, 404);
  const { results: songs } = await c.env.DB.prepare(
    `${songSelect("ps.id AS entry_id, ps.added_at")}
      JOIN playlist_songs ps ON ps.song_id = s.id
     WHERE ps.playlist_id = ? ORDER BY ps.position, ps.id`,
  )
    .bind(id)
    .all();
  return c.json({ ...parse(playlist), songs });
});

playlists.patch("/playlists/:id{[0-9]+}", async (c) => {
  const id = c.req.param("id");
  if (!(await owned(c, id))) return c.json({ error: "Playlist not found" }, 404);
  const body = await c.req.json<{ name?: string; description?: string }>();
  const name = (body.name ?? "").trim().slice(0, MAX_NAME);
  if (!name) return c.json({ error: "Name is required" }, 400);
  await c.env.DB.prepare("UPDATE playlists SET name = ?, description = ?, updated_at = unixepoch() WHERE id = ?")
    .bind(name, (body.description ?? "").trim().slice(0, MAX_DESC) || null, id)
    .run();
  return c.json({ ok: true });
});

playlists.delete("/playlists/:id{[0-9]+}", async (c) => {
  const row = await c.env.DB.prepare("DELETE FROM playlists WHERE id = ? AND user_id = ? RETURNING name")
    .bind(c.req.param("id"), c.get("user").id)
    .first<{ name: string }>();
  if (!row) return c.json({ error: "Playlist not found" }, 404);
  await audit(c, "playlist.delete", { type: "playlist", id: c.req.param("id"), detail: row.name });
  return c.json({ ok: true });
});

/** Appends songs not already in the playlist. Returns how many were added. */
async function appendSongs(db: D1Database, playlistId: number | string, songIds: number[]) {
  const ids = [...new Set(songIds.filter((n) => Number.isInteger(n) && n > 0))].slice(0, 500);
  if (!ids.length) return 0;
  const start = await db
    .prepare("SELECT COALESCE(MAX(position), 0) AS p FROM playlist_songs WHERE playlist_id = ?")
    .bind(playlistId)
    .first<number>("p");
  const stmts = ids.map((songId, i) =>
    db
      .prepare(
        `INSERT INTO playlist_songs (playlist_id, song_id, position)
         SELECT ?1, id, ?3 FROM visible_songs
          WHERE id = ?2 AND NOT EXISTS (SELECT 1 FROM playlist_songs WHERE playlist_id = ?1 AND song_id = ?2)`,
      )
      .bind(playlistId, songId, (start ?? 0) + i + 1),
  );
  const results = await db.batch([...stmts, touch(db, playlistId)]);
  return results.slice(0, -1).reduce((n, r) => n + (r.meta.changes ?? 0), 0);
}

playlists.post("/playlists/:id{[0-9]+}/songs", async (c) => {
  const id = c.req.param("id");
  if (!(await owned(c, id))) return c.json({ error: "Playlist not found" }, 404);
  const { songIds = [] } = await c.req.json<{ songIds?: number[] }>();
  const added = await appendSongs(c.env.DB, id, songIds);
  return c.json({ added, skipped: new Set(songIds).size - added });
});

playlists.delete("/playlists/:id{[0-9]+}/songs/:entry{[0-9]+}", async (c) => {
  const id = c.req.param("id");
  if (!(await owned(c, id))) return c.json({ error: "Playlist not found" }, 404);
  const [res] = await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM playlist_songs WHERE id = ? AND playlist_id = ?").bind(c.req.param("entry"), id),
    touch(c.env.DB, id),
  ]);
  if (!res.meta.changes) return c.json({ error: "Song not in playlist" }, 404);
  return c.json({ ok: true });
});

/** Saves a new order. `entryIds` must list every entry of the playlist. */
playlists.put("/playlists/:id{[0-9]+}/order", async (c) => {
  const id = c.req.param("id");
  if (!(await owned(c, id))) return c.json({ error: "Playlist not found" }, 404);
  const { entryIds = [] } = await c.req.json<{ entryIds?: number[] }>();
  // The member only sees entries whose song isn't hidden; hidden ones keep their
  // relative order and go after the rest, so they come back sensibly when unhidden.
  const { results } = await c.env.DB.prepare(
    `SELECT ps.id, s.id IS NOT NULL AS visible FROM playlist_songs ps
       LEFT JOIN visible_songs s ON s.id = ps.song_id
      WHERE ps.playlist_id = ? ORDER BY ps.position, ps.id`,
  )
    .bind(id)
    .all<{ id: number; visible: number }>();
  const existing = new Set(results.filter((r) => r.visible).map((r) => r.id));
  if (entryIds.length !== existing.size || !entryIds.every((e) => existing.has(e)))
    return c.json({ error: "Playlist changed, please reload" }, 409);
  const order = [...entryIds, ...results.filter((r) => !r.visible).map((r) => r.id)];
  await c.env.DB.batch([
    ...order.map((entry, i) => c.env.DB.prepare("UPDATE playlist_songs SET position = ? WHERE id = ?").bind(i + 1, entry)),
    touch(c.env.DB, id),
  ]);
  return c.json({ ok: true });
});

// ---- Likes ("Liked Songs") -------------------------------------------------

playlists.get("/likes", async (c) => {
  const { results } = await c.env.DB.prepare(
    `${songSelect("l.created_at AS liked_at")}
      JOIN likes l ON l.song_id = s.id
     WHERE l.user_id = ? ORDER BY l.created_at DESC, l.rowid DESC`,
  )
    .bind(c.get("user").id)
    .all();
  return c.json(results);
});

playlists.get("/likes/ids", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT song_id FROM likes WHERE user_id = ?").bind(c.get("user").id).all<{ song_id: number }>();
  return c.json(results.map((r) => r.song_id));
});

playlists.put("/likes/:songId{[0-9]+}", async (c) => {
  const res = await c.env.DB.prepare(
    "INSERT OR IGNORE INTO likes (user_id, song_id) SELECT ?, id FROM visible_songs WHERE id = ?",
  )
    .bind(c.get("user").id, c.req.param("songId"))
    .run();
  const exists = res.meta.changes || (await c.env.DB.prepare("SELECT 1 FROM visible_songs WHERE id = ?").bind(c.req.param("songId")).first());
  if (!exists) return c.json({ error: "Song not found" }, 404);
  return c.json({ ok: true });
});

playlists.delete("/likes/:songId{[0-9]+}", async (c) => {
  await c.env.DB.prepare("DELETE FROM likes WHERE user_id = ? AND song_id = ?").bind(c.get("user").id, c.req.param("songId")).run();
  return c.json({ ok: true });
});
