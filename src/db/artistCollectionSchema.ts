export const ARTIST_COLLECTION_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS artist_collections (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 40),
    auto_include_members INTEGER NOT NULL DEFAULT 1 CHECK (auto_include_members IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS artist_collection_artists (
    collection_id TEXT NOT NULL REFERENCES artist_collections(id) ON DELETE CASCADE,
    artist_id TEXT NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
    PRIMARY KEY (collection_id, artist_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_artist_collection_artist ON artist_collection_artists(artist_id)`,
];
