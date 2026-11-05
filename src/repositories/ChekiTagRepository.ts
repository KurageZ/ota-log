import type { SQLiteDatabase } from 'expo-sqlite';
import { generateId } from '../utils/uuid';

export interface ChekiTag {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}
export interface ChekiTagEntry { tag_id: string; item_id: string }

export class ChekiTagRepository {
  constructor(private readonly db: SQLiteDatabase) {}

  list(): Promise<ChekiTag[]> {
    return this.db.getAllAsync('SELECT * FROM cheki_tags ORDER BY name COLLATE NOCASE, id');
  }
  entries(): Promise<ChekiTagEntry[]> {
    return this.db.getAllAsync('SELECT * FROM cheki_item_tags');
  }
  findByItemId(itemId: string): Promise<ChekiTag[]> {
    return this.db.getAllAsync(`SELECT t.* FROM cheki_tags t JOIN cheki_item_tags e ON e.tag_id = t.id
      WHERE e.item_id = ? ORDER BY t.name COLLATE NOCASE, t.id`, [itemId]);
  }
  async save(id: string | null, name: string): Promise<string> {
    name = name.trim();
    if (!name || name.length > 40) throw new Error('标签名称需要为 1–40 个字符');
    const tagId = id ?? generateId();
    const now = new Date().toISOString();
    if (id) await this.db.runAsync('UPDATE cheki_tags SET name = ?, updated_at = ? WHERE id = ?', [name, now, id]);
    else await this.db.runAsync('INSERT INTO cheki_tags (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [tagId, name, now, now]);
    return tagId;
  }
  async delete(id: string): Promise<void> {
    await this.db.runAsync('DELETE FROM cheki_tags WHERE id = ?', [id]);
  }
  async changeItems(itemIds: string[], tagIds: string[], action: 'add' | 'remove'): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      for (const itemId of new Set(itemIds)) for (const tagId of new Set(tagIds)) {
        if (action === 'add') await this.db.runAsync('INSERT OR IGNORE INTO cheki_item_tags (tag_id, item_id) VALUES (?, ?)', [tagId, itemId]);
        else await this.db.runAsync('DELETE FROM cheki_item_tags WHERE tag_id = ? AND item_id = ?', [tagId, itemId]);
      }
    });
  }
}
