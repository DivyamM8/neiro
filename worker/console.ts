import { Hono, type Context } from "hono";
import { audit } from "./audit";
import { randomToken, sha256Hex } from "./crypto";
import { adminSongSelect, cleanupOrphans, upsertAlbum, upsertArtist } from "./db";
import { getSettings } from "./settings";
import type { AppEnv } from "./types";

/** Admin console: everything about the library, members and playlists. Mounted under /api/admin. */
export const consoleApi = new Hono<AppEnv>();

const FREE_STORAGE_BYTES = 10 * 1024 ** 3;
const RESET_HOURS = 24;

consoleApi.get("/overview", async (c) => {
  const db = c.env.DB;
  const weekAgo = "unixepoch() - 7 * 86400";
  const [counts, topSongs, recentUploads, recentMembers] = await Promise.all([
    db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM users WHERE role = 'user') AS members,
                (SELECT COUNT(*) FROM users WHERE role = 'user' AND created_at > ${weekAgo}) AS new_members,
                (SELECT COUNT(*) FROM songs) AS songs,
                (SELECT COUNT(*) FROM songs WHERE created_at > ${weekAgo}) AS new_songs,
                (SELECT COUNT(*) FROM albums) AS albums,
                (SELECT COUNT(*) FROM artists) AS artists,
                (SELECT COUNT(*) FROM playlists) AS playlists,
                (SELECT COUNT(*) FROM play_history) AS plays,
                (SELECT COUNT(*) FROM play_history WHERE played_at > ${weekAgo}) AS plays_week,
                (SELECT COALESCE(SUM(COALESCE(h.seconds, s.duration)), 0) FROM play_history h JOIN songs s ON s.id = h.song_id) AS seconds,
                (SELECT COUNT(DISTINCT user_id) FROM play_history WHERE played_at > ${weekAgo}) AS active_week,
                (SELECT COALESCE(SUM(file_size), 0) FROM songs) AS bytes,
                ${FREE_STORAGE_BYTES} AS free_bytes`,
      )
      .first(),
    db
      .prepare(
        `${adminSongSelect("COUNT(h.id) AS plays")}
           JOIN play_history h ON h.song_id = s.id AND h.played_at > unixepoch() - 30 * 86400
          GROUP BY s.id ORDER BY plays DESC LIMIT 8`,
      )
      .all(),
    db
      .prepare(`${adminSongSelect("u.display_name AS uploader")} LEFT JOIN users u ON u.id = s.uploaded_by ORDER BY s.created_at DESC, s.id DESC LIMIT 8`)
      .all(),
    db
      .prepare(
        `SELECT id, username, display_name, created_at FROM users WHERE role = 'user' ORDER BY created_at DESC LIMIT 6`,
      )
      .all(),
  ]);
  return c.json({ counts, topSongs: topSongs.results, recentUploads: recentUploads.results, recentMembers: recentMembers.results });
});

/** Every song with who uploaded it, plays, likes and file details. */
consoleApi.get("/songs", async (c) => {
  const { results } = await c.env.DB.prepare(
    `${adminSongSelect(`u.display_name AS uploader, u.username AS uploader_username, s.file_size, s.mime_type, s.hidden_at, (s.content_hash IS NOT NULL) AS has_hash,
                   (s.lyrics IS NOT NULL AND s.lyrics <> '') AS has_lyrics, (s.waveform IS NOT NULL) AS has_waveform,
                   (SELECT COUNT(*) FROM play_history WHERE song_id = s.id) AS plays,
                   (SELECT COUNT(*) FROM likes WHERE song_id = s.id) AS likes,
                   (SELECT COUNT(*) FROM playlist_songs WHERE song_id = s.id) AS in_playlists`)}
       LEFT JOIN users u ON u.id = s.uploaded_by
      ORDER BY s.created_at DESC, s.id DESC`,
  ).all();
  return c.json(results);
});

const MEMBER_FIELDS = `
  u.id, u.username, u.display_name, u.role, u.created_at,
  (SELECT COUNT(*) FROM play_history WHERE user_id = u.id) AS plays,
  (SELECT MAX(played_at) FROM play_history WHERE user_id = u.id) AS last_played,
  (SELECT COUNT(*) FROM songs WHERE uploaded_by = u.id) AS uploads,
  (SELECT COALESCE(SUM(file_size), 0) FROM songs WHERE uploaded_by = u.id) AS upload_bytes,
  (SELECT COUNT(*) FROM playlists WHERE user_id = u.id) AS playlists,
  (SELECT COUNT(*) FROM likes WHERE user_id = u.id) AS likes,
  u.suspended_at,
  (SELECT MAX(last_seen) FROM sessions WHERE user_id = u.id) AS last_seen,
  (SELECT COUNT(*) FROM sessions WHERE user_id = u.id AND expires_at > unixepoch()) AS sessions`;

consoleApi.get("/members", async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT ${MEMBER_FIELDS} FROM users u ORDER BY u.role = 'admin' DESC, u.created_at DESC`).all();
  return c.json(results);
});

