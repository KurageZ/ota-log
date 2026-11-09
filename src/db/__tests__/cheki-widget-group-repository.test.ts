import { CHEKI_WIDGET_GROUP_SCHEMA_STATEMENTS, LEGACY_CHEKI_WIDGET_GROUP_SCHEMA_STATEMENTS } from '../chekiWidgetGroupSchema';
import Database from 'better-sqlite3';
import { createEmptyChekiWidgetFilterRules } from '../../utils/chekiWidgetGroupPresentation';
import { CURRENT_VERSION, runMigrations } from '../migrations';
import { createAsyncSQLiteAdapter } from './fixtures/sqliteTestAdapter';
import { ChekiWidgetGroupRepository } from '../../repositories/ChekiWidgetGroupRepository';

async function setup() {
  const raw = new Database(':memory:');
  const db = createAsyncSQLiteAdapter(raw);
  await runMigrations(db);
  await db.runAsync(`INSERT INTO artists (id, name, artist_type, is_favorite, created_at) VALUES ('artist-1', 'A', 'person', 0, '2026-01-01T00:00:00.000Z')`);
  await db.runAsync(`INSERT INTO events (id, title, event_type, status, created_at, updated_at) VALUES ('event-1', 'E', 'concert', 'completed', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`);
  await db.runAsync(`INSERT INTO cheki_records (id, event_id, artist_id, date, quantity, created_at, updated_at) VALUES ('record-1', 'event-1', 'artist-1', '2026-08-20', 2, '2026-08-20T00:00:00.000Z', '2026-08-20T00:00:00.000Z')`);
  await db.runAsync(`INSERT INTO cheki_items (id, record_id, sort_order, unit_price, spec, created_at, updated_at) VALUES ('item-1', 'record-1', 0, 0, 'square', '2026-08-20T00:00:00.000Z', '2026-08-20T00:00:00.000Z')`);
  await db.runAsync(`INSERT INTO cheki_items (id, record_id, sort_order, unit_price, spec, is_favorite, created_at, updated_at) VALUES ('item-2', 'record-1', 1, 0, 'square', 1, '2026-08-20T00:00:00.000Z', '2026-08-20T00:00:00.000Z')`);
  await db.runAsync(`INSERT INTO cheki_item_images (id, item_id, side, photo_uri, created_at, updated_at) VALUES ('image-1', 'item-1', 'front', 'file:///one.jpg', '2026-08-20T00:00:00.000Z', '2026-08-20T00:00:00.000Z')`);
  await db.runAsync(`INSERT INTO cheki_item_images (id, item_id, side, photo_uri, created_at, updated_at) VALUES ('image-2', 'item-2', 'front', 'file:///two.jpg', '2026-08-20T00:00:00.000Z', '2026-08-20T00:00:00.000Z')`);
  return { raw, db, repository: new ChekiWidgetGroupRepository(db) };
}

