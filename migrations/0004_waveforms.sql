-- Each song's waveform: ~120 loudness values (0–100) computed in the browser at upload time.
ALTER TABLE songs ADD COLUMN waveform TEXT;