consoleApi.get("/members/:id{[0-9]+}", async (c) => {
  const id = c.req.param("id");
  const db = c.env.DB;
  const member = await db.prepare(`SELECT ${MEMBER_FIELDS} FROM users u WHERE u.id = ?`).bind(id).first();
  if (!member) return c.json({ error: "Member not found" }, 404);
  const [playlists, uploads, topSongs, listening] = await Promise.all([
    db
      .prepare(
        `SELECT p.id, p.name, p.description, p.updated_at,
                (SELECT COUNT(*) FROM playlist_songs WHERE playlist_id = p.id) AS song_count
           FROM playlists p WHERE p.user_id = ? ORDER BY p.updated_at DESC`,
      )
      .bind(id)
      .all(),
    db.prepare(`${adminSongSelect()} WHERE s.uploaded_by = ? ORDER BY s.created_at DESC`).bind(id).all(),
    db
      .prepare(`${adminSongSelect("COUNT(h.id) AS plays")} JOIN play_history h ON h.song_id = s.id WHERE h.user_id = ? GROUP BY s.id ORDER BY plays DESC LIMIT 5`)
      .bind(id)
      .all(),
    db
      .prepare(
        `SELECT COALESCE(SUM(COALESCE(h.seconds, s.duration)), 0) AS seconds FROM play_history h JOIN songs s ON s.id = h.song_id WHERE h.user_id = ?`,
      )
      .bind(id)
      .first<number>("seconds"),
  ]);
  const [sessions, activity] = await Promise.all([
    db.prepare("SELECT id, created_at, last_seen, ip, user_agent, expires_at FROM sessions WHERE user_id = ? AND expires_at > unixepoch() ORDER BY last_seen DESC").bind(id).all(),
    db.prepare("SELECT * FROM audit_log WHERE actor_id = ?1 OR (target_type = 'user' AND target_id = CAST(?1 AS TEXT)) ORDER BY id DESC LIMIT 40").bind(id).all(),
  ]);
  return c.json({
    ...member,
    listening_seconds: listening ?? 0,
    playlistsList: playlists.results,
    uploadsList: uploads.results,
    topSongs: topSongs.results,
    sessionsList: sessions.results,
    activity: activity.results,
  });
});

/** A one-time link the admin sends to a member who forgot their password. */
consoleApi.post("/members/:id{[0-9]+}/reset-link", async (c) => {
  const id = c.req.param("id");
  const user = await c.env.DB.prepare("SELECT id FROM users WHERE id = ? AND role = 'user'").bind(id).first();
  if (!user) return c.json({ error: "Member not found" }, 404);
  const token = randomToken();
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM password_resets WHERE user_id = ? OR expires_at < unixepoch()").bind(id),
    c.env.DB.prepare("INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, unixepoch() + ?)").bind(
      await sha256Hex(token),
      id,
      RESET_HOURS * 3600,
    ),
  ]);
  await audit(c, "admin.member.reset_link", { type: "user", id });
  return c.json({ token, hours: RESET_HOURS }, 201);
});

