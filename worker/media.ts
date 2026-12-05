import { Hono } from "hono";
import type { AppEnv } from "./types";

export const media = new Hono<AppEnv>();

/** Streams a song with HTTP Range support, so the player can seek without downloading the whole file. */
media.get("/stream/:id{[0-9]+}", async (c) => {
  const table = c.get("user").role === "admin" ? "songs" : "visible_songs";
  const song = await c.env.DB.prepare(`SELECT file_key, mime_type FROM ${table} WHERE id = ?`)
    .bind(c.req.param("id"))
    .first<{ file_key: string; mime_type: string }>();
  if (!song) return c.json({ error: "Song not found" }, 404);

  const reqHeaders = c.req.raw.headers;
  const obj = await c.env.MUSIC.get(song.file_key, { range: reqHeaders, onlyIf: reqHeaders });
  if (!obj) return c.json({ error: "File missing from storage" }, 404);

  const headers = new Headers({
    "Content-Type": song.mime_type,
    "Accept-Ranges": "bytes",
    ETag: obj.httpEtag,
    "Cache-Control": "private, max-age=86400",
  });
  if (!("body" in obj)) return new Response(null, { status: 304, headers });

  const size = obj.size;
  const r = obj.range as { offset?: number; length?: number; suffix?: number } | undefined;
  if (reqHeaders.has("range") && r) {
    const start = r.suffix !== undefined ? size - r.suffix : (r.offset ?? 0);
    const length = r.suffix !== undefined ? r.suffix : (r.length ?? size - start);
    headers.set("Content-Range", `bytes ${start}-${start + length - 1}/${size}`);
    headers.set("Content-Length", String(length));
    return new Response(obj.body, { status: 206, headers });
  }
  headers.set("Content-Length", String(size));
  return new Response(obj.body, { headers });
});

media.get("/covers/:name{[a-f0-9]{64}\\.(jpg|png|webp|gif)}", async (c) => {
  const obj = await c.env.MUSIC.get(`covers/${c.req.param("name")}`);
  if (!obj) return c.notFound();
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set("ETag", obj.httpEtag);
  // Keys are content hashes, so a given URL never changes.
  headers.set("Cache-Control", "private, max-age=31536000, immutable");
  return new Response(obj.body, { headers });
});
