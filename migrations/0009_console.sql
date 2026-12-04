-- Admin console: audit log, account suspension, session details, site controls.

CREATE TABLE audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  at          INTEGER NOT NULL DEFAULT (unixepoch()),
  actor_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor_name  TEXT,                 -- kept even if the account is removed later
  action      TEXT NOT NULL,        -- e.g. auth.login, song.upload, admin.member.suspend
  target_type TEXT,                 -- song | playlist | user | settings | invite | session
  target_id   TEXT,
  detail      TEXT,                 -- short human-readable detail
  ip          TEXT
);
CREATE INDEX idx_audit_at ON audit_log(at DESC);
CREATE INDEX idx_audit_action ON audit_log(action, at DESC);
CREATE INDEX idx_audit_actor ON audit_log(actor_id, at DESC);

ALTER TABLE users ADD COLUMN suspended_at INTEGER;

ALTER TABLE sessions ADD COLUMN last_seen INTEGER;
ALTER TABLE sessions ADD COLUMN ip TEXT;
ALTER TABLE sessions ADD COLUMN user_agent TEXT;

INSERT OR IGNORE INTO app_settings (key, value) VALUES
  ('maintenance', '0'),
  ('maintenance_message', ''),
  ('announcement', ''),
  ('announcement_level', 'info'),
  ('uploads_open', '1'),
  ('max_upload_mb', '100'),
  ('storage_limit_gb', '9.5'),
  ('lyrics_lookup', '1');
