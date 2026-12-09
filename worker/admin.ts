import { Hono, type Context } from "hono";
import { cleanupOrphans, upsertAlbum, upsertArtist, UNKNOWN_ARTIST } from "./db";
import { sha256Hex } from "./crypto";
import { findLyrics } from "./lyrics";
import { audit } from "./audit";
import { getSettings } from "./settings";
import type { AppEnv } from "./types";

/** Admin-only tools (bulk waveform / lyrics backfill lists). */
export const admin = new Hono<AppEnv>();

/** Shared-library song routes: any logged-in user may upload; editing needs admin or the uploader. */
export const songs = new Hono<AppEnv>();


/** The admin can change any song; everyone else only the songs they uploaded. */
async function canManage(c: Context<AppEnv>, id: string) {
  const user = c.get("user");
  if (user.role === "admin") return true;
  const row = await c.env.DB.prepare("SELECT uploaded_by FROM songs WHERE id = ?").bind(id).first<{ uploaded_by: number | null }>();
  return !!row && row.uploaded_by === user.id;
}
const notYours = (c: Context<AppEnv>) => c.json({ error: "You can only change songs you uploaded" }, 403);

const AUDIO_EXT: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  wav: "audio/wav",
  webm: "audio/webm",
};
const IMAGE_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};
const MAX_AUDIO = 100 * 1024 * 1024; // Workers request-body limit on the free plan
const MAX_COVER = 5 * 1024 * 1024;

type SongMeta = {
  title?: string;
  artist?: string;
  albumArtist?: string;
  album?: string;
  year?: number | string | null;
  genre?: string;
  trackNo?: number | string | null;
  duration?: number | null;
  lyrics?: string;
  waveform?: unknown;
};

/** Accepts 16–400 loudness values (0–100); anything else is ignored. Stored as compact JSON. */
function cleanWaveform(v: unknown): string | null {
  if (!Array.isArray(v) || v.length < 16 || v.length > 400) return null;
  const nums = v.map((n) => Math.round(Number(n)));
  if (nums.some((n) => !Number.isFinite(n) || n < 0 || n > 100)) return null;
  return JSON.stringify(nums);
}

const str = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const int = (v: unknown, min: number, max: number) => {
  const n = typeof v === "number" ? v : parseInt(String(v ?? ""), 10);
  return Number.isFinite(n) && n >= min && n <= max ? Math.trunc(n) : null;
};

/** Resolves artist/album names to IDs, creating them as needed. */
async function resolveCatalogue(db: D1Database, meta: SongMeta) {
  const artistName = str(meta.artist) || UNKNOWN_ARTIST;
  const artistId = await upsertArtist(db, artistName);
  const albumTitle = str(meta.album);
  if (!albumTitle) return { artistId, album: null };
  const albumArtistName = str(meta.albumArtist) || artistName;
  const albumArtistId =
    albumArtistName.toLowerCase() === artistName.toLowerCase() ? artistId : await upsertArtist(db, albumArtistName);
  const album = await upsertAlbum(db, albumTitle, albumArtistId, int(meta.year, 1000, 9999));
  return { artistId, album };
}

// Uploading is three small steps so the Worker never has to read a whole audio file
// (the free plan allows ~10 ms of CPU per request; parsing a multipart body of a big
// song blows past that). The browser streams the raw file straight into R2, sends the
// artwork the same way, then registers the song with a small JSON request.

const AUDIO_KEY = /^audio\/[0-9a-f-]{36}\.([a-z0-9]+)$/;
const COVER_KEY = /^covers\/[0-9a-f]{64}\.(jpg|png|webp|gif)$/;

const HASH = /^[0-9a-f]{64}$/;

type ExistingSong = { id: number; title: string; artist: string | null; hidden: number };
const findByHash = (db: D1Database, hash: string) =>
  db
    .prepare(
      `SELECT s.id, s.title, ar.name AS artist, s.hidden_at IS NOT NULL AS hidden
         FROM songs s LEFT JOIN artists ar ON ar.id = s.artist_id WHERE s.content_hash = ?`,
    )
    .bind(hash)
    .first<ExistingSong>();

