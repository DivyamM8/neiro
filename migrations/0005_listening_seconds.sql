-- Actual seconds listened for each play (pauses and skipped parts excluded).
-- NULL for plays recorded before this existed; stats fall back to the song length for those.
ALTER TABLE play_history ADD COLUMN seconds REAL;
