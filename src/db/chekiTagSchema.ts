export const CHEKI_TAG_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS cheki_tags (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 40),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS cheki_item_tags (
    tag_id TEXT NOT NULL REFERENCES cheki_tags(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL REFERENCES cheki_items(id) ON DELETE CASCADE,
    PRIMARY KEY (tag_id, item_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cheki_item_tags_item ON cheki_item_tags(item_id)`,
];
