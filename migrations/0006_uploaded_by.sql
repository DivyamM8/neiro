-- Everyone can upload to the shared library; remember who added each song
-- (they, and the admin, may edit or delete it). Songs stay if the account is removed.
ALTER TABLE songs ADD COLUMN uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
UPDATE songs SET uploaded_by = (SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1) WHERE uploaded_by IS NULL;
CREATE INDEX idx_songs_uploaded_by ON songs(uploaded_by);