describe('ChekiWidgetGroupRepository', () => {
  test('creates more than six groups, keeps UUIDs across renaming, and cascades deletion without reusing bindings', async () => {
    const { raw, repository } = await setup();
    const slot = await repository.create();
    expect(slot).toBeGreaterThan(6);
    const before = await repository.getEditorState(slot);
    expect(before.id).toMatch(/^[0-9a-f-]{36}$/);
    await repository.save(slot, { name: '新分组', source: { type: 'manual', itemIds: ['item-1'] } });
    expect((await repository.getEditorState(slot)).id).toBe(before.id);
    await repository.delete(slot);
    expect(raw.prepare('SELECT * FROM cheki_widget_group_manual_items WHERE slot = ?').all(slot)).toEqual([]);
    const next = await repository.create();
    expect(next).toBeGreaterThan(slot);
    expect((await repository.getEditorState(next)).id).not.toBe(before.id);
  });

  test('v27 rebuild preserves every group field and child relation while adding stable UUIDs', async () => {
    const { raw, db, repository } = await setup();
    await repository.save(1, { name: '手动迁移', source: { type: 'manual', itemIds: ['item-2', 'item-1'] } });
    await repository.save(2, { name: '筛选迁移', source: { type: 'filter', rules: {
      ...createEmptyChekiWidgetFilterRules(), artistIds: ['artist-1'], eventIds: ['event-1'], specs: ['square'],
      recentCount: 1, date: { preset: 'recent_days', days: 30 },
    } } }, new Date('2026-08-25T00:00:00Z'));
    raw.pragma('foreign_keys = OFF');
    raw.exec(LEGACY_CHEKI_WIDGET_GROUP_SCHEMA_STATEMENTS[0].replace('cheki_widget_groups', 'legacy_groups'));
    const columns = raw.prepare('PRAGMA table_info(legacy_groups)').all().map((row: any) => row.name).join(', ');
    raw.exec(`INSERT INTO legacy_groups (${columns}) SELECT ${columns} FROM cheki_widget_groups`);
    raw.exec('DROP TABLE cheki_widget_groups; ALTER TABLE legacy_groups RENAME TO cheki_widget_groups');
    raw.exec(CHEKI_WIDGET_GROUP_SCHEMA_STATEMENTS[1]);
    raw.pragma('foreign_keys = ON');
    raw.pragma('user_version = 27');
    const before = raw.prepare('SELECT * FROM cheki_widget_groups ORDER BY slot').all();
    await runMigrations(db);
    const after = raw.prepare('SELECT * FROM cheki_widget_groups ORDER BY slot').all() as Array<Record<string, unknown>>;
    expect(after.map(({ id, ...row }) => { expect(id).toEqual(expect.any(String)); return row; })).toEqual(before);
    expect((await repository.getEditorState(1)).source).toEqual({ type: 'manual', itemIds: ['item-2', 'item-1'] });
    expect((await repository.getEditorState(2)).source).toEqual({ type: 'filter', rules: {
      ...createEmptyChekiWidgetFilterRules(), artistIds: ['artist-1'], eventIds: ['event-1'], specs: ['square'],
      recentCount: 1, date: { preset: 'recent_days', days: 30 },
    } });
    expect(raw.pragma('foreign_key_check')).toEqual([]);
    const ids = after.map((row) => row.id);
    await runMigrations(db);
    expect(raw.prepare('SELECT id FROM cheki_widget_groups ORDER BY slot').all().map((row: any) => row.id)).toEqual(ids);
    expect(await repository.create()).toBeGreaterThan(6);
  });

  test('fresh migration creates six unconfigured slots', async () => {
    const { db } = await setup();
    expect(await db.getAllAsync('SELECT slot FROM cheki_widget_groups ORDER BY slot')).toHaveLength(6);
    expect((await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version).toBe(CURRENT_VERSION);
  });

  test('upgrades a representative v22 database and preserves existing cheki data', async () => {
    const { raw, db } = await setup();
    raw.exec(`
      DROP TABLE cheki_widget_group_manual_items;
      DROP TABLE cheki_widget_group_artists;
      DROP TABLE cheki_widget_group_events;
      DROP TABLE cheki_widget_group_specs;
      DROP TABLE cheki_widget_groups;
    `);
    raw.pragma('user_version = 22');

    await runMigrations(db);

    expect(raw.pragma('user_version', { simple: true })).toBe(CURRENT_VERSION);
    expect(raw.prepare('SELECT slot, name, source_type FROM cheki_widget_groups ORDER BY slot').all())
      .toEqual(Array.from({ length: 6 }, (_, index) => ({
        slot: index + 1,
        name: `分组 ${index + 1}`,
        source_type: null,
      })));
    expect(raw.prepare("SELECT photo_uri FROM cheki_item_images WHERE id = 'image-1'").pluck().get())
      .toBe('file:///one.jpg');
  });

  test('upgrades v23 incrementally and preserves every existing group field and relation', async () => {
    const { raw, db, repository } = await setup();
    await repository.save(1, { name: '保留顺序', source: { type: 'manual', itemIds: ['item-2', 'item-1'] } });
    await repository.save(2, { name: '保留筛选', source: { type: 'filter', rules: {
      ...createEmptyChekiWidgetFilterRules(), artistIds: ['artist-1'], eventIds: ['event-1'],
      specs: ['square'], date: { preset: 'custom', startDate: '2026-08-01', endDate: '2026-08-31' },
    } } });
    raw.exec('ALTER TABLE cheki_widget_groups DROP COLUMN recent_days');
    raw.exec('ALTER TABLE cheki_widget_groups DROP COLUMN recent_count');
    raw.pragma('user_version = 23');
    const before = raw.prepare('SELECT * FROM cheki_widget_groups ORDER BY slot').all();
    await runMigrations(db);
    expect(raw.pragma('user_version', { simple: true })).toBe(CURRENT_VERSION);
    const after = raw.prepare('SELECT * FROM cheki_widget_groups ORDER BY slot').all() as Record<string, unknown>[];
    expect(after.map(({ recent_days, recent_count, ...row }) => {
      expect(recent_days).toBeNull(); expect(recent_count).toBeNull(); return row;
    })).toEqual(before);
    expect((await repository.getEditorState(1)).resolvedItems.map((item) => item.id)).toEqual(['item-2', 'item-1']);
    expect((await repository.getEditorState(2)).source).toEqual({ type: 'filter', rules: {
      ...createEmptyChekiWidgetFilterRules(), artistIds: ['artist-1'], eventIds: ['event-1'],
      specs: ['square'], date: { preset: 'custom', startDate: '2026-08-01', endDate: '2026-08-31' },
    } });
  });

  test.each([22, 23])('resumes v%s with recent columns already present without losing data', async (version) => {
    const { raw, db, repository } = await setup();
    await repository.save(1, { name: '保留手动', source: { type: 'manual', itemIds: ['item-2', 'item-1'] } });
    raw.exec('UPDATE cheki_widget_groups SET recent_days = 30, recent_count = 12 WHERE slot = 2');
    raw.pragma(`user_version = ${version}`);
    const before = raw.prepare('SELECT * FROM cheki_widget_groups ORDER BY slot').all();

    await runMigrations(db);
    await runMigrations(db);

    expect(raw.pragma('user_version', { simple: true })).toBe(CURRENT_VERSION);
    expect(raw.prepare('SELECT * FROM cheki_widget_groups ORDER BY slot').all()).toEqual(before);
    expect((await repository.getEditorState(1)).resolvedItems.map((item) => item.id)).toEqual(['item-2', 'item-1']);
  });

  test('resumes v23 after only recent_days was added', async () => {
    const { raw, db } = await setup();
    raw.exec('ALTER TABLE cheki_widget_groups DROP COLUMN recent_count');
    raw.exec('UPDATE cheki_widget_groups SET recent_days = 30 WHERE slot = 1');
    raw.pragma('user_version = 23');

    await runMigrations(db);

    expect(raw.pragma('user_version', { simple: true })).toBe(CURRENT_VERSION);
    expect(await db.getFirstAsync('SELECT recent_days, recent_count FROM cheki_widget_groups WHERE slot = 1'))
      .toEqual({ recent_days: 30, recent_count: null });
    expect(() => raw.exec('UPDATE cheki_widget_groups SET recent_count = 49 WHERE slot = 1')).toThrow();
  });

  test('an unconstrained filter previews and persists the latest 48 photos and stays configured after references are removed', async () => {
    const { db, repository } = await setup();
    // All items share a record: count individual photos, excluding back-only items.
    await db.runAsync("UPDATE cheki_records SET quantity = 52 WHERE id = 'record-1'");
    for (let index = 3; index <= 52; index++) {
      await db.runAsync("INSERT INTO cheki_items (id, record_id, sort_order, unit_price, spec, created_at, updated_at) VALUES (?, 'record-1', ?, 0, 'square', '2026-08-20', '2026-08-20')", [`item-${index}`, index - 1]);
      await db.runAsync("INSERT INTO cheki_item_images (id, item_id, side, photo_uri, created_at, updated_at) VALUES (?, ?, ?, 'file:///photo.jpg', '2026-08-20', '2026-08-20')", [`image-${index}`, `item-${index}`, index === 3 ? 'back' : 'front']);
    }
    const source = { type: 'filter' as const, rules: createEmptyChekiWidgetFilterRules() };
    const preview = await repository.previewSource(1, source);
    expect(preview).toHaveLength(48);
    expect(preview[0].id).toBe('item-1');
    expect(preview[47].id).toBe('item-49');
    await repository.save(1, { name: '默认展示', source });
    expect((await repository.resolveForWidget())[0]).toEqual(expect.objectContaining({ state: 'content', items: preview }));
    expect((await repository.getEditorState(1)).source).toEqual(source);
    await repository.save(2, { name: '艺人展示', source: { type: 'filter', rules: { ...source.rules, artistIds: ['artist-1'] } } });
    await db.runAsync("DELETE FROM artists WHERE id = 'artist-1'");
    expect((await repository.resolveForWidget())[1].state).toBe('content');
    expect((await repository.getEditorState(2)).source).toEqual(source);
  });

  test('recent count works alone, filters before limiting, updates membership, and resets cleanly', async () => {
    const { db, repository } = await setup();
    const source = { type: 'filter' as const, rules: { ...createEmptyChekiWidgetFilterRules(), recentCount: 1 } };
    await repository.save(1, { name: '最新一张', source });
    expect((await repository.getEditorState(1)).source).toEqual(source);
    expect((await repository.resolveForWidget())[0].items.map((item) => item.id)).toEqual(['item-1']);
    const favorite = await repository.previewSource(1, { type: 'filter', rules: { ...source.rules, favoriteOnly: true } });
    expect(favorite.map((item) => item.id)).toEqual(['item-2']);
    await db.runAsync("DELETE FROM cheki_item_images WHERE item_id = 'item-1'");
    expect((await repository.resolveForWidget())[0].items.map((item) => item.id)).toEqual(['item-2']);
    await repository.reset(1);
    expect(await db.getFirstAsync('SELECT recent_days, recent_count FROM cheki_widget_groups WHERE slot = 1'))
      .toEqual({ recent_days: null, recent_count: null });
  });

  test('recent days includes both calendar boundaries, crosses months, excludes future dates, and rolls forward', async () => {
    const { db, repository } = await setup();
    const now = new Date(2026, 8, 1, 23, 59);
    // One record can contain multiple items; the undated record falls back to its creation date.
    await db.runAsync("UPDATE cheki_records SET date = '2026-08-31' WHERE id = 'record-1'");
    for (const [id, date, created] of [
      ['today', null, '2026-09-01T12:00:00.000Z'],
      ['old', '2026-08-30', '2026-09-01T13:00:00.000Z'],
      ['future', '2026-09-02', '2026-09-01T14:00:00.000Z'],
    ]) {
      await db.runAsync('INSERT INTO cheki_records (id, artist_id, date, quantity, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)', [id, 'artist-1', date, created, created]);
      await db.runAsync("INSERT INTO cheki_items (id, record_id, sort_order, unit_price, spec, created_at, updated_at) VALUES (?, ?, 0, 0, 'square', ?, ?)", [id, id, created, created]);
      await db.runAsync("INSERT INTO cheki_item_images (id, item_id, side, photo_uri, created_at, updated_at) VALUES (?, ?, 'front', ?, ?, ?)", [id, id, `file:///${id}.jpg`, created, created]);
    }
    const source = { type: 'filter' as const, rules: { ...createEmptyChekiWidgetFilterRules(), date: { preset: 'recent_days' as const, days: 2 } } };
    await repository.save(1, { name: '近两天', source }, now);
    expect((await repository.getEditorState(1, now)).source).toEqual(source);
    expect((await repository.getEditorState(1, now)).resolvedItems.map((item) => item.id)).toEqual(['today', 'item-1', 'item-2']);
    const limited = await repository.previewSource(1, { type: 'filter', rules: { ...source.rules, recentCount: 2 } }, now);
    expect(limited.map((item) => item.id)).toEqual(['today', 'item-1']);
    const tomorrow = new Date(2026, 8, 2, 0, 1);
    expect((await repository.resolveForWidget(tomorrow))[0].items.map((item) => item.id)).toEqual(['future', 'today']);
    expect((await repository.previewSource(1, { type: 'filter', rules: { ...source.rules, date: { preset: 'recent_days', days: 1 } } }, now)).map((item) => item.id)).toEqual(['today']);
  });

  test.each([0, -1, 1.5, 49])('rejects invalid recent count %s', async (recentCount) => {
    const { repository } = await setup();
    await expect(repository.save(1, { name: '无效数量', source: { type: 'filter', rules: { ...createEmptyChekiWidgetFilterRules(), recentCount } } })).rejects.toThrow('展示数量');
  });

  test.each([0, -1, 1.5, 36501])('rejects invalid recent days %s', async (days) => {
    const { repository } = await setup();
    await expect(repository.save(1, { name: '无效日期', source: { type: 'filter', rules: { ...createEmptyChekiWidgetFilterRules(), date: { preset: 'recent_days', days } } } })).rejects.toThrow('最近天数');
  });

  test('manual groups preserve order and only resolve front images', async () => {
    const { repository } = await setup();
    await repository.save(1, { name: '精选', source: { type: 'manual', itemIds: ['item-2', 'item-1'] } }, new Date('2026-08-21T00:00:00.000Z'));
    const state = await repository.getEditorState(1);
    expect(state.resolvedItems.map((item) => item.id)).toEqual(['item-2', 'item-1']);
    expect((await repository.listSummaries())[0].displayCount).toBe(2);
  });

  test('passes five-inch specs to manual candidates and both preview sources without changing order', async () => {
    const { db, repository } = await setup();
    await db.runAsync("UPDATE cheki_items SET spec = 'five_inch_portrait' WHERE id = 'item-1'");
    const manual = await repository.previewSource(1, { type: 'manual', itemIds: ['item-2', 'item-1'] });
    expect(manual.map(({ id, spec }) => ({ id, spec }))).toEqual([
      { id: 'item-2', spec: 'square' }, { id: 'item-1', spec: 'five_inch_portrait' },
    ]);
    expect(await repository.listManualCandidates()).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'item-1', spec: 'five_inch_portrait' }),
    ]));
    const filtered = await repository.previewSource(1, { type: 'filter', rules: {
      artistIds: [], eventIds: [], favoriteOnly: false, recentCount: null, date: null, specs: ['five_inch_portrait'],
    } });
    expect(filtered).toEqual([expect.objectContaining({ id: 'item-1', spec: 'five_inch_portrait' })]);
  });

  test('filter conditions use AND across categories and OR within a category', async () => {
    const { repository } = await setup();
    await repository.save(2, { name: '收藏', source: { type: 'filter', rules: { artistIds: ['artist-1'], eventIds: ['event-1'], favoriteOnly: true, recentCount: null, date: null, specs: ['square'] } } }, new Date('2026-08-21T00:00:00.000Z'));
    const resolved = await repository.resolveForWidget(new Date('2026-08-21T00:00:00.000Z'));
    expect(resolved[1].items.map((item) => item.id)).toEqual(['item-2']);
  });

  test('allows renaming an existing filter after its current results become empty', async () => {
    const { db, repository } = await setup();
    const source = { type: 'filter' as const, rules: { artistIds: [], eventIds: [], favoriteOnly: true, recentCount: null, date: null, specs: [] } };
    await repository.save(1, { name: '收藏', source }, new Date('2026-08-21T00:05:00.000Z'));
    await db.runAsync("UPDATE cheki_items SET is_favorite = 0 WHERE id = 'item-2'");

    await expect(repository.save(1, { name: '旧收藏', source }, new Date('2026-08-21T00:35:00.000Z'))).resolves.toBeUndefined();
    const resolved = (await repository.resolveForWidget(new Date('2026-08-21T00:35:00.000Z')))[0];
    expect(resolved.name).toBe('旧收藏');
    expect(resolved.state).toBe('no_match');
  });

  test('preserves the rotation anchor unless the final ordered collection changes', async () => {
    const { db, repository } = await setup();
    await repository.save(1, { name: '精选', source: { type: 'manual', itemIds: ['item-1', 'item-2'] } }, new Date('2026-08-21T00:17:00.000Z'));
    const initial = await db.getFirstAsync<{ rotation_anchor_at: string; collection_fingerprint: string }>(
      'SELECT rotation_anchor_at, collection_fingerprint FROM cheki_widget_groups WHERE slot = 1',
    );

    await repository.save(1, { name: '精选改名', source: { type: 'manual', itemIds: ['item-1', 'item-2'] } }, new Date('2026-08-21T00:47:00.000Z'));
    const renamed = await db.getFirstAsync<{ rotation_anchor_at: string; collection_fingerprint: string }>(
      'SELECT rotation_anchor_at, collection_fingerprint FROM cheki_widget_groups WHERE slot = 1',
    );
    expect(renamed).toEqual(initial);

    await repository.save(1, { name: '精选改名', source: { type: 'manual', itemIds: ['item-2', 'item-1'] } }, new Date('2026-08-21T01:05:00.000Z'));
    const reordered = await db.getFirstAsync<{ rotation_anchor_at: string; collection_fingerprint: string }>(
      'SELECT rotation_anchor_at, collection_fingerprint FROM cheki_widget_groups WHERE slot = 1',
    );
    expect(reordered?.rotation_anchor_at).toBe('2026-08-21T01:00:00.000Z');
    expect(reordered?.collection_fingerprint).not.toBe(initial?.collection_fingerprint);
  });

  test('distinguishes unavailable manual groups from filters with no matches', async () => {
    const { db, repository } = await setup();
    await repository.save(1, { name: '手动', source: { type: 'manual', itemIds: ['item-1'] } });
    await repository.save(2, { name: '收藏', source: { type: 'filter', rules: { artistIds: [], eventIds: [], favoriteOnly: true, recentCount: null, date: null, specs: [] } } });
    await db.runAsync("DELETE FROM cheki_item_images WHERE item_id = 'item-1'");
    await db.runAsync("UPDATE cheki_items SET is_favorite = 0 WHERE id = 'item-2'");

    const resolved = await repository.resolveForWidget();
    expect(resolved[0].state).toBe('unavailable');
    expect(resolved[1].state).toBe('no_match');
  });

  test('previews unsaved filter rules without persisting them', async () => {
    const { repository } = await setup();
    const items = await repository.previewSource(1, {
      type: 'filter',
      rules: {
        artistIds: [],
        eventIds: [],
        favoriteOnly: true, recentCount: null,
        date: null,
        specs: [],
      },
    }, new Date('2026-08-21T00:00:00.000Z'));

    expect(items.map((item) => item.id)).toEqual(['item-2']);
    expect((await repository.getEditorState(1)).source).toBeNull();
  });

  test('rejects duplicate names and filters with no available photos', async () => {
    const { repository } = await setup();
    await expect(repository.save(1, { name: '分组 2', source: { type: 'manual', itemIds: ['item-1'] } })).rejects.toThrow('分组名称不能重复');
    await expect(repository.save(1, { name: '无结果', source: { type: 'filter', rules: { artistIds: ['missing'], eventIds: [], favoriteOnly: false, recentCount: null, date: null, specs: [] } } })).rejects.toThrow('至少需要 1 张');
  });
});
