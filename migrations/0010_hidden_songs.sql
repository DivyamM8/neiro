-- Hide a song from members without deleting it (admin console → Songs → Hide).
ALTER TABLE songs ADD COLUMN hidden_at INTEGER;
CREATE INDEX idx_songs_hidden ON songs (hidden_at);

-- Everything members see reads from this view, so hidden songs vanish everywhere at once.
-- NOTE: "SELECT *" is fixed when the view is created. A later migration that adds a
-- column to songs must DROP and re-CREATE this view to include it.
CREATE VIEW visible_songs AS SELECT * FROM songs WHERE hidden_at IS NULL;
