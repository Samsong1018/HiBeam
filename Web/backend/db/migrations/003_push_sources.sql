-- Adds storage for push sources (POST /api/ingest/:sourceId).
-- Only needed for databases created before these columns were added to schema.sql.
--   push_token_hash   SHA-256 (hex) of the source's token. The token itself is never stored.
--   push_data         the rows from the latest push, a JSON array of flat objects
--   push_received_at  when the server received that push
-- Running it twice fails with "Duplicate column name", which is harmless.
ALTER TABLE sources
  ADD COLUMN push_token_hash  CHAR(64)    NULL AFTER file_data,
  ADD COLUMN push_data        JSON        NULL AFTER push_token_hash,
  ADD COLUMN push_received_at DATETIME(3) NULL AFTER push_data;
