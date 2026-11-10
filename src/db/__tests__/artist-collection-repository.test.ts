import { findOrphanArtistIds } from '../maintenance';
import Database from 'better-sqlite3';
import { CURRENT_VERSION, runMigrations } from '../migrations';
import { createAsyncSQLiteAdapter } from './fixtures/sqliteTestAdapter';
import { ArtistCollectionRepository } from '../../repositories/ArtistCollectionRepository';
import { ChekiTagRepository } from '../../repositories/ChekiTagRepository';
import { EventRepository } from '../../repositories/EventRepository';
import { createPresetStatsRange, createCustomStatsRange } from '../../utils/statsDateRange';

let mockId = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `00000000-0000-4000-8000-${String(++mockId).padStart(12, '0')}` }));

describe('artist collections', () => {
  let raw: Database.Database;
  let repo: ArtistCollectionRepository;
  let db: ReturnType<typeof createAsyncSQLiteAdapter>;
  beforeEach(async () => {
    raw = new Database(':memory:');
    db = createAsyncSQLiteAdapter(raw);
    await runMigrations(db);
    repo = new ArtistCollectionRepository(db);
    for (const [id, type] of [['g1', 'group'], ['g2', 'group'], ['p', 'person'], ['former', 'person'], ['future', 'person'], ['unset', null]]) {
      raw.prepare('INSERT INTO artists(id,name,artist_type,created_at) VALUES (?,?,?,?)').run(id, id, type, '2026-01-01');
    }
    for (const [id, person, group, start, end] of [
      ['m1', 'p', 'g1', '2026-01-01', '2026-10-21'],
      ['m2', 'p', 'g2', null, null],
      ['m3', 'former', 'g1', null, '2026-10-20'],
      ['m4', 'future', 'g1', '2026-10-22', null],
    ]) raw.prepare('INSERT INTO artist_group_memberships(id,person_artist_id,group_artist_id,start_date,end_date,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(id, person, group, start, end, '2026-01-01', '2026-01-01');
  });
  afterEach(() => raw.close());

  test('lists both tag kinds for the profile total, including empty and same-name tags', async () => {
    const chekiTags = new ChekiTagRepository(db);
    expect(await repo.list()).toHaveLength(0);
    expect(await chekiTags.list()).toHaveLength(0);
    await repo.save(null, '收藏', ['g1', 'p']);
    await repo.save(null, '空标签', []);
    const chekiTagId = await chekiTags.save(null, '收藏');
    const [artistLabels, chekiLabels] = await Promise.all([repo.list(), chekiTags.list()]);
    expect(artistLabels).toHaveLength(2);
    expect(chekiLabels).toHaveLength(1);
    expect(artistLabels.length + chekiLabels.length).toBe(3);
    await chekiTags.delete(chekiTagId);
    expect(await chekiTags.list()).toHaveLength(0);
    expect(await repo.list()).toHaveLength(2);
  });

  test('v24 upgrade adds collections without changing artists or memberships', async () => {
    const before = raw.prepare('SELECT * FROM artists ORDER BY id').all();
    raw.exec('DROP TABLE artist_collection_artists; DROP TABLE artist_collections; PRAGMA user_version = 24;');
    await runMigrations(db);
    expect(raw.pragma('user_version', { simple: true })).toBe(CURRENT_VERSION);
    expect(await repo.list()).toEqual([]);
    expect(raw.prepare('SELECT * FROM artists ORDER BY id').all()).toEqual(before);
    expect(raw.prepare('SELECT * FROM artist_group_memberships').all()).toHaveLength(4);
    expect(raw.pragma('foreign_key_check')).toEqual([]);
  });

  test('v26 upgrade preserves collections and defaults automatic inclusion to enabled', async () => {
    const id = await repo.save(null, '旧标签', ['g1']);
    raw.exec('ALTER TABLE artist_collections DROP COLUMN auto_include_members; PRAGMA user_version = 26;');
    await runMigrations(db);
    expect(await repo.get(id)).toMatchObject({ name: '旧标签', auto_include_members: 1 });
    expect((await repo.resolveArtists(id, '2026-10-21')).map((artist) => artist.id)).toEqual(['g1', 'p']);
    expect(raw.pragma('user_version', { simple: true })).toBe(CURRENT_VERSION);
  });

  test('automatic inclusion can be disabled, persists across membership edits, and can be re-enabled', async () => {
    const id = await repo.save(null, '手动标签', ['g1'], false);
    expect((await repo.resolveArtists(id, '2026-10-21')).map((artist) => artist.id)).toEqual(['g1']);
    expect(await repo.findByArtistId('p', '2026-10-21')).toEqual([]);
    await repo.save(id, '改名', ['g1', 'p']);
    expect(await repo.get(id)).toMatchObject({ auto_include_members: 0 });
    expect((await repo.resolveArtists(id, '2026-10-21')).find((artist) => artist.id === 'p')).toMatchObject({ manual: 1, sourceNames: [] });
    expect(await repo.findByArtistId('p', '2026-10-21')).toHaveLength(1);
    await repo.save(id, '改名', ['g1'], true);
    expect((await repo.resolveArtists(id, '2026-10-21')).map((artist) => artist.id)).toEqual(['g1', 'p']);
    expect(await repo.findByArtistId('p', '2026-10-21')).toHaveLength(1);
  });

  test('expands only current memberships, deduplicates concurrent groups, and preserves manual entries', async () => {
    const id = await repo.save(null, '事务所', ['g1', 'g2', 'p', 'unset', 'g1']);
    let artists = await repo.resolveArtists(id, '2026-10-21');
    expect(artists.map((artist) => artist.id).sort()).toEqual(['g1', 'g2', 'p', 'unset']);
    expect(artists.find((artist) => artist.id === 'p')).toMatchObject({ manual: 1, sourceNames: ['g1', 'g2'] });
    await repo.save(id, '事务所改名', ['g1']);
    artists = await repo.resolveArtists(id, '2026-10-22');
    expect(artists.map((artist) => artist.id).sort()).toEqual(['future', 'g1']);
    await repo.save(id, '事务所改名', ['g1', 'p']);
    expect((await repo.resolveArtists(id, '2026-10-22')).find((artist) => artist.id === 'p')).toMatchObject({ manual: 1, sourceNames: [] });
    await repo.save(id, '事务所改名', ['p']);
    expect((await repo.resolveArtists(id, '2026-10-22')).map((artist) => artist.id)).toEqual(['p']);
  });

  test('lists direct selections before automatic members, preserving name order within each section', async () => {
    const id = await repo.save(null, '排序', ['g1', 'unset']);
    expect((await repo.resolveArtists(id, '2026-10-22')).map((artist) => artist.id))
      .toEqual(['g1', 'unset', 'future']);
    await repo.save(id, '排序', ['g1', 'unset', 'future']);
    const artists = await repo.resolveArtists(id, '2026-10-22');
    expect(artists.map((artist) => artist.id)).toEqual(['future', 'g1', 'unset']);
    expect(artists[0]).toMatchObject({ manual: 1, sourceNames: ['g1'] });
  });

  test('orphan cleanup retains collected artists and their related members', async () => {
    await repo.save(null, '保留', ['g1']);
    const orphanIds = await findOrphanArtistIds(db);
    expect(orphanIds).not.toContain('g1');
    expect(orphanIds).not.toContain('p');
    expect(orphanIds).toContain('unset');
  });

  test('artist details list each joined collection once through manual or current membership', async () => {
    const automatic = await repo.save(null, '自动', ['g1', 'g2', 'p']);
    const groupOnly = await repo.save(null, '团体', ['g1']);
    const direct = await repo.save(null, '手动', ['p']);
    await repo.save(null, '无关', ['unset']);
    expect((await repo.findByArtistId('p', '2026-10-21')).map((row) => row.id).sort())
      .toEqual([automatic, groupOnly, direct].sort());
    expect((await repo.findByArtistId('p', '2026-10-22')).map((row) => row.id).sort())
      .toEqual([automatic, direct].sort());
    expect(await repo.findByArtistId('former', '2026-10-21')).toEqual([]);
    expect(await repo.findByArtistId('future', '2026-10-21')).toEqual([]);
  });

  test('sets one artist’s manual tags without changing other members or automatic inclusion', async () => {
    const automatic = await repo.save(null, '自动', ['g1', 'p']);
    const manual = await repo.save(null, '手动', ['unset'], false);
    await repo.setForArtist('p', [manual, manual]);
    expect(await repo.entries()).toEqual(expect.arrayContaining([
      { collection_id: automatic, artist_id: 'g1' },
      { collection_id: manual, artist_id: 'unset' },
      { collection_id: manual, artist_id: 'p' },
    ]));
    expect((await repo.entries()).filter((entry) => entry.artist_id === 'p')).toEqual([{ collection_id: manual, artist_id: 'p' }]);
    expect(await repo.get(manual)).toMatchObject({ auto_include_members: 0 });
    expect((await repo.resolveArtists(automatic, '2026-10-21')).find((artist) => artist.id === 'p')).toMatchObject({ manual: 0 });
    await expect(repo.setForArtist('p', ['missing'])).rejects.toMatchObject({ code: 'SQLITE_CONSTRAINT_FOREIGNKEY' });
    expect((await repo.entries()).filter((entry) => entry.artist_id === 'p')).toEqual([{ collection_id: manual, artist_id: 'p' }]);
    await repo.setForArtist('p', []);
    expect((await repo.entries()).filter((entry) => entry.artist_id === 'p')).toEqual([]);
  });

  test('empty collections stay empty; deletion never deletes artists or other collections', async () => {
    const id = await repo.save(null, 'A', ['p']);
    const other = await repo.save(null, 'B', ['p']);
    await repo.delete(id);
    expect(await repo.get(id)).toBeNull();
    expect((await repo.resolveArtists(other)).map((artist) => artist.id)).toEqual(['p']);
    raw.prepare('DELETE FROM artists WHERE id = ?').run('p');
    expect(await repo.resolveArtists(other)).toEqual([]);
    expect(await repo.statistics([], createPresetStatsRange('all'))).toMatchObject({ activityCount: 0, chekiCount: 0 });
    await expect(repo.save(null, ' ', [])).rejects.toThrow('标签名称');
  });

  test('aggregates historical records, deduplicates events and amounts, and matches drilldown dates', async () => {
    const id = await repo.save(null, 'A', ['g1', 'g2']);
    for (const [eventId, date, amount, status] of [['e1', '2025-05-01', 100, 'completed'], ['e2', '2025-05-02', 100, 'completed'], ['e3', '2025-05-03', null, 'completed'], ['e4', '2025-05-04', 500, 'planned']]) {
      raw.prepare('INSERT INTO events(id,title,event_type,status,actual_expense,created_at,updated_at) VALUES (?,?,\'concert\',?,?,\'2025-01-01\',\'2025-01-01\')').run(eventId, eventId, status, amount);
      raw.prepare('INSERT INTO event_sessions(id,event_id,session_date,sort_order,created_at,updated_at) VALUES (?,?,?,0,\'2025-01-01\',\'2025-01-01\')').run(`${eventId}-s`, eventId, date);
      raw.prepare('INSERT INTO event_artists(event_id,artist_id,sort_order) VALUES (?,\'p\',0)').run(eventId);
    }
    raw.exec("INSERT INTO event_artists(event_id,artist_id,sort_order) VALUES ('e1','g1',1),('e1','g2',2)");
    raw.exec("INSERT INTO event_sessions(id,event_id,session_date,sort_order,created_at,updated_at) VALUES ('e1-later','e1','2025-06-01',1,'2025-01-01','2025-01-01')");
    for (const [recordId, artist, date] of [['r1', 'p', '2025-05-01'], ['r2', 'former', '2025-05-01'], ['r3', 'p', null]]) {
      raw.prepare('INSERT INTO cheki_records(id,artist_id,event_id,date,quantity,created_at,updated_at) VALUES (?,?,\'e1\',?,1,\'2025-05-01\',\'2025-05-01\')').run(recordId, artist, date);
      raw.prepare('INSERT INTO cheki_items(id,record_id,sort_order,unit_price,spec,created_at,updated_at) VALUES (?,?,0,50,\'square\',\'2025-05-01\',\'2025-05-01\')').run(`${recordId}-i`, recordId);
    }
    const ids = (await repo.resolveArtists(id, '2026-10-21')).map((artist) => artist.id);
    const stats = await repo.statistics(ids, createPresetStatsRange('all'));
    expect(stats).toMatchObject({ activityCount: 3, ticketSpend: 200, missingTicketCount: 1, chekiCount: 2, chekiSpend: 100 });
    expect(stats.ranking.find((row) => row.artistId === 'p')).toMatchObject({ activityCount: 3, chekiCount: 2 });
    const range = createCustomStatsRange('2025-05-01', '2025-05-01')!;
    expect(await repo.statistics(ids, range)).toMatchObject({ activityCount: 1, ticketSpend: 100, chekiCount: 1 });
    expect(await repo.statistics(ids, createCustomStatsRange('2025-06-01', '2025-06-01')!)).toMatchObject({ activityCount: 0, chekiCount: 0 });
    const events = new EventRepository(db);
    expect(await events.findFiltered({ artistIds: ids, statuses: ['completed'], startDate: '2025-06-01', endDate: '2025-06-01', dateBasis: 'first' })).toHaveLength(0);
  });
});