/** All members' playlists. */
consoleApi.get("/playlists", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT p.id, p.name, p.description, p.created_at, p.updated_at, u.id AS owner_id, u.display_name AS owner, u.username AS owner_username,
            (SELECT COUNT(*) FROM playlist_songs WHERE playlist_id = p.id) AS song_count,
            (SELECT COALESCE(SUM(s.duration), 0) FROM playlist_songs ps JOIN songs s ON s.id = ps.song_id WHERE ps.playlist_id = p.id) AS total_duration,
            (SELECT COALESCE(s.cover_key, al.cover_key) FROM playlist_songs ps JOIN songs s ON s.id = ps.song_id
               LEFT JOIN albums al ON al.id = s.album_id WHERE ps.playlist_id = p.id ORDER BY ps.position LIMIT 1) AS cover
       FROM playlists p JOIN users u ON u.id = p.user_id
      ORDER BY p.updated_at DESC`,
  ).all();
  return c.json(results);
});

consoleApi.get("/playlists/:id{[0-9]+}", async (c) => {
  const id = c.req.param("id");
  const playlist = await c.env.DB.prepare(
    `SELECT p.id, p.name, p.description, p.created_at, p.updated_at, u.id AS owner_id, u.display_name AS owner, u.username AS owner_username
       FROM playlists p JOIN users u ON u.id = p.user_id WHERE p.id = ?`,
  )
    .bind(id)
    .first();
  if (!playlist) return c.json({ error: "Playlist not found" }, 404);
  const { results: songs } = await c.env.DB.prepare(
    `${adminSongSelect("ps.id AS entry_id, ps.added_at")} JOIN playlist_songs ps ON ps.song_id = s.id WHERE ps.playlist_id = ? ORDER BY ps.position, ps.id`,
  )
    .bind(id)
    .all();
  return c.json({ ...playlist, songs });
});

consoleApi.delete("/playlists/:id{[0-9]+}", async (c) => {
  const row = await c.env.DB.prepare("DELETE FROM playlists WHERE id = ? RETURNING name").bind(c.req.param("id")).first<{ name: string }>();
  if (!row) return c.json({ error: "Playlist not found" }, 404);
  await audit(c, "admin.playlist.delete", { type: "playlist", id: c.req.param("id"), detail: row.name });
  return c.json({ ok: true });
});

// ---- Dashboard ------------------------------------------------------------------

consoleApi.get("/dashboard", async (c) => {
  const days = [7, 30, 90].includes(Number(c.req.query("range"))) ? Number(c.req.query("range")) : 30;
  const tz = Math.max(-840, Math.min(840, Number(c.req.query("tz")) || 0)) * 60;
  const db = c.env.DB;
  const now = Math.floor(Date.now() / 1000);
  const since = now - days * 86400;
  const prev = since - days * 86400;
  const site = await getSettings(db);
  const t0 = Date.now();

  const period = (expr: string, table: string, col: string, extra = "") =>
    db.prepare(`SELECT (SELECT ${expr} FROM ${table} WHERE ${col} > ?1 ${extra}) AS cur, (SELECT ${expr} FROM ${table} WHERE ${col} > ?2 AND ${col} <= ?1 ${extra}) AS prev`).bind(since, prev);
  const listened = (from: number, to: number) =>
    db.prepare("SELECT COALESCE(SUM(COALESCE(h.seconds, s.duration)), 0) AS v FROM play_history h JOIN songs s ON s.id = h.song_id WHERE h.played_at > ? AND h.played_at <= ?").bind(from, to);
  const day = (col: string) => `date(${col} + ${tz}, 'unixepoch')`;

  const [totals, plays, signups, uploads, active, lisCur, lisPrev, perDayPlays, perDaySignups, perDayUploads, storageBase, hourly, topSongs, topListeners, topUploaders, recent] = await Promise.all([
    db.prepare(`SELECT (SELECT COUNT(*) FROM users WHERE role = 'user') AS members, (SELECT COUNT(*) FROM songs) AS songs,
                       (SELECT COUNT(*) FROM playlists) AS playlists, (SELECT COALESCE(SUM(file_size), 0) FROM songs) AS bytes,
                       (SELECT COUNT(*) FROM play_history) AS plays_all, (SELECT COUNT(*) FROM users WHERE suspended_at IS NOT NULL) AS suspended`).first(),
    period("COUNT(*)", "play_history", "played_at").first<{ cur: number; prev: number }>(),
    period("COUNT(*)", "users", "created_at", "AND role = 'user'").first<{ cur: number; prev: number }>(),
    period("COUNT(*)", "songs", "created_at").first<{ cur: number; prev: number }>(),
    period("COUNT(DISTINCT user_id)", "play_history", "played_at").first<{ cur: number; prev: number }>(),
    listened(since, now + 1).first<number>("v"),
    listened(prev, since).first<number>("v"),
    db.prepare(`SELECT ${day("played_at")} AS d, COUNT(*) AS plays, COUNT(DISTINCT user_id) AS active FROM play_history WHERE played_at > ? GROUP BY d`).bind(since).all(),
    db.prepare(`SELECT ${day("created_at")} AS d, COUNT(*) AS n FROM users WHERE role = 'user' AND created_at > ? GROUP BY d`).bind(since).all(),
    db.prepare(`SELECT ${day("created_at")} AS d, COUNT(*) AS n, COALESCE(SUM(file_size), 0) AS bytes FROM songs WHERE created_at > ? GROUP BY d`).bind(since).all(),
    db.prepare("SELECT COALESCE(SUM(file_size), 0) AS v FROM songs WHERE created_at <= ?").bind(since).first<number>("v"),
    db.prepare(`SELECT CAST(strftime('%H', played_at + ${tz}, 'unixepoch') AS INTEGER) AS h, COUNT(*) AS n FROM play_history WHERE played_at > ? GROUP BY h`).bind(since).all(),
    db.prepare(`${adminSongSelect("COUNT(h.id) AS plays")} JOIN play_history h ON h.song_id = s.id AND h.played_at > ? GROUP BY s.id ORDER BY plays DESC LIMIT 6`).bind(since).all(),
    db.prepare(`SELECT u.id, u.display_name, u.username, COUNT(*) AS plays, COALESCE(SUM(COALESCE(h.seconds, s.duration)), 0) AS seconds
                  FROM play_history h JOIN users u ON u.id = h.user_id JOIN songs s ON s.id = h.song_id
                 WHERE h.played_at > ? GROUP BY u.id ORDER BY plays DESC LIMIT 6`).bind(since).all(),
    db.prepare(`SELECT u.id, u.display_name, u.username, COUNT(s.id) AS songs, COALESCE(SUM(s.file_size), 0) AS bytes
                  FROM songs s JOIN users u ON u.id = s.uploaded_by GROUP BY u.id ORDER BY songs DESC LIMIT 6`).all(),
    db.prepare("SELECT * FROM audit_log ORDER BY id DESC LIMIT 14").all(),
  ]);

  return c.json({
    range: days,
    totals,
    kpis: { plays, signups, uploads, active, listened: { cur: lisCur ?? 0, prev: lisPrev ?? 0 } },
    series: { plays: perDayPlays.results, signups: perDaySignups.results, uploads: perDayUploads.results, storageBase: storageBase ?? 0 },
    hourly: hourly.results,
    topSongs: topSongs.results,
    topListeners: topListeners.results,
    topUploaders: topUploaders.results,
    recent: recent.results,
    site,
    dbMs: Date.now() - t0,
  });
});

// ---- Activity log ----------------------------------------------------------------

consoleApi.get("/audit", async (c) => {
  const type = c.req.query("type") ?? "";
  const actor = Number(c.req.query("actor")) || null;
  const q = (c.req.query("q") ?? "").trim().slice(0, 80);
  const before = Number(c.req.query("before")) || Number.MAX_SAFE_INTEGER;
  const where = ["id < ?1"];
  const binds: (string | number)[] = [before];
  if (type) {
    binds.push(`${type.replace(/[^a-z_.]/g, "")}%`);
    where.push(`action LIKE ?${binds.length}`);
  }
  if (actor) {
    binds.push(actor);
    where.push(`actor_id = ?${binds.length}`);
  }
  if (q) {
    binds.push(`%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`);
    where.push(`(detail LIKE ?${binds.length} ESCAPE '\\' OR actor_name LIKE ?${binds.length} ESCAPE '\\' OR action LIKE ?${binds.length} ESCAPE '\\')`);
  }
  const { results } = await c.env.DB.prepare(`SELECT * FROM audit_log WHERE ${where.join(" AND ")} ORDER BY id DESC LIMIT 60`).bind(...binds).all<{ id: number }>();
  return c.json({ events: results, next: results.length === 60 ? results[results.length - 1].id : null });
});

// ---- Security ----------------------------------------------------------------------

consoleApi.get("/security", async (c) => {
  const db = c.env.DB;
  const [counts, failed, locked, sessions, suspended, events] = await Promise.all([
    db.prepare(`SELECT (SELECT COUNT(*) FROM audit_log WHERE action = 'auth.login_failed' AND at > unixepoch() - 86400) AS failed_24h,
                       (SELECT COUNT(*) FROM audit_log WHERE action = 'auth.login_failed' AND at > unixepoch() - 7 * 86400) AS failed_7d,
                       (SELECT COUNT(*) FROM audit_log WHERE action = 'auth.login' AND at > unixepoch() - 86400) AS logins_24h,
                       (SELECT COUNT(*) FROM sessions WHERE expires_at > unixepoch()) AS sessions,
                       (SELECT COUNT(*) FROM users WHERE suspended_at IS NOT NULL) AS suspended`).first(),
    db.prepare("SELECT id, at, detail, ip, target_id FROM audit_log WHERE action = 'auth.login_failed' ORDER BY id DESC LIMIT 40").all(),
    db.prepare(`SELECT key, COUNT(*) AS attempts, MAX(attempt_at) AS last FROM login_attempts
                 WHERE attempt_at > unixepoch() - 900 AND key NOT LIKE 'signup:%' GROUP BY key
                HAVING (key LIKE 'u:%' AND COUNT(*) >= 10) OR (key LIKE 'ip:%' AND COUNT(*) >= 30)`).all(),
    db.prepare(`SELECT s.id, s.user_id, u.username, u.display_name, u.role, s.created_at, s.last_seen, s.ip, s.user_agent, s.expires_at
                  FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.expires_at > unixepoch() ORDER BY s.last_seen DESC LIMIT 200`).all(),
    db.prepare("SELECT id, username, display_name, suspended_at FROM users WHERE suspended_at IS NOT NULL ORDER BY suspended_at DESC").all(),
    db.prepare(`SELECT * FROM audit_log WHERE action IN ('auth.password_reset', 'account.password_change', 'admin.member.suspend', 'admin.member.unsuspend',
                  'admin.member.signout', 'admin.session.revoke', 'admin.member.reset_link', 'auth.login_blocked', 'admin.member.remove') ORDER BY id DESC LIMIT 30`).all(),
  ]);
  return c.json({ counts, failed: failed.results, locked: locked.results, sessions: sessions.results, suspended: suspended.results, events: events.results });
});

consoleApi.delete("/sessions/:sid{[a-f0-9]{64}}", async (c) => {
  const row = await c.env.DB.prepare("DELETE FROM sessions WHERE id = ? RETURNING user_id").bind(c.req.param("sid")).first<{ user_id: number }>();
  if (!row) return c.json({ error: "Session not found" }, 404);
  await audit(c, "admin.session.revoke", { type: "user", id: row.user_id });
  return c.json({ ok: true });
});

consoleApi.delete("/locks/:key", async (c) => {
  await c.env.DB.prepare("DELETE FROM login_attempts WHERE key = ?").bind(c.req.param("key")).run();
  await audit(c, "admin.lock.clear", { type: "lock", detail: c.req.param("key") });
  return c.json({ ok: true });
});

/** Suspend / unsuspend / sign out / remove members (one or many). The admin account is never affected. */
async function memberAction(c: Context<AppEnv>, ids: number[], action: string) {
  const db = c.env.DB;
  const list = [...new Set(ids.filter((n) => Number.isInteger(n)))].slice(0, 500);
  if (!list.length) return 0;
  const marks = list.map(() => "?").join(",");
  const targets = (await db.prepare(`SELECT id, username FROM users WHERE role = 'user' AND id IN (${marks})`).bind(...list).all<{ id: number; username: string }>()).results;
  if (!targets.length) return 0;
  const tm = targets.map(() => "?").join(",");
  const tids = targets.map((t) => t.id);
  if (action === "suspend") await db.batch([db.prepare(`UPDATE users SET suspended_at = unixepoch() WHERE id IN (${tm})`).bind(...tids), db.prepare(`DELETE FROM sessions WHERE user_id IN (${tm})`).bind(...tids)]);
  else if (action === "unsuspend") await db.prepare(`UPDATE users SET suspended_at = NULL WHERE id IN (${tm})`).bind(...tids).run();
  else if (action === "signout") await db.prepare(`DELETE FROM sessions WHERE user_id IN (${tm})`).bind(...tids).run();
  else if (action === "remove") await db.prepare(`DELETE FROM users WHERE id IN (${tm})`).bind(...tids).run();
  else return 0;
  for (const t of targets) await audit(c, `admin.member.${action}`, { type: "user", id: t.id, detail: `@${t.username}` });
  return targets.length;
}

consoleApi.post("/members/:id{[0-9]+}/:action{suspend|unsuspend|signout}", async (c) => {
  const n = await memberAction(c, [Number(c.req.param("id"))], c.req.param("action"));
  if (!n) return c.json({ error: "Member not found" }, 404);
  return c.json({ ok: true });
});

consoleApi.post("/members/bulk", async (c) => {
  const { ids = [], action = "" } = await c.req.json<{ ids?: number[]; action?: string }>();
  return c.json({ affected: await memberAction(c, ids, action) });
});

// ---- Bulk content actions -----------------------------------------------------------

consoleApi.post("/songs/bulk", async (c) => {
  const { ids = [], action = "", value = "" } = await c.req.json<{ ids?: number[]; action?: string; value?: string }>();
  const db = c.env.DB;
  const list = [...new Set(ids.filter((n) => Number.isInteger(n)))].slice(0, 500);
  if (!list.length) return c.json({ affected: 0 });
  const marks = list.map(() => "?").join(",");
  const v = String(value).trim().slice(0, 300);

  if (action === "delete") {
    const rows = (await db.prepare(`DELETE FROM songs WHERE id IN (${marks}) RETURNING title, file_key, cover_key`).bind(...list).all<{ title: string; file_key: string; cover_key: string | null }>()).results;
    for (let i = 0; i < rows.length; i += 1000) await c.env.MUSIC.delete(rows.slice(i, i + 1000).map((r) => r.file_key));
    await cleanupOrphans(db, c.env.MUSIC, rows.map((r) => r.cover_key));
    await audit(c, "admin.song.bulk_delete", { type: "song", detail: `${rows.length} songs: ${rows.slice(0, 5).map((r) => r.title).join(", ")}${rows.length > 5 ? "…" : ""}` });
    return c.json({ affected: rows.length });
  }
  if (action === "hide" || action === "unhide") {
    const hide = action === "hide";
    const { results } = await db
      .prepare(`UPDATE songs SET hidden_at = ${hide ? "COALESCE(hidden_at, unixepoch())" : "NULL"} WHERE id IN (${marks}) RETURNING title`)
      .bind(...list)
      .all<{ title: string }>();
    await audit(c, `admin.song.${action}`, { type: "song", detail: `${results.length} songs: ${results.slice(0, 5).map((r) => r.title).join(", ")}${results.length > 5 ? "…" : ""}` });
    return c.json({ affected: results.length });
  }
  if (action === "genre") {
    const { results } = await db.prepare(`UPDATE songs SET genre = ? WHERE id IN (${marks}) RETURNING id`).bind(v || null, ...list).all();
    await audit(c, "admin.song.bulk_edit", { type: "song", detail: `${results.length} songs: genre → ${v || "none"}` });
    return c.json({ affected: results.length });
  }
  if (action === "artist" || action === "album") {
    if (action === "artist" && !v) return c.json({ error: "Enter an artist name" }, 400);
    const songs = (await db.prepare(`SELECT s.id, s.artist_id, al.year FROM songs s LEFT JOIN albums al ON al.id = s.album_id WHERE s.id IN (${marks})`).bind(...list).all<{ id: number; artist_id: number | null; year: number | null }>()).results;
    const stmts: D1PreparedStatement[] = [];
    if (action === "artist") {
      const artistId = await upsertArtist(db, v);
      stmts.push(db.prepare(`UPDATE songs SET artist_id = ? WHERE id IN (${marks})`).bind(artistId, ...list));
    } else {
      for (const s of songs) {
        if (!v) {
          stmts.push(db.prepare("UPDATE songs SET album_id = NULL WHERE id = ?").bind(s.id));
          continue;
        }
        const artistId = s.artist_id ?? (await upsertArtist(db, ""));
        const album = await upsertAlbum(db, v, artistId, s.year);
        stmts.push(db.prepare("UPDATE songs SET album_id = ? WHERE id = ?").bind(album.id, s.id));
      }
    }
    if (stmts.length) await db.batch(stmts);
    await cleanupOrphans(db, c.env.MUSIC, []);
    await audit(c, "admin.song.bulk_edit", { type: "song", detail: `${songs.length} songs: ${action} → ${v || "none"}` });
    return c.json({ affected: songs.length });
  }
  return c.json({ error: "Unknown action" }, 400);
});

consoleApi.post("/playlists/bulk", async (c) => {
  const { ids = [], action = "" } = await c.req.json<{ ids?: number[]; action?: string }>();
  if (action !== "delete") return c.json({ error: "Unknown action" }, 400);
  const list = [...new Set(ids.filter((n) => Number.isInteger(n)))].slice(0, 500);
  if (!list.length) return c.json({ affected: 0 });
  // Count with RETURNING: meta.changes would also count the cascaded playlist entries.
  const { results } = await c.env.DB.prepare(`DELETE FROM playlists WHERE id IN (${list.map(() => "?").join(",")}) RETURNING id`).bind(...list).all();
  await audit(c, "admin.playlist.bulk_delete", { type: "playlist", detail: `${results.length} playlists` });
  return c.json({ affected: results.length });
});

// ---- System health -------------------------------------------------------------------

async function scanStorage(c: Context<AppEnv>) {
  const keys = new Map<string, number>();
  let cursor: string | undefined;
  for (let page = 0; page < 20; page++) {
    const res = await c.env.MUSIC.list({ cursor, limit: 1000 });
    for (const o of res.objects) keys.set(o.key, o.size);
    if (!res.truncated) break;
    cursor = res.cursor;
  }
  const refs = (await c.env.DB.prepare(
    `SELECT file_key AS k FROM songs UNION SELECT cover_key FROM songs WHERE cover_key IS NOT NULL
     UNION SELECT cover_key FROM albums WHERE cover_key IS NOT NULL UNION SELECT image_key FROM artists WHERE image_key IS NOT NULL`,
  ).all<{ k: string }>()).results.map((r) => r.k);
  const refSet = new Set(refs);
  const audioKeys = (await c.env.DB.prepare("SELECT id, title, file_key FROM songs").all<{ id: number; title: string; file_key: string }>()).results;
  const orphans = [...keys.keys()].filter((k) => !refSet.has(k));
  const missing = audioKeys.filter((s) => !keys.has(s.file_key));
  return { keys, orphans, missing };
}

consoleApi.get("/health", async (c) => {
  const db = c.env.DB;
  const t1 = Date.now();
  const ping = await db.prepare("SELECT 1 AS ok").run();
  const dbMs = Date.now() - t1;
  const t2 = Date.now();
  await c.env.MUSIC.list({ limit: 1 });
  const r2Ms = Date.now() - t2;
  const tables = ["users", "sessions", "songs", "albums", "artists", "playlists", "playlist_songs", "likes", "play_history", "invites", "password_resets", "audit_log", "login_attempts"];
  const counts = await db.batch(tables.map((t) => db.prepare(`SELECT '${t}' AS name, COUNT(*) AS n FROM ${t}`)));
  const { keys, orphans, missing } = await scanStorage(c);
  const site = await getSettings(db);
  const bytes = [...keys.values()].reduce((a, b) => a + b, 0);
  return c.json({
    checkedAt: Math.floor(Date.now() / 1000),
    db: { ok: true, ms: dbMs, sizeBytes: (ping.meta as { size_after?: number }).size_after ?? null },
    storage: { ok: true, ms: r2Ms, objects: keys.size, bytes, limitBytes: site.storageLimitGb * 1024 ** 3 },
    tables: counts.map((r) => (r.results as { name: string; n: number }[])[0]),
    orphans: { count: orphans.length, bytes: orphans.reduce((a, k) => a + (keys.get(k) ?? 0), 0), sample: orphans.slice(0, 20) },
    missing: { count: missing.length, sample: missing.slice(0, 20).map((m) => ({ id: m.id, title: m.title })) },
    version: c.env.CF_VERSION_METADATA ?? null,
    site,
  });
});

consoleApi.post("/health/cleanup", async (c) => {
  const { orphans } = await scanStorage(c);
  for (let i = 0; i < orphans.length; i += 1000) await c.env.MUSIC.delete(orphans.slice(i, i + 1000));
  if (orphans.length) await audit(c, "admin.storage.cleanup", { type: "storage", detail: `${orphans.length} unused files removed` });
  return c.json({ removed: orphans.length });
});
