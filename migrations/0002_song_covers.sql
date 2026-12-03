-- Songs can carry their own embedded artwork (singles, or tracks whose art differs from the album's).
ALTER TABLE songs ADD COLUMN cover_key TEXT;
-- Speeds up "is this cover still used?" checks when deleting.
CREATE INDEX idx_songs_cover ON songs(cover_key);
CREATE INDEX idx_albums_cover ON albums(cover_key);
