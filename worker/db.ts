// Shared SQL fragments and catalogue helpers.

/**
 * Song columns + joins. `extra` adds columns, e.g. playlist entry fields.
 * Reads `visible_songs` (hidden songs left out) unless `from` says otherwise.
 */
export const songSelect = (extra = "", from: "visible_songs" | "songs" = "visible_songs") => `
  SELECT s.id, s.title, s.genre, s.track_no, s.duration, s.created_at,
         s.artist_id, ar.name AS artist,
         s.album_id, al.title AS album, al.year,
         COALESCE(s.cover_key, al.cover_key) AS cover, s.uploaded_by${extra ? `, ${extra}` : ""}
    FROM ${from} s
    LEFT JOIN artists ar ON ar.id = s.artist_id
    LEFT JOIN albums  al ON al.id = s.album_id`;

export const SONG_SELECT = songSelect();

/** Every song, hidden ones included (admin console). */
export const adminSongSelect = (extra = "") => songSelect(extra, "songs");

export const UNKNOWN_ARTIST = "Unknown Artist";

export async function upsertArtist(db: D1Database, name: string) {
  const row = await db
    .prepare(
      `INSERT INTO artists (name) VALUES (?)
       ON CONFLICT (name) DO UPDATE SET name = artists.name
       RETURNING id`,
    )
    .bind(name.trim() || UNKNOWN_ARTIST)
    .first<{ id: number }>();
  return row!.id;
}

export async function upsertAlbum(db: D1Database, title: string, artistId: number, year: number | null) {
  const row = await db
    .prepare(
      `INSERT INTO albums (title, artist_id, year) VALUES (?, ?, ?)
       ON CONFLICT (title, artist_id) DO UPDATE SET year = COALESCE(excluded.year, albums.year)
       RETURNING id, cover_key`,
    )
    .bind(title.trim(), artistId, year)
    .first<{ id: number; cover_key: string | null }>();
  return row!;
}

/**
 * Removes albums/artists that no longer have songs, then deletes cover images
 * from storage that nothing references any more.
 */
export async function cleanupOrphans(db: D1Database, bucket: R2Bucket, candidateCovers: (string | null)[]) {
  const removedAlbums = await db
    .prepare(
      `DELETE FROM albums WHERE NOT EXISTS (SELECT 1 FROM songs WHERE album_id = albums.id)
       RETURNING cover_key`,
    )
    .all<{ cover_key: string | null }>();
  await db
    .prepare(
      `DELETE FROM artists
        WHERE NOT EXISTS (SELECT 1 FROM songs  WHERE artist_id = artists.id)
          AND NOT EXISTS (SELECT 1 FROM albums WHERE artist_id = artists.id)`,
    )
    .run();

  const keys = new Set([...candidateCovers, ...removedAlbums.results.map((r) => r.cover_key)]);
  for (const key of keys) {
    if (!key) continue;
    const used = await db
      .prepare(
        `SELECT EXISTS (SELECT 1 FROM songs WHERE cover_key = ?1)
             OR EXISTS (SELECT 1 FROM albums WHERE cover_key = ?1) AS used`,
      )
      .bind(key)
      .first<number>("used");
    if (!used) await bucket.delete(key);
  }
}
