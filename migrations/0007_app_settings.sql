-- Simple key/value settings the admin can change from the app.
CREATE TABLE app_settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
-- Anyone can create an account until the admin switches this off.
INSERT INTO app_settings (key, value) VALUES ('signups_open', '1');
