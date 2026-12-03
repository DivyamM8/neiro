-- Core schema for the music platform.

CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name  TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  created_at    INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE sessions (
  id         TEXT PRIMARY KEY,           -- random token (stored hashed)
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE artists (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  name      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  image_key TEXT
);

CREATE TABLE albums (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  title     TEXT NOT NULL COLLATE NOCASE,
  artist_id INTEGER REFERENCES artists(id) ON DELETE SET NULL,
  year      INTEGER,
  cover_key TEXT,
  UNIQUE (title, artist_id)
);
CREATE INDEX idx_albums_artist ON albums(artist_id);

CREATE TABLE songs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT NOT NULL,
  artist_id  INTEGER REFERENCES artists(id) ON DELETE SET NULL,
  album_id   INTEGER REFERENCES albums(id) ON DELETE SET NULL,
  genre      TEXT,
  track_no   INTEGER,
  duration   REAL,                       -- seconds
  file_key   TEXT NOT NULL UNIQUE,       -- R2 object key
  file_size  INTEGER NOT NULL,
  mime_type  TEXT NOT NULL,
  lyrics     TEXT,                       -- plain or LRC (time-synced)
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_songs_artist ON songs(artist_id);
CREATE INDEX idx_songs_album  ON songs(album_id);
CREATE INDEX idx_songs_genre  ON songs(genre);

CREATE TABLE playlists (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  description TEXT,
  cover_key   TEXT,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_playlists_user ON playlists(user_id);

CREATE TABLE playlist_songs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  song_id     INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  position    REAL NOT NULL,             -- fractional, so reordering touches one row
  added_at    INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_playlist_songs ON playlist_songs(playlist_id, position);

CREATE TABLE likes (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  song_id    INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, song_id)
);

CREATE TABLE play_history (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  song_id   INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  played_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_history_user ON play_history(user_id, played_at DESC);
