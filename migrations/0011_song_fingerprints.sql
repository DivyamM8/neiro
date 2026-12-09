-- SHA-256 of the audio file, computed in the browser before uploading, so the same
-- file is never stored twice. NULL for songs that haven't been fingerprinted yet.
ALTER TABLE songs ADD COLUMN content_hash TEXT;
CREATE UNIQUE INDEX idx_songs_content_hash ON songs (content_hash) WHERE content_hash IS NOT NULL;

-- visible_songs is "SELECT *" frozen at creation time: re-create it so it includes the new column.
DROP VIEW visible_songs;
CREATE VIEW visible_songs AS SELECT * FROM songs WHERE hidden_at IS NULL;
