import Database from 'better-sqlite3';
import { CURRENT_VERSION, runMigrations } from '../migrations';
import { createAsyncSQLiteAdapter } from './fixtures/sqliteTestAdapter';
import { ChekiTagRepository } from '../../repositories/ChekiTagRepository';
import { ChekiRecordRepository } from '../../repositories/ChekiRecordRepository';
let mockId = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `00000000-0000-4000-8000-${String(++mockId).padStart(12, '0')}` }));

describe('cheki tags', () => {
  let raw: Database.Database;
  let db: ReturnType<typeof createAsyncSQLiteAdapter>;
  let tags: ChekiTagRepository;
  let records: ChekiRecordRepository;
  beforeEach(async () => {
    raw = new Database(':memory:'); db = createAsyncSQLiteAdapter(raw);
    await runMigrations(db); tags = new ChekiTagRepository(db); records = new ChekiRecordRepository(db);
  });
  afterEach(() => raw.close());

  test('v25 upgrade preserves records, items and images and adds empty tag tables', async () => {
    const record = await records.createRecord({ quantity: 2, date: '2026-11-03' });
    const item = (await records.findRecordById(record.id))!.items[0];
    await records.addOrReplaceItemImage(item.id, 'front', 'file:///front.jpg');
    const before = await records.findRecordById(record.id);
    raw.exec('ALTER TABLE artist_collections DROP COLUMN auto_include_members; DROP TABLE cheki_item_tags; DROP TABLE cheki_tags; PRAGMA user_version = 25;');
    await runMigrations(db);
    expect(raw.pragma('user_version', { simple: true })).toBe(CURRENT_VERSION);
    expect(await records.findRecordById(record.id)).toEqual(before);
    expect(await tags.list()).toEqual([]); expect(await tags.entries()).toEqual([]);
    expect(raw.pragma('foreign_key_check')).toEqual([]);
  });

  test('validates names, permits same names, and batch edits preserve unrelated tags', async () => {
    await expect(tags.save(null, ' ')).rejects.toThrow('标签名称');
    await expect(tags.save(null, 'a'.repeat(41))).rejects.toThrow('标签名称');
    const a = await tags.save(null, ' A '); const b = await tags.save(null, 'A');
    const record = await records.createRecord({ quantity: 2 });
    const [one, two] = (await records.findRecordById(record.id))!.items;
    await tags.changeItems([one.id, two.id], [a], 'add');
    await tags.changeItems([one.id, one.id], [b, b], 'add');
    await tags.changeItems([one.id], [a], 'remove');
    expect((await tags.findByItemId(one.id)).map((tag) => tag.id)).toEqual([b]);
    expect((await tags.findByItemId(two.id)).map((tag) => tag.id)).toEqual([a]);
    await tags.save(b, '改名'); expect((await tags.findByItemId(one.id))[0].name).toBe('改名');
    await tags.delete(a); expect(await records.findItemById(two.id)).not.toBeNull();
    await records.deleteItem(one.id); expect(await tags.entries()).toEqual([]);
  });

  test('batch editor saves tags and fields atomically, preserving unrelated items and tags', async () => {
    const record = await records.createRecord({ quantity: 2, date: '2026-11-01' });
    const [one, two] = (await records.findRecordById(record.id))!.items;
    const a = await tags.save(null, 'A'), b = await tags.save(null, 'B');
    await tags.changeItems([one.id, two.id], [a], 'add');
    await records.updateItems([one.id], { notes: 'new', record: { date: '2026-11-04' }, tags: { ids: [b], action: 'add' } });
    expect((await tags.findByItemId(one.id)).map((tag) => tag.id)).toEqual([a, b]);
    expect((await tags.findByItemId(two.id)).map((tag) => tag.id)).toEqual([a]);
    expect((await records.findItemById(one.id))!.notes).toBe('new');
    expect((await records.findItemById(one.id))!.record_id).not.toBe(record.id);
    await records.updateItems([one.id], { tags: { ids: [a], action: 'remove' } });
    expect((await tags.findByItemId(one.id)).map((tag) => tag.id)).toEqual([b]);
    const before = await records.findRecords();
    await expect(records.updateItems([one.id, two.id], {
      notes: 'should rollback', record: { date: '2026-11-05' }, tags: { ids: [a, 'missing'], action: 'add' },
    })).rejects.toMatchObject({ code: 'SQLITE_CONSTRAINT_FOREIGNKEY' });
    expect(await records.findRecords()).toEqual(before);
    expect((await tags.findByItemId(one.id)).map((tag) => tag.id)).toEqual([b]);
  });

  test('OR tags and AND item predicates match the same item; record results include complete records', async () => {
    const record = await records.createRecord({ quantity: 3 });
    const [one, two, three] = (await records.findRecordById(record.id))!.items;
    const a = await tags.save(null, 'A'); const b = await tags.save(null, 'B');
    await tags.changeItems([one.id], [a], 'add'); await tags.changeItems([two.id], [b], 'add');
    await records.addOrReplaceItemImage(one.id, 'front', 'file:///front.jpg');
    await records.addOrReplaceItemImage(one.id, 'back', 'file:///back.jpg');
    await records.addOrReplaceItemImage(two.id, 'front', 'file:///two.jpg');
    await records.setItemFavorite(two.id, true);
    expect((await records.findBrowseItems({ tagIds: [a, b] })).map((item) => item.id).sort()).toEqual([one.id, two.id].sort());
    expect(await records.findBrowseItems({ tagIds: [a], isFavorite: true })).toEqual([]);
    expect((await records.findRecords({ tagIds: [a] }))[0].items).toHaveLength(3);
    expect(await records.findRecords({ tagIds: ['missing'] })).toEqual([]);
    await tags.changeItems([three.id], [b], 'add');
    expect((await records.findRecords({ tagIds: [b] }))[0].quantity).toBe(3);
  });

  test('atomic item edits and record splitting preserve labels and image sides', async () => {
    const record = await records.createRecord({ quantity: 2, date: '2026-11-01' });
    const [one] = (await records.findRecordById(record.id))!.items;
    const a = await tags.save(null, 'A');
    await records.updateItemWithImages(one.id, { tagIds: [a], images: { front: 'file:///front.jpg', back: 'file:///back.jpg' } });
    await records.updateItems([one.id], { record: { date: '2026-11-03' } });
    expect((await tags.findByItemId(one.id)).map((tag) => tag.id)).toEqual([a]);
    expect((await records.findItemById(one.id))!.record_id).not.toBe(record.id);
    expect((await records.findItemById(one.id))!.images).toHaveLength(2);
    expect(raw.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(raw.prepare('PRAGMA foreign_key_list(cheki_item_tags)').all()).toHaveLength(2);
    await expect(records.updateItemWithImages(one.id, { tagIds: ['missing'], notes: 'bad' })).rejects.toMatchObject({ code: 'SQLITE_CONSTRAINT_FOREIGNKEY' });
    expect((await tags.findByItemId(one.id)).map((tag) => tag.id)).toEqual([a]);
    expect((await records.findItemById(one.id))!.notes).toBeNull();
    await records.updateItemWithImages(one.id, { tagIds: [] });
    expect(await tags.findByItemId(one.id)).toEqual([]);
  });
});
