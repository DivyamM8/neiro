-- Single-use invite links that let friends create a (listener) account.
CREATE TABLE invites (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL UNIQUE,         -- SHA-256 of the token in the link; the token itself is never stored
  note       TEXT,                         -- who it's for, e.g. "Rahul"
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at INTEGER NOT NULL,
  used_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  used_at    INTEGER
);

-- Login throttling: failed attempts per username / IP in a sliding window.
CREATE TABLE login_attempts (
  key        TEXT NOT NULL,                -- "u:<username>" or "ip:<address>"
  attempt_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_login_attempts ON login_attempts(key, attempt_at);