/** Before uploading: which of these file fingerprints are already in the library? */
songs.post("/songs/check", async (c) => {
  const body = await c.req.json<{ hashes?: unknown }>().catch(() => ({ hashes: [] }));
  const hashes = [...new Set((Array.isArray(body.hashes) ? body.hashes : []).filter((h): h is string => typeof h === "string" && HASH.test(h)))].slice(0, 500);
  const matches: Record<string, ExistingSong> = {};
  for (let i = 0; i < hashes.length; i += 90) {
    const chunk = hashes.slice(i, i + 90);
    const { results } = await c.env.DB.prepare(
      `SELECT s.content_hash AS hash, s.id, s.title, ar.name AS artist, s.hidden_at IS NOT NULL AS hidden
         FROM songs s LEFT JOIN artists ar ON ar.id = s.artist_id
        WHERE s.content_hash IN (${chunk.map(() => "?").join(",")})`,
    )
      .bind(...chunk)
      .all<ExistingSong & { hash: string }>();
    for (const { hash, ...song } of results) matches[hash] = song;
  }
  return c.json({ matches });
});

/** Fingerprint a song that was uploaded before fingerprints existed (admin or uploader). */
songs.put("/songs/:id{[0-9]+}/hash", async (c) => {
  const id = c.req.param("id");
  if (!(await canManage(c, id))) return notYours(c);
  const { hash } = await c.req.json<{ hash?: unknown }>().catch(() => ({ hash: null }));
  if (typeof hash !== "string" || !HASH.test(hash)) return c.json({ error: "Invalid fingerprint" }, 400);
  const other = await findByHash(c.env.DB, hash);
  if (other && String(other.id) !== id) return c.json({ ok: false, duplicateOf: other });
  await c.env.DB.prepare("UPDATE songs SET content_hash = ? WHERE id = ?").bind(hash, id).run();
  return c.json({ ok: true });
});

/** Step 1: PUT the raw audio file. Streams into R2; returns its key. */
songs.put("/songs/file", async (c) => {
  const ext = (c.req.query("ext") ?? "").toLowerCase();
  const mime = AUDIO_EXT[ext];
  if (!mime) return c.json({ error: `Unsupported file type .${ext}` }, 400);
  const size = Number(c.req.header("content-length"));
  if (!Number.isFinite(size) || size <= 0) return c.json({ error: "Missing file size" }, 411);

  const site = await getSettings(c.env.DB);
  const user = c.get("user");
  if (!site.uploadsOpen && user.role !== "admin") return c.json({ error: "Uploads are paused by the admin right now." }, 403);
  const max = Math.min(site.maxUploadMb * 1024 * 1024, MAX_AUDIO);
  if (size > max) return c.json({ error: `File is larger than ${Math.round(max / 1048576)} MB` }, 413);
  const used = await c.env.DB.prepare("SELECT COALESCE(SUM(file_size), 0) AS b FROM songs").first<number>("b");
  if ((used ?? 0) + size > site.storageLimitGb * 1024 ** 3)
    return c.json({ error: "The library is full (storage limit reached). Ask the admin to make some room." }, 507);

  const body = c.req.raw.body;
  if (!body) return c.json({ error: "No audio file" }, 400);
  const key = `audio/${crypto.randomUUID()}.${ext}`;
  await c.env.MUSIC.put(key, body, { httpMetadata: { contentType: mime }, customMetadata: { uploader: String(user.id) } });
  return c.json({ key }, 201);
});

/** Step 2 (optional): PUT the artwork. Small, so it's read and de-duplicated by hash. */
songs.put("/songs/cover", async (c) => {
  const type = c.req.header("content-type") ?? "";
  const ext = IMAGE_EXT[type];
  const size = Number(c.req.header("content-length"));
  if (!ext) return c.json({ error: "Unsupported image type" }, 400);
  if (!Number.isFinite(size) || size <= 0 || size > MAX_COVER) return c.json({ error: "Artwork too large" }, 413);
  const bytes = await c.req.arrayBuffer();
  if (bytes.byteLength > MAX_COVER) return c.json({ error: "Artwork too large" }, 413);
  const key = `covers/${await sha256Hex(bytes)}.${ext}`;
  if (!(await c.env.MUSIC.head(key))) await c.env.MUSIC.put(key, bytes, { httpMetadata: { contentType: type } });
  return c.json({ key }, 201);
});

/** Step 3: register the uploaded file as a song. */
songs.post("/songs", async (c) => {
  const body = await c.req.json<{ fileKey?: unknown; coverKey?: unknown; contentHash?: unknown; meta?: SongMeta }>().catch(() => null);
  if (!body) return c.json({ error: "Invalid request" }, 400);
  const fileKey = typeof body.fileKey === "string" ? body.fileKey : "";
  const m = AUDIO_KEY.exec(fileKey);
  if (!m || !AUDIO_EXT[m[1]]) return c.json({ error: "Invalid file" }, 400);
  const coverKey = typeof body.coverKey === "string" && COVER_KEY.test(body.coverKey) ? body.coverKey : null;
  const meta: SongMeta = body.meta && typeof body.meta === "object" ? body.meta : {};
  const user = c.get("user");

  // The file must exist, belong to this user and not be used by another song already.
  const obj = await c.env.MUSIC.head(fileKey);
  if (!obj || obj.customMetadata?.uploader !== String(user.id)) return c.json({ error: "Uploaded file not found. Try again." }, 404);
  if (await c.env.DB.prepare("SELECT 1 FROM songs WHERE file_key = ?").bind(fileKey).first()) return c.json({ error: "Already added" }, 409);
  const cover = coverKey && (await c.env.MUSIC.head(coverKey)) ? coverKey : null;
  const contentHash = typeof body.contentHash === "string" && HASH.test(body.contentHash) ? body.contentHash : null;

  // Same file already in the library: drop the upload instead of storing it twice.
  const already = async () => (contentHash ? await findByHash(c.env.DB, contentHash) : null);
  const dup = await already();
  if (dup) {
    await c.env.MUSIC.delete(fileKey);
    await cleanupOrphans(c.env.DB, c.env.MUSIC, [cover]);
    return c.json({ error: "Already in neiro", existing: dup }, 409);
  }

  const title = str(meta.title) || "Untitled";
  try {
    const { artistId, album } = await resolveCatalogue(c.env.DB, meta);
    if (album && !album.cover_key && cover) {
      await c.env.DB.prepare("UPDATE albums SET cover_key = ? WHERE id = ?").bind(cover, album.id).run();
    }
    const duration = typeof meta.duration === "number" && meta.duration > 0 ? meta.duration : null;
    const song = await c.env.DB.prepare(
      `INSERT INTO songs (title, artist_id, album_id, genre, track_no, duration, file_key, file_size, mime_type, lyrics, cover_key, waveform, uploaded_by, content_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    )
      .bind(
        title,
        artistId,
        album?.id ?? null,
        str(meta.genre, 60) || null,
        int(meta.trackNo, 0, 9999),
        duration,
        fileKey,
        obj.size,
        AUDIO_EXT[m[1]],
        str(meta.lyrics, 100_000) || null,
        cover,
        cleanWaveform(meta.waveform),
        user.id,
        contentHash,
      )
      .first<{ id: number }>();
    await audit(c, "song.upload", { type: "song", id: song!.id, detail: `${title}${meta.artist ? ` · ${str(meta.artist)}` : ""}` });
    return c.json({ id: song!.id }, 201);
  } catch (err) {
    // Don't leave an orphaned file in storage if the database write failed.
    await c.env.MUSIC.delete(fileKey);
    await cleanupOrphans(c.env.DB, c.env.MUSIC, [cover]);
    // Two uploads of the same file racing each other: the unique index stopped the second.
    const raced = await already();
    if (raced) return c.json({ error: "Already in neiro", existing: raced }, 409);
    throw err;
  }
});

songs.patch("/songs/:id{[0-9]+}", async (c) => {
  const id = c.req.param("id");
  if (!(await canManage(c, id))) return notYours(c);
  const existing = await c.env.DB.prepare("SELECT id FROM songs WHERE id = ?").bind(id).first();
  if (!existing) return c.json({ error: "Song not found" }, 404);

  const meta = await c.req.json<SongMeta>();
  const title = str(meta.title);
  if (!title) return c.json({ error: "Title is required" }, 400);

  const { artistId, album } = await resolveCatalogue(c.env.DB, meta);
  await c.env.DB.prepare(
    `UPDATE songs SET title = ?, artist_id = ?, album_id = ?, genre = ?, track_no = ?, lyrics = ? WHERE id = ?`,
  )
    .bind(title, artistId, album?.id ?? null, str(meta.genre, 60) || null, int(meta.trackNo, 0, 9999), str(meta.lyrics, 100_000) || null, id)
    .run();
  // Moving to an album that has no artwork yet: give it this song's artwork.
  if (album && !album.cover_key) {
    await c.env.DB.prepare(
      "UPDATE albums SET cover_key = (SELECT cover_key FROM songs WHERE id = ?) WHERE id = ? AND cover_key IS NULL",
    )
      .bind(id, album.id)
      .run();
  }
  await cleanupOrphans(c.env.DB, c.env.MUSIC, []);
  await audit(c, "song.edit", { type: "song", id, detail: title });
  return c.json({ ok: true });
});

songs.delete("/songs/:id{[0-9]+}", async (c) => {
  if (!(await canManage(c, c.req.param("id")))) return notYours(c);
  const song = await c.env.DB.prepare("DELETE FROM songs WHERE id = ? RETURNING title, file_key, cover_key")
    .bind(c.req.param("id"))
    .first<{ title: string; file_key: string; cover_key: string | null }>();
  if (!song) return c.json({ error: "Song not found" }, 404);
  await c.env.MUSIC.delete(song.file_key);
  await cleanupOrphans(c.env.DB, c.env.MUSIC, [song.cover_key]);
  await audit(c, "song.delete", { type: "song", id: c.req.param("id"), detail: song.title });
  return c.json({ ok: true });
});

// ---- Waveforms for songs uploaded before waveforms existed -------------------

admin.get("/songs/missing-waveforms", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT id, title FROM songs WHERE waveform IS NULL ORDER BY id").all();
  return c.json(results);
});

songs.put("/songs/:id{[0-9]+}/waveform", async (c) => {
  if (!(await canManage(c, c.req.param("id")))) return notYours(c);
  const { waveform } = await c.req.json<{ waveform?: unknown }>();
  const clean = cleanWaveform(waveform);
  if (!clean) return c.json({ error: "Invalid waveform" }, 400);
  const res = await c.env.DB.prepare("UPDATE songs SET waveform = ? WHERE id = ?").bind(clean, c.req.param("id")).run();
  if (!res.meta.changes) return c.json({ error: "Song not found" }, 404);
  return c.json({ ok: true });
});

// ---- Lyrics from LRCLIB ---------------------------------------------------------

type LyricSong = { title: string; artist: string | null; album: string | null; duration: number | null };
const songForLyrics = (db: D1Database, id: string) =>
  db
    .prepare(
      `SELECT s.title, ar.name AS artist, al.title AS album, s.duration
         FROM songs s LEFT JOIN artists ar ON ar.id = s.artist_id LEFT JOIN albums al ON al.id = s.album_id
        WHERE s.id = ?`,
    )
    .bind(id)
    .first<LyricSong>();

admin.get("/songs/missing-lyrics", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT id, title FROM songs WHERE lyrics IS NULL OR lyrics = '' ORDER BY id").all();
  return c.json(results);
});

/** Look up lyrics without saving (the edit dialog shows them first). */
songs.get("/songs/:id{[0-9]+}/lyrics/online", async (c) => {
  if (!(await getSettings(c.env.DB)).lyricsLookup) return c.json({ found: false, reason: "disabled" });
  if (!(await canManage(c, c.req.param("id")))) return notYours(c);
  const song = await songForLyrics(c.env.DB, c.req.param("id"));
  if (!song) return c.json({ error: "Song not found" }, 404);
  return c.json(await findLyrics(song.title, song.artist, song.album, song.duration));
});

/** Look up and save, only if the song has no lyrics yet (used by "Find missing lyrics"). */
songs.post("/songs/:id{[0-9]+}/lyrics/fetch", async (c) => {
  if (!(await getSettings(c.env.DB)).lyricsLookup) return c.json({ found: false, reason: "disabled" });
  const id = c.req.param("id");
  if (!(await canManage(c, id))) return notYours(c);
  const song = await songForLyrics(c.env.DB, id);
  if (!song) return c.json({ error: "Song not found" }, 404);
  const result = await findLyrics(song.title, song.artist, song.album, song.duration);
  if (result.found) {
    await c.env.DB.prepare("UPDATE songs SET lyrics = ? WHERE id = ? AND (lyrics IS NULL OR lyrics = '')").bind(result.lyrics, id).run();
  }
  return c.json(result.found ? { found: true, synced: result.synced, match: result.match } : result);
});
