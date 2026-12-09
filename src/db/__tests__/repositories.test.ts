import { loadYearbook } from '../../features/yearbook/yearbook';
import Database from 'better-sqlite3';
import { SCHEMA_STATEMENTS } from '../schema';
import { createAsyncSQLiteAdapter } from './fixtures/sqliteTestAdapter';
import { ChekiRepository } from '../../repositories/ChekiRepository';
import { ChekiManualEntryRepository } from '../../repositories/ChekiManualEntryRepository';
import { EventRepository } from '../../repositories/EventRepository';
import { ArtistRepository } from '../../repositories/ArtistRepository';
import { UserConfigRepository } from '../../repositories/UserConfigRepository';
import { PhotoRepository } from '../../repositories/PhotoRepository';
import { DEFAULT_PROFILE_EMOJI } from '../../utils/profile';
import { installLegacyEventFixture } from './fixtures/installLegacyEventFixture';

let mockGeneratedIdIndex = 0;
jest.mock('../../utils/uuid', () => ({
  generateId: jest.fn(() => (
    mockGeneratedIdIndex++ === 0
      ? 'generated-manual-entry-id'
      : `generated-cheki-id-${mockGeneratedIdIndex}`
  )),
}));

describe('Cheki repositories', () => {
  let rawDb: Database.Database;
  let chekiRepository: ChekiRepository;
  let chekiManualEntryRepository: ChekiManualEntryRepository;
  let eventRepository: EventRepository;
  let artistRepository: ArtistRepository;
  let photoRepository: PhotoRepository;

  beforeEach(() => {
    mockGeneratedIdIndex = 0;
    rawDb = new Database(':memory:');
    rawDb.exec('PRAGMA foreign_keys = ON');
    for (const statement of SCHEMA_STATEMENTS) {
      rawDb.exec(statement);
    }
    installLegacyEventFixture(rawDb);
    // Keep historical fixture statements readable while exercising the v2 repositories.
    rawDb.exec(`
      CREATE TABLE cheki (
        id TEXT PRIMARY KEY,
        event_id TEXT,
        artist_id TEXT,
        photo_uri TEXT NOT NULL,
        date TEXT,
        price REAL,
        notes TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TRIGGER fixture_cheki_to_v2
      AFTER INSERT ON cheki
      BEGIN
        INSERT INTO cheki_records
          (id, event_id, artist_id, date, quantity, notes, created_at, updated_at)
        VALUES
          ('record-' || NEW.id, NEW.event_id, NEW.artist_id, NEW.date, 1, NULL, NEW.created_at, NEW.created_at);
        INSERT INTO cheki_items
          (id, record_id, sort_order, unit_price, spec, is_favorite, notes, created_at, updated_at)
        VALUES
          (NEW.id, 'record-' || NEW.id, 0, CAST(ROUND(COALESCE(NEW.price, 0)) AS INTEGER), 'three_inch_portrait', 0, NEW.notes, NEW.created_at, NEW.created_at);
        INSERT INTO cheki_item_images
          (id, item_id, side, photo_uri, created_at, updated_at)
        VALUES
          ('image-' || NEW.id, NEW.id, 'front', NEW.photo_uri, NEW.created_at, NEW.created_at);
      END;
      CREATE TABLE cheki_manual_entries (
        id TEXT PRIMARY KEY,
        artist_id TEXT NOT NULL,
        event_id TEXT,
        date TEXT,
        count INTEGER NOT NULL,
        total_price REAL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TRIGGER fixture_manual_cheki_to_v2
      AFTER INSERT ON cheki_manual_entries
      BEGIN
        INSERT INTO cheki_records
          (id, event_id, artist_id, date, quantity, notes, created_at, updated_at)
        VALUES
          (NEW.id, NEW.event_id, NEW.artist_id, NEW.date, NEW.count, NULL, NEW.created_at, NEW.updated_at);
        INSERT INTO cheki_items
          (id, record_id, sort_order, unit_price, spec, is_favorite, notes, created_at, updated_at)
        SELECT
          NEW.id || '-item-' || n,
          NEW.id,
          n - 1,
          CAST(ROUND(COALESCE(NEW.total_price, 0)) AS INTEGER) / NEW.count
            + CASE WHEN n <= CAST(ROUND(COALESCE(NEW.total_price, 0)) AS INTEGER) % NEW.count THEN 1 ELSE 0 END,
          'three_inch_portrait',
          0,
          NULL,
          NEW.created_at,
          NEW.updated_at
        FROM (
          SELECT 1 AS n UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5
          UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9 UNION ALL SELECT 10
        )
        WHERE n <= NEW.count;
      END;
    `);

    rawDb.prepare(
      `INSERT INTO artists (id, name, short_name, artist_type, avatar_uri, url, is_favorite, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('artist-1', 'Artist One', null, 'group', 'file:///artist-1-avatar.jpg', null, 1, '2026-01-01T00:00:00.000Z');
    rawDb.prepare(
      `INSERT INTO artists (id, name, short_name, artist_type, avatar_uri, url, is_favorite, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('artist-2', 'Artist Two', null, 'group', null, null, 0, '2026-01-01T00:00:00.000Z');

    rawDb.prepare(
      `INSERT INTO fixture_events
         (id, title, event_type, event_date, event_time, city, venue, ticket_price, status, review_score, notes, details, url, setlist_text, trip_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'event-1',
      'Completed Event',
      'livehouse',
      '2026-03-15',
      null,
      'Tokyo',
      'Zepp',
      200,
      'completed',
      null,
      null,
      null,
      null,
      null,
      null,
      '2026-03-01T00:00:00.000Z',
      '2026-03-01T00:00:00.000Z'
    );

    rawDb.prepare(
      `INSERT INTO fixture_events
         (id, title, event_type, event_date, event_time, city, venue, ticket_price, status, review_score, notes, details, url, setlist_text, trip_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'event-2',
      'Planned Event',
      'livehouse',
      '2026-05-20',
      null,
      'Osaka',
      'Namba Hatch',
      300,
      'planned',
      null,
      null,
      null,
      null,
      null,
      null,
      '2026-05-01T00:00:00.000Z',
      '2026-05-01T00:00:00.000Z'
    );

    rawDb.prepare(
      `INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)`
    ).run('event-1', 'artist-1');

    rawDb.prepare(
      `INSERT INTO cheki (id, event_id, artist_id, photo_uri, date, price, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'cheki-1',
      'event-1',
      'artist-1',
      'file:///cheki-1.jpg',
      '2026-03-15',
      50,
      null,
      '2026-03-15T10:00:00.000Z'
    );
    rawDb.prepare(
      `INSERT INTO cheki (id, event_id, artist_id, photo_uri, date, price, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'cheki-2',
      null,
      'artist-2',
      'file:///cheki-2.jpg',
      '2026-04-02',
      70,
      null,
      '2026-04-02T10:00:00.000Z'
    );

    rawDb.prepare(
      `INSERT INTO cheki_manual_entries
         (id, artist_id, event_id, date, count, total_price, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'manual-1',
      'artist-1',
      'event-1',
      '2026-03-16',
      3,
      120,
      '2026-03-16T10:00:00.000Z',
      '2026-03-16T10:00:00.000Z'
    );
    rawDb.prepare(
      `INSERT INTO cheki_manual_entries
         (id, artist_id, event_id, date, count, total_price, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'manual-2',
      'artist-2',
      null,
      '2026-04-03',
      2,
      80,
      '2026-04-03T10:00:00.000Z',
      '2026-04-03T10:00:00.000Z'
    );

    const asyncDb = createAsyncSQLiteAdapter(rawDb);
    chekiRepository = new ChekiRepository(asyncDb);
    chekiManualEntryRepository = new ChekiManualEntryRepository(asyncDb);
    eventRepository = new EventRepository(asyncDb);
    artistRepository = new ArtistRepository(asyncDb);
    photoRepository = new PhotoRepository(asyncDb);
  });

  afterEach(() => {
    rawDb.close();
  });

  test('yearbook uses completed events, dated cut quantities and a shared cutoff', async () => {
    const db = { rawDb: createAsyncSQLiteAdapter(rawDb), cheki: chekiRepository, artists: artistRepository };
    const book = await loadYearbook(db, '2026', '2026-03-31');
    expect(book.months[2].map(event => event.title)).toEqual(['Completed Event']);
    expect(book.events).toHaveLength(1);
    expect(book.total).toBe(4);
    expect(book.monthlyCheki).toEqual([0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(book.topChekiEvents).toEqual([{ id: 'event-1', title: 'Completed Event', count: 4 }]);
    expect(book.cuts.filter(cut => cut.uri)).toEqual([expect.objectContaining({ eventId: 'event-1', spec: 'three_inch_portrait' })]);
    expect(book.winners.map(row => row.artistId)).toEqual(['artist-1']);
    rawDb.prepare("UPDATE cheki_records SET quantity = 3 WHERE id = 'manual-2'").run();
    const full = await loadYearbook(db, '2026', '2027-01-01');
    expect(full.events).toHaveLength(1);
    expect(full.monthlyCheki).toEqual([0, 0, 4, 4, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(full.topChekiEvents).toEqual(book.topChekiEvents);
    rawDb.prepare("UPDATE cheki_records SET event_id = 'event-2' WHERE artist_id = 'artist-2'").run();
    const tied = await loadYearbook(db, '2026', '2027-01-01');
    expect(tied.topChekiEvents.map(row => [row.id, row.count])).toEqual([['event-1', 4], ['event-2', 4]]);
    expect((await loadYearbook(db, '2026', '2026-03-31')).topChekiEvents).toEqual(book.topChekiEvents);
    expect(full.winners.map(row => row.artistId).sort()).toEqual(['artist-1', 'artist-2']);
    expect((await loadYearbook(db, '2025')).events).toEqual([]);
    expect(book.artistOptions.map(artist => artist.id)).toContain('artist-1');
  });

  test('aggregates photo and manual counts and prices together', async () => {
    await expect(chekiRepository.countAll()).resolves.toBe(7);
    await expect(chekiRepository.countByYear(2026)).resolves.toBe(7);
    await expect(chekiRepository.sumPriceAll()).resolves.toBe(320);
    await expect(chekiRepository.sumPriceByYear(2026)).resolves.toBe(320);
    await expect(chekiRepository.countByArtistId('artist-1')).resolves.toBe(4);
    await expect(chekiRepository.countByEventId('event-1')).resolves.toBe(4);
    await expect(chekiRepository.sumPriceByArtistId('artist-1')).resolves.toBe(170);
    await expect(chekiRepository.sumPriceByEventId('event-1')).resolves.toBe(170);
    await expect(chekiRepository.getMonthlyCountsByYear(2026)).resolves.toEqual([
      0, 0, 4, 3, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    await expect(chekiRepository.getMonthlyCountsByArtistYear(2026, 'artist-1')).resolves.toEqual([
      0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    await expect(chekiRepository.countDistinctArtistsByYear(2026)).resolves.toBe(2);
    await expect(chekiRepository.sumPriceByEventIdYear(2026)).resolves.toEqual({ 'event-1': 170 });
    await expect(chekiRepository.groupByArtistYear(2026, undefined, 10)).resolves.toEqual([
      { artistId: 'artist-1', name: 'Artist One', avatarUri: 'file:///artist-1-avatar.jpg', count: 4 },
      { artistId: 'artist-2', name: 'Artist Two', avatarUri: null, count: 3 },
    ]);
  });

  test('notifies subscribers after cheki mutations', async () => {
    const listener = jest.fn();
    const unsubscribe = chekiRepository.subscribeToChanges(listener);
    const created = await chekiRepository.create({ photo_uri: 'file:///widget-sync.jpg' });
    expect(rawDb.prepare('SELECT record_id FROM cheki_items WHERE id = ?').get(created.id)).toEqual({ record_id: created.record_id });

    await chekiRepository.update(created.id, { notes: 'updated' });
    await chekiRepository.setFavorite(created.id, true);
    await expect(chekiRepository.findById(created.id)).resolves.toEqual(
      expect.objectContaining({ is_favorite: 1, record_id: created.record_id }),
    );
    await chekiRepository.delete(created.id);

    expect(listener).toHaveBeenCalledTimes(4);

    unsubscribe();
    await chekiRepository.setFavorite('cheki-1', true);
    expect(listener).toHaveBeenCalledTimes(4);
  });

  test('artist ranking prefers a trimmed short name', async () => {
    rawDb.prepare('UPDATE artists SET short_name = ? WHERE id = ?').run('  A1  ', 'artist-1');

    const ranking = await chekiRepository.groupByArtistYear(2026, undefined, 10);

    expect(ranking.find((item) => item.artistId === 'artist-1')?.name).toBe('A1');
  });

  test('deletes one album item and decrements its aggregate record quantity', async () => {
    rawDb.prepare('UPDATE cheki_records SET quantity = 2 WHERE id = ?').run('record-cheki-1');
    rawDb.prepare(`INSERT INTO cheki_items
      (id, record_id, sort_order, unit_price, created_at, updated_at)
      VALUES ('cheki-1-blank', 'record-cheki-1', 1, 50, ?, ?)`)
      .run('2026-03-15T10:00:00.000Z', '2026-03-15T10:00:00.000Z');

    await chekiRepository.delete('cheki-1');

    await expect(chekiRepository.findById('cheki-1')).resolves.toBeNull();
    expect(rawDb.prepare('SELECT quantity FROM cheki_records WHERE id = ?').get('record-cheki-1'))
      .toEqual({ quantity: 1 });
  });

  test('projects both sides of a cheki item for shared image viewers', async () => {
    const created = await chekiRepository.create({ photo_uri: 'file:///front.jpg' });
    rawDb.prepare(
      `INSERT INTO cheki_item_images
         (id, item_id, side, photo_uri, created_at, updated_at)
       VALUES (?, ?, 'back', ?, ?, ?)`,
    ).run(
      'viewer-back-image',
      created.id,
      'file:///back.jpg',
      '2026-07-24T00:00:00.000Z',
      '2026-07-24T00:00:00.000Z',
    );

    await expect(chekiRepository.findById(created.id)).resolves.toEqual(
      expect.objectContaining({
        photo_uri: 'file:///front.jpg',
        front_photo_uri: 'file:///front.jpg',
        back_photo_uri: 'file:///back.jpg',
      }),
    );
  });

  test('reconciles only expired planned events and preserves review data', async () => {
    rawDb.prepare('UPDATE event_sessions SET session_date = ? WHERE event_id = ?')
      .run('2026-07-25', 'event-2');
    rawDb.prepare('UPDATE events SET review_score = 5, notes = ? WHERE id = ?').run('keep this', 'event-2');
    rawDb.prepare(
      `INSERT INTO fixture_events
         (id, title, event_type, event_date, event_time, city, venue, ticket_price, status, review_score, notes, details, url, setlist_text, trip_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run('expired-planned', 'Expired', 'livehouse', '2026-05-01', null, null, null, null, 'planned', 4, 'note', null, null, null, null, '2026-04-01T00:00:00.000Z', '2026-04-01T00:00:00.000Z');
    rawDb.prepare(
      `INSERT INTO fixture_events
         (id, title, event_type, event_date, event_time, city, venue, ticket_price, status, review_score, notes, details, url, setlist_text, trip_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run('wishlist-old', 'Wishlist', 'livehouse', '2026-05-01', null, null, null, null, 'wishlist', null, null, null, null, null, null, '2026-04-01T00:00:00.000Z', '2026-04-01T00:00:00.000Z');

    await expect(eventRepository.reconcileExpiredPlanned('2026-07-24')).resolves.toBe(1);
    await expect(eventRepository.findById('expired-planned')).resolves.toEqual(expect.objectContaining({ status: 'completed', review_score: 4, notes: 'note' }));
    await expect(eventRepository.findById('event-2')).resolves.toEqual(expect.objectContaining({ status: 'planned', review_score: 5, notes: 'keep this' }));
    await expect(eventRepository.findById('wishlist-old')).resolves.toEqual(expect.objectContaining({ status: 'wishlist' }));
  });

  test('notifies subscribers when rollover completes expired planned events', async () => {
    const listener = jest.fn();
    const unsubscribe = eventRepository.subscribeToChanges(listener);
    await eventRepository.reconcileExpiredPlanned('2026-07-24');
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  test('notifies subscribers after event mutations', async () => {
    const listener = jest.fn();
    const unsubscribe = eventRepository.subscribeToChanges(listener);
    const created = await eventRepository.create({ title: 'New', event_type: 'livehouse', event_date: '2026-07-25', status: 'planned' });
    await eventRepository.update(created.id, { title: 'Updated' });
    await eventRepository.delete(created.id);
    expect(listener).toHaveBeenCalledTimes(3);
    unsubscribe();
  });

  test('maps compatibility event times to opening times on create and update', async () => {
    const created = await eventRepository.create({
      title: 'Compatibility Time',
      event_type: 'livehouse',
      event_date: '2099-07-25',
      event_time: '18:30',
      status: 'planned',
    });

    expect(created).toEqual(expect.objectContaining({
      event_time: '18:30',
      open_time: '18:30',
      start_time: null,
    }));

    await eventRepository.update(created.id, { event_time: '19:00' });
    await expect(eventRepository.findById(created.id)).resolves.toEqual(expect.objectContaining({
      event_time: '19:00',
      open_time: '19:00',
      start_time: null,
    }));
  });

  test('creates a multi-session activity atomically', async () => {
    const created = await eventRepository.createWithSessions({
      title: 'Two Day Festival',
      event_type: 'festival',
      status: 'planned',
      actual_expense: 680,
      sessions: [
        { title: 'DAY 1', session_date: '2099-08-08', start_time: '12:00', city: '上海' },
        { title: 'DAY 2', session_date: '2099-08-09', start_time: '11:00', city: '上海' },
      ],
    });

    expect(created).toEqual(expect.objectContaining({
      title: 'Two Day Festival',
      actual_expense: 680,
      ticket_price: 680,
      event_date: '2099-08-08',
    }));
    expect(rawDb.prepare(
      'SELECT title, session_date, sort_order FROM event_sessions WHERE event_id = ? ORDER BY sort_order',
    ).all(created.id)).toEqual([
      { title: 'DAY 1', session_date: '2099-08-08', sort_order: 0 },
      { title: 'DAY 2', session_date: '2099-08-09', sort_order: 1 },
    ]);

    await expect(eventRepository.createWithSessions({
      title: 'Invalid',
      event_type: 'other',
      status: 'planned',
      sessions: [],
    })).rejects.toThrow('An activity must include at least one dated session');
    expect(rawDb.prepare("SELECT COUNT(*) AS count FROM events WHERE title = 'Invalid'").get())
      .toEqual({ count: 0 });
  });

  test('projects calendar activities once per date and separates multi-day sessions', async () => {
    const created = await eventRepository.createWithSessions({
      title: 'Calendar Festival',
      event_type: 'festival',
      status: 'planned',
      sessions: [
        {
          title: '昼场',
          session_date: '2099-08-08',
          open_time: '11:30',
          start_time: '12:00',
          end_time: '14:00',
          city: '上海',
          venue: '昼场馆',
        },
        {
          title: '夜场',
          session_date: '2099-08-08',
          start_time: '18:00',
          city: '上海',
          venue: '夜场馆',
        },
        {
          title: 'DAY 2',
          session_date: '2099-08-09',
          start_time: '11:00',
          city: '杭州',
          venue: '次日场馆',
        },
      ],
    });

    const calendarEvents = (await eventRepository.findCalendarEvents())
      .filter((event) => event.id === created.id);

    expect(calendarEvents).toEqual([
      expect.objectContaining({
        id: created.id,
        event_date: '2099-08-09',
        event_time: '11:00',
        city: '杭州',
        venue: '次日场馆',
      }),
      expect.objectContaining({
        id: created.id,
        event_date: '2099-08-08',
        event_time: '11:30',
        open_time: '11:30',
        start_time: '12:00',
        end_time: '14:00',
        city: '上海',
        venue: '昼场馆',
      }),
    ]);
  });

  test('creates and updates the complete activity schedule atomically', async () => {
    const created = await eventRepository.createWithSchedule({
      title: 'Atomic Festival',
      event_type: 'festival',
      status: 'planned',
      artist_ids: ['artist-1'],
      sessions: [{
        title: 'DAY 1',
        session_date: '2099-09-01',
        timetable: [{ title: 'Artist Live', artist_id: 'artist-1', start_time: '18:00' }],
      }],
    });

    expect(rawDb.prepare(
      'SELECT artist_id FROM event_artists WHERE event_id = ?',
    ).all(created.id)).toEqual([{ artist_id: 'artist-1' }]);
    expect(rawDb.prepare(
      `SELECT e.title FROM event_timetable_entries e
       JOIN event_sessions s ON s.id = e.session_id
       WHERE s.event_id = ?`,
    ).all(created.id)).toEqual([{ title: 'Artist Live' }]);

    await expect(eventRepository.updateWithSchedule(created.id, {
      title: 'Partially Updated Festival',
      status: 'completed',
      artist_ids: ['artist-1'],
      sessions: [{
        session_date: '2099-09-02',
        timetable: [{ title: 'Broken', artist_id: 'missing-artist' }],
      }],
    })).rejects.toMatchObject({ code: 'SQLITE_CONSTRAINT_FOREIGNKEY' });

    expect(await eventRepository.findById(created.id)).toEqual(expect.objectContaining({
      title: 'Atomic Festival',
      status: 'planned',
      event_date: '2099-09-01',
    }));
    expect(rawDb.prepare(
      `SELECT e.title FROM event_timetable_entries e
       JOIN event_sessions s ON s.id = e.session_id
       WHERE s.event_id = ?`,
    ).all(created.id)).toEqual([{ title: 'Artist Live' }]);

    await expect(eventRepository.createWithSchedule({
      title: 'Invalid Aggregate',
      event_type: 'festival',
      status: 'planned',
      artist_ids: [],
      sessions: [{
        session_date: '2099-09-03',
        timetable: [{ title: 'Broken', artist_id: 'missing-artist' }],
      }],
    })).rejects.toMatchObject({ code: 'SQLITE_CONSTRAINT_FOREIGNKEY' });
    expect(rawDb.prepare(
      "SELECT COUNT(*) AS count FROM events WHERE title = 'Invalid Aggregate'",
    ).get()).toEqual({ count: 0 });

    await expect(eventRepository.createWithSchedule({
      title: 'Invalid Date Aggregate',
      event_type: 'festival',
      status: 'planned',
      artist_ids: [],
      sessions: [{ session_date: '2099-02-30', timetable: [] }],
    })).rejects.toThrow('Session date must be a valid YYYY-MM-DD date');
    expect(rawDb.prepare(
      "SELECT COUNT(*) AS count FROM events WHERE title = 'Invalid Date Aggregate'",
    ).get()).toEqual({ count: 0 });
  });

  test('notifies subscribers after photo mutations', async () => {
    const listener = jest.fn();
    const unsubscribe = photoRepository.subscribeToChanges(listener);
    const created = await photoRepository.create('file:///widget-photo.jpg', 'event-1');
    await photoRepository.delete(created.id);
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  test('artist ranking includes avatars and is not capped by default', async () => {
    for (let index = 3; index <= 9; index += 1) {
      rawDb.prepare(
        `INSERT INTO artists (id, name, short_name, artist_type, avatar_uri, url, is_favorite, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `artist-${index}`,
        `Artist ${index}`,
        null,
        null,
        `file:///artist-${index}-avatar.jpg`,
        null,
        0,
        '2026-01-01T00:00:00.000Z'
      );
      rawDb.prepare(
        `INSERT INTO cheki (id, event_id, artist_id, photo_uri, date, price, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `cheki-artist-${index}`,
        null,
        `artist-${index}`,
        `file:///cheki-artist-${index}.jpg`,
        '2026-05-01',
        null,
        null,
        `2026-05-01T00:00:0${index}.000Z`
      );
    }

    const ranking = await chekiRepository.groupByArtistYear(2026);

    expect(ranking).toHaveLength(9);
    expect(ranking[0]).toEqual({
      artistId: 'artist-1',
      name: 'Artist One',
      avatarUri: 'file:///artist-1-avatar.jpg',
      count: 4,
    });
    expect(ranking).toEqual(
      expect.arrayContaining([
        { artistId: 'artist-9', name: 'Artist 9', avatarUri: 'file:///artist-9-avatar.jpg', count: 1 },
      ])
    );
  });

  test('findDistinctArtistIds combines photo and manual cheki artists', async () => {
    rawDb.prepare(
      `INSERT INTO artists (id, name, short_name, artist_type, avatar_uri, url, is_favorite, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('artist-3', 'Artist Three', null, null, null, null, 0, '2026-01-01T00:00:00.000Z');
    rawDb.prepare(
      `INSERT INTO cheki_manual_entries
         (id, artist_id, event_id, date, count, total_price, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'manual-3',
      'artist-3',
      null,
      '2026-05-01',
      1,
      null,
      '2026-05-01T10:00:00.000Z',
      '2026-05-01T10:00:00.000Z'
    );
    rawDb.prepare(
      `INSERT INTO cheki (id, event_id, artist_id, photo_uri, date, price, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'cheki-unlinked',
      null,
      null,
      'file:///cheki-unlinked.jpg',
      '2026-05-02',
      null,
      null,
      '2026-05-02T10:00:00.000Z'
    );

    await expect(chekiRepository.findDistinctArtistIds()).resolves.toEqual([
      'artist-1',
      'artist-2',
      'artist-3',
    ]);
    await expect(chekiRepository.findDistinctPhotoArtistIds()).resolves.toEqual([
      'artist-1',
      'artist-2',
    ]);
  });

  test('findRecent returns latest photo cheki rows only', async () => {
    rawDb.prepare(
      `INSERT INTO cheki (id, event_id, artist_id, photo_uri, date, price, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'cheki-3',
      null,
      'artist-1',
      'file:///cheki-3.jpg',
      '2026-05-01',
      90,
      null,
      '2026-05-01T10:00:00.000Z'
    );
    rawDb.prepare(
      `INSERT INTO cheki_manual_entries
         (id, artist_id, event_id, date, count, total_price, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'manual-newer',
      'artist-1',
      null,
      '2026-06-01',
      5,
      500,
      '2026-06-01T10:00:00.000Z',
      '2026-06-01T10:00:00.000Z'
    );

    await expect(chekiRepository.findRecent(2)).resolves.toEqual([
      expect.objectContaining({ id: 'cheki-3' }),
      expect.objectContaining({ id: 'cheki-2' }),
    ]);
  });

  test('calendar queries summarize cheki and no-photo records by date', async () => {
    await expect(chekiRepository.findByDate('2026-03-15')).resolves.toEqual([
      expect.objectContaining({ id: 'cheki-1' }),
    ]);
    await expect(chekiManualEntryRepository.findByDate('2026-03-16')).resolves.toEqual([
      expect.objectContaining({ id: 'manual-1' }),
    ]);

    await expect(chekiRepository.findCalendarSummariesByMonth(2026, 3)).resolves.toEqual([
      {
        date: '2026-03-15',
        totalCount: 1,
        photoCount: 1,
        noPhotoCount: 0,
        artistCount: 1,
        latestPhotoSpec: 'three_inch_portrait',
        secondPhotoSpec: null,
        thirdPhotoSpec: null,
        latestPhotoUri: 'file:///cheki-1.jpg',
        secondPhotoUri: null,
        thirdPhotoUri: null,
        fallbackArtistAvatarUri: null,
      },
      {
        date: '2026-03-16',
        totalCount: 3,
        photoCount: 0,
        noPhotoCount: 3,
        artistCount: 1,
        latestPhotoSpec: null,
        secondPhotoSpec: null,
        thirdPhotoSpec: null,
        latestPhotoUri: null,
        secondPhotoUri: null,
        thirdPhotoUri: null,
        fallbackArtistAvatarUri: 'file:///artist-1-avatar.jpg',
      },
    ]);
  });

  test('calendar summaries expose the second latest photo for stacking', async () => {
    rawDb.prepare(
      `INSERT INTO cheki (id, event_id, artist_id, photo_uri, date, price, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'cheki-3-17-a',
      null,
      'artist-1',
      'file:///cheki-3-17-a.jpg',
      '2026-03-17',
      null,
      null,
      '2026-03-17T10:00:00.000Z'
    );
    rawDb.prepare(
      `INSERT INTO cheki (id, event_id, artist_id, photo_uri, date, price, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'cheki-3-17-b',
      null,
      'artist-1',
      'file:///cheki-3-17-b.jpg',
      '2026-03-17',
      null,
      null,
      '2026-03-17T11:00:00.000Z'
    );
    rawDb.prepare(
      `INSERT INTO cheki (id, event_id, artist_id, photo_uri, date, price, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'cheki-3-17-c',
      null,
      'artist-1',
      'file:///cheki-3-17-c.jpg',
      '2026-03-17',
      null,
      null,
      '2026-03-17T12:00:00.000Z'
    );

    rawDb.prepare("UPDATE cheki_items SET spec = 'square' WHERE id = ?").run('cheki-3-17-a');
    rawDb.prepare("UPDATE cheki_items SET spec = 'five_inch_landscape' WHERE id = ?").run('cheki-3-17-b');
    rawDb.prepare("UPDATE cheki_items SET spec = 'three_inch_landscape' WHERE id = ?").run('cheki-3-17-c');
    rawDb.prepare("UPDATE cheki_item_images SET side = 'back' WHERE item_id = ?").run('cheki-3-17-b');

    const summaries = await chekiRepository.findCalendarSummariesByMonth(2026, 3);
    expect(summaries.find((summary) => summary.date === '2026-03-17')).toEqual(
      expect.objectContaining({
        latestPhotoSpec: 'three_inch_landscape',
        secondPhotoSpec: 'five_inch_landscape',
        thirdPhotoSpec: 'square',
        latestPhotoUri: 'file:///cheki-3-17-c.jpg',
        secondPhotoUri: 'file:///cheki-3-17-b.jpg',
        thirdPhotoUri: 'file:///cheki-3-17-a.jpg',
      }),
    );
  });

  test('findNextPlannedByArtistId returns the nearest planned event for the artist', async () => {
    rawDb.prepare(
      `INSERT INTO fixture_events
         (id, title, event_type, event_date, event_time, city, venue, ticket_price, status, review_score, notes, details, url, setlist_text, trip_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'event-earlier',
      'Earlier Planned',
      'livehouse',
      '2026-05-19',
      '20:00',
      null,
      null,
      null,
      'planned',
      null,
      null,
      null,
      null,
      null,
      null,
      '2026-05-01T00:00:00.000Z',
      '2026-05-01T00:00:00.000Z'
    );
    rawDb.prepare(
      `INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)`
    ).run('event-2', 'artist-1');
    rawDb.prepare(
      `INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)`
    ).run('event-earlier', 'artist-1');

    await expect(eventRepository.findNextPlannedByArtistId('artist-1')).resolves.toEqual(
      expect.objectContaining({ id: 'event-earlier' })
    );
    await expect(eventRepository.findNextPlannedByArtistId('artist-2')).resolves.toBeNull();
  });

  test('findFavoriteWithRecentInteraction picks the favorite artist with the latest records', async () => {
    rawDb.prepare('UPDATE artists SET is_favorite = 1 WHERE id = ?').run('artist-2');

    await expect(artistRepository.findFavoriteWithRecentInteraction()).resolves.toEqual(
      expect.objectContaining({ id: 'artist-2' })
    );
  });

  test('cheki aggregates respect optional month filter', async () => {
    // 三月：cheki-1(1) + manual-1(3) = 4；四月：cheki-2(1) + manual-2(2) = 3
    await expect(chekiRepository.countByYear(2026, 3)).resolves.toBe(4);
    await expect(chekiRepository.countByYear(2026, 4)).resolves.toBe(3);
    await expect(chekiRepository.countByYear(2026)).resolves.toBe(7);

    await expect(chekiRepository.sumPriceByYear(2026, 3)).resolves.toBe(170);
    await expect(chekiRepository.sumPriceByYear(2026, 4)).resolves.toBe(150);
    await expect(chekiRepository.sumPriceByYear(2026)).resolves.toBe(320);

    await expect(chekiRepository.countDistinctArtistsByYear(2026, 3)).resolves.toBe(1);
    await expect(chekiRepository.countDistinctArtistsByYear(2026, 4)).resolves.toBe(1);

    await expect(chekiRepository.countByArtistYear(2026, 'artist-1', 3)).resolves.toBe(4);
    await expect(chekiRepository.countByArtistYear(2026, 'artist-1', 4)).resolves.toBe(0);

    await expect(chekiRepository.groupByArtistYear(2026, 3, 10)).resolves.toEqual([
      { artistId: 'artist-1', name: 'Artist One', avatarUri: 'file:///artist-1-avatar.jpg', count: 4 },
    ]);

    // 记录表的同名方法同样支持 month
    await expect(chekiManualEntryRepository.countByYear(2026, 3)).resolves.toBe(3);
    await expect(chekiManualEntryRepository.countByYear(2026, 4)).resolves.toBe(2);
    await expect(chekiManualEntryRepository.sumPriceByYear(2026, 4)).resolves.toBe(80);
    await expect(chekiManualEntryRepository.countByArtistYear(2026, 'artist-2', 4)).resolves.toBe(2);
    await expect(chekiManualEntryRepository.countDistinctArtistsByYear(2026, 3)).resolves.toBe(1);
  });

  test('manual entry repository reads and mutates manual rows', async () => {
    await expect(chekiManualEntryRepository.findByArtistId('artist-1')).resolves.toHaveLength(1);
    await expect(chekiManualEntryRepository.findByEventId('event-1')).resolves.toHaveLength(1);

    const created = await chekiManualEntryRepository.create({
      artist_id: 'artist-1',
      event_id: null,
      date: '2026-05-01',
      count: 1,
      total_price: 30,
    });

    await chekiManualEntryRepository.update(created.id, {
      count: 4,
      total_price: 40,
    });

    await expect(chekiManualEntryRepository.findById(created.id)).resolves.toMatchObject({
      id: 'generated-manual-entry-id',
      artist_id: 'artist-1',
      count: 4,
      total_price: 40,
    });

    await chekiManualEntryRepository.delete(created.id);
    await expect(chekiManualEntryRepository.findById(created.id)).resolves.toBeNull();
  });

  test('manual entry repository rejects invalid count and total_price values', async () => {
    await expect(
      chekiManualEntryRepository.create({
        artist_id: 'artist-1',
        count: 0,
      })
    ).rejects.toThrow('count must be an integer greater than or equal to 1');

    await expect(
      chekiManualEntryRepository.create({
        artist_id: 'artist-1',
        count: 1.5,
      })
    ).rejects.toThrow('count must be an integer greater than or equal to 1');

    await expect(
      chekiManualEntryRepository.create({
        artist_id: 'artist-1',
        count: 1,
        total_price: -1,
      })
    ).rejects.toThrow('total_price must be null or a non-negative integer');

    await expect(
      chekiManualEntryRepository.update('manual-1', {
        count: 0,
      })
    ).rejects.toThrow('count must be an integer greater than or equal to 1');

    await expect(
      chekiManualEntryRepository.update('manual-1', {
        count: 2.5,
      })
    ).rejects.toThrow('count must be an integer greater than or equal to 1');

    await expect(
      chekiManualEntryRepository.update('manual-1', {
        total_price: -1,
      })
    ).rejects.toThrow('total_price must be null or a non-negative integer');
  });

  test('event spend stats include manual entry total_price', async () => {
    await expect(eventRepository.findTopSpendCompletedByYear(2026, undefined, 5)).resolves.toEqual([
      expect.objectContaining({
        event: expect.objectContaining({ id: 'event-1', title: 'Completed Event' }),
        ticketTotal: 200,
        chekiTotal: 170,
        totalSpend: 370,
      }),
    ]);
    await expect(eventRepository.getAverageCompletedSpendByYear(2026)).resolves.toBe(370);
  });

  test('event period stats respect optional month filter', async () => {
    // event-1 在三月（completed），event-2 在五月（planned）
    await expect(eventRepository.getYearStatusCounts(2026)).resolves.toEqual({
      completed: 1,
      planned: 1,
      wishlist: 0,
    });
    await expect(eventRepository.getYearStatusCounts(2026, 3)).resolves.toEqual({
      completed: 1,
      planned: 0,
      wishlist: 0,
    });
    await expect(eventRepository.getYearStatusCounts(2026, 5)).resolves.toEqual({
      completed: 0,
      planned: 1,
      wishlist: 0,
    });
    await expect(eventRepository.getCompletedDailyCountsByYear(2026)).resolves.toEqual([
      { date: '2026-03-15', count: 1 },
    ]);
    await expect(eventRepository.getCompletedDailyCountsByYear(2025)).resolves.toEqual([]);

    await expect(eventRepository.findTopCityByYear(2026, 3)).resolves.toEqual({ name: 'Tokyo', count: 1 });
    await expect(eventRepository.findTopCityByYear(2026, 5)).resolves.toEqual({ name: 'Osaka', count: 1 });
    await expect(eventRepository.findTopVenueByYear(2026, 3)).resolves.toEqual({ name: 'Zepp', count: 1 });

    await expect(eventRepository.sumCompletedTicketPriceByYear(2026)).resolves.toBe(200);
    await expect(eventRepository.sumCompletedTicketPriceByYear(2026, 5)).resolves.toBe(0);

    // 三月没有完成的高花费活动以外的活动；五月的 event-2 是 planned，不计入花费榜
    await expect(eventRepository.findTopSpendCompletedByYear(2026, 5, 5)).resolves.toEqual([]);
    await expect(eventRepository.countCompletedByArtistYear(2026, 'artist-1', 3)).resolves.toBe(1);
    await expect(eventRepository.countCompletedByArtistYear(2026, 'artist-1', 4)).resolves.toBe(0);
  });

  test('stats repositories include both custom range boundaries', async () => {
    rawDb.prepare('UPDATE events SET review_score = 5 WHERE id = ?').run('event-1');

    await expect(
      eventRepository.getYearStatusCounts(undefined, undefined, '2026-03-15', '2026-05-20'),
    ).resolves.toEqual({ completed: 1, planned: 1, wishlist: 0 });
    await expect(
      eventRepository.getYearStatusCounts(undefined, undefined, '2026-03-16', '2026-05-19'),
    ).resolves.toEqual({ completed: 0, planned: 0, wishlist: 0 });
    await expect(
      eventRepository.findFiltered({ startDate: '2026-03-15', endDate: '2026-03-15' }),
    ).resolves.toEqual([expect.objectContaining({ id: 'event-1' })]);
    await expect(
      eventRepository.getDailyCountsByRange('2026-03-15', '2026-05-20'),
    ).resolves.toEqual([
      { date: '2026-03-15', count: 1 },
      { date: '2026-05-20', count: 1 },
    ]);
    await expect(
      eventRepository.findTopCityByYear(undefined, undefined, '2026-03-15', '2026-03-15'),
    ).resolves.toEqual({ name: 'Tokyo', count: 1 });
    await expect(
      eventRepository.findTopVenueByYear(undefined, undefined, '2026-03-15', '2026-03-15'),
    ).resolves.toEqual({ name: 'Zepp', count: 1 });
    await expect(
      eventRepository.findPerfectEventsByYear(undefined, undefined, 5, '2026-03-15', '2026-03-15'),
    ).resolves.toEqual([expect.objectContaining({ id: 'event-1' })]);
    await expect(
      eventRepository.findPerfectEventsByYear(undefined, undefined, 5, '2026-03-16', '2026-05-20'),
    ).resolves.toEqual([]);
    await expect(
      eventRepository.getRatingSummaryByYear(undefined, undefined, '2026-03-15', '2026-03-15'),
    ).resolves.toEqual({
      averageScore: 5,
      ratedCount: 1,
      distribution: [0, 0, 0, 0, 1],
    });
    await expect(
      eventRepository.getRatingSummaryByYear(undefined, undefined, '2026-03-16', '2026-05-20'),
    ).resolves.toEqual({
      averageScore: null,
      ratedCount: 0,
      distribution: [0, 0, 0, 0, 0],
    });
    await expect(
      eventRepository.countCompletedByArtistYear(undefined, 'artist-1', undefined, '2026-03-15', '2026-03-15'),
    ).resolves.toBe(1);
    await expect(
      eventRepository.findRecentCompletedByArtistYear(undefined, 'artist-1', undefined, '2026-03-15', '2026-03-15'),
    ).resolves.toEqual(expect.objectContaining({ id: 'event-1' }));
    await expect(
      eventRepository.getDailyCompletedCountsByArtistRange('2026-03-15', '2026-03-15', 'artist-1'),
    ).resolves.toEqual([{ date: '2026-03-15', count: 1 }]);
    await expect(
      eventRepository.sumCompletedTicketPriceByYear(undefined, undefined, '2026-03-15', '2026-03-15'),
    ).resolves.toBe(200);
    await expect(
      eventRepository.findTopSpendCompletedByYear(undefined, undefined, 5, '2026-03-15', '2026-03-15'),
    ).resolves.toEqual([
      expect.objectContaining({ event: expect.objectContaining({ id: 'event-1' }), totalSpend: 370 }),
    ]);
    await expect(
      eventRepository.getAverageCompletedSpendByYear(undefined, undefined, '2026-03-15', '2026-03-15'),
    ).resolves.toBe(370);
    await expect(
      eventRepository.groupRootArtistsByCompletedEvents(undefined, undefined, 10, '2026-03-15', '2026-03-15'),
    ).resolves.toEqual([
      expect.objectContaining({ artistId: 'artist-1', count: 1 }),
    ]);
    await expect(
      eventRepository.groupRootArtistsByCompletedEvents(undefined, undefined, 10, '2026-03-16', '2026-05-20'),
    ).resolves.toEqual([]);

    await expect(
      chekiRepository.countByYear(undefined, undefined, '2026-03-16', '2026-04-02'),
    ).resolves.toBe(4);
    await expect(
      chekiRepository.sumPriceByYear(undefined, undefined, '2026-03-16', '2026-04-02'),
    ).resolves.toBe(190);
    await expect(
      chekiRepository.getDailyCountsByRange('2026-03-16', '2026-04-02'),
    ).resolves.toEqual([
      { date: '2026-03-16', count: 3 },
      { date: '2026-04-02', count: 1 },
    ]);
    await expect(
      chekiRepository.groupByArtistYear(undefined, undefined, 10, '2026-03-15', '2026-03-16'),
    ).resolves.toEqual([
      expect.objectContaining({ artistId: 'artist-1', count: 4 }),
    ]);
    await expect(
      chekiRepository.countByArtistYear(undefined, 'artist-1', undefined, '2026-03-15', '2026-03-16'),
    ).resolves.toBe(4);
    await expect(
      chekiRepository.getDailyCountsByArtistRange('2026-03-15', '2026-03-16', 'artist-1'),
    ).resolves.toEqual([
      { date: '2026-03-15', count: 1 },
      { date: '2026-03-16', count: 3 },
    ]);
    await expect(
      chekiRepository.countDistinctArtistsByYear(undefined, undefined, '2026-03-15', '2026-03-16'),
    ).resolves.toBe(1);
  });

  test('groupRootArtistsByCompletedEvents ranks only explicitly typed groups', async () => {
    rawDb.prepare(
      `INSERT INTO artists (id, name, short_name, artist_type, avatar_uri, url, is_favorite, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('group-1', 'Group One', '  G1  ', 'group', 'file:///group-1.jpg', null, 0, '2026-01-01T00:00:00.000Z');
    rawDb.prepare(
      `INSERT INTO artists (id, name, short_name, artist_type, avatar_uri, url, is_favorite, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('member-1', 'Member One', null, 'person', null, null, 0, '2026-01-01T00:00:00.000Z');
    rawDb.prepare(
      `INSERT INTO artists (id, name, short_name, artist_type, avatar_uri, url, is_favorite, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('group-2', 'Group Two', null, 'group', null, null, 0, '2026-01-01T00:00:00.000Z');

    const insertEvent = rawDb.prepare(
      `INSERT INTO fixture_events
         (id, title, event_type, event_date, event_time, city, venue, ticket_price, status, review_score, notes, details, url, setlist_text, trip_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertEvent.run(
      'event-group-1', 'Group One Show', 'livehouse', '2026-04-10', null, null, null, null,
      'completed', null, null, null, null, null, null,
      '2026-04-10T00:00:00.000Z', '2026-04-10T00:00:00.000Z'
    );
    insertEvent.run(
      'event-group-2-apr', 'Group Two April Show', 'livehouse', '2026-04-05', null, null, null, null,
      'completed', null, null, null, null, null, null,
      '2026-04-05T00:00:00.000Z', '2026-04-05T00:00:00.000Z'
    );
    insertEvent.run(
      'event-group-2-may', 'Group Two May Show', 'livehouse', '2026-05-05', null, null, null, null,
      'completed', null, null, null, null, null, null,
      '2026-05-05T00:00:00.000Z', '2026-05-05T00:00:00.000Z'
    );
    insertEvent.run(
      'event-member', 'Member Solo Show', 'livehouse', '2026-04-20', null, null, null, null,
      'completed', null, null, null, null, null, null,
      '2026-04-20T00:00:00.000Z', '2026-04-20T00:00:00.000Z'
    );
    insertEvent.run(
      'event-group-planned', 'Group Planned Show', 'livehouse', '2026-04-25', null, null, null, null,
      'planned', null, null, null, null, null, null,
      '2026-04-25T00:00:00.000Z', '2026-04-25T00:00:00.000Z'
    );

    rawDb.prepare(`INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)`).run('event-group-1', 'group-1');
    rawDb.prepare(`INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)`).run('event-group-2-apr', 'group-2');
    rawDb.prepare(`INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)`).run('event-group-2-may', 'group-2');
    rawDb.prepare(`INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)`).run('event-member', 'member-1');
    rawDb.prepare(`INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)`).run('event-group-planned', 'group-1');

    await expect(eventRepository.groupRootArtistsByCompletedEvents(2026, undefined, 10)).resolves.toEqual([
      { artistId: 'group-2', name: 'Group Two', avatarUri: null, count: 2 },
      { artistId: 'group-1', name: 'G1', avatarUri: 'file:///group-1.jpg', count: 1 },
      { artistId: 'artist-1', name: 'Artist One', avatarUri: 'file:///artist-1-avatar.jpg', count: 1 },
    ]);
    await expect(eventRepository.groupRootArtistsByCompletedEvents(2026, 4, 10)).resolves.toEqual([
      { artistId: 'group-1', name: 'G1', avatarUri: 'file:///group-1.jpg', count: 1 },
      { artistId: 'group-2', name: 'Group Two', avatarUri: null, count: 1 },
    ]);
    await expect(eventRepository.groupRootArtistsByCompletedEvents(2026, undefined, 1)).resolves.toEqual([
      { artistId: 'group-2', name: 'Group Two', avatarUri: null, count: 2 },
    ]);
  });

  test('rating ranking uses direct group appearances and counts an event once', async () => {
    rawDb.prepare('UPDATE events SET review_score = 5 WHERE id = ?').run('event-1');
    rawDb.prepare('UPDATE artists SET short_name = ? WHERE id = ?').run('  A1  ', 'artist-1');
    rawDb.prepare(
      `INSERT INTO artists (id, name, short_name, artist_type, avatar_uri, url, is_favorite, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      'member-1', 'Member One', null, 'person', null, null, 0,
      '2026-03-01T00:00:00.000Z',
    );
    rawDb.prepare('INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)')
      .run('event-1', 'member-1');
    const insertRatedEvent = rawDb.prepare(
      `INSERT INTO fixture_events
         (id, title, event_type, event_date, event_time, city, venue, ticket_price,
          status, review_score, notes, details, url, setlist_text, trip_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    insertRatedEvent.run(
      'member-event', 'Member Event', 'livehouse', '2026-03-16', null, null, null, 0,
      'completed', 4, null, null, null, null, null,
      '2026-03-16T00:00:00.000Z', '2026-03-16T00:00:00.000Z',
    );
    insertRatedEvent.run(
      'single-high-event', 'Single High Event', 'livehouse', '2026-03-17', null, null, null, 0,
      'completed', 5, null, null, null, null, null,
      '2026-03-17T00:00:00.000Z', '2026-03-17T00:00:00.000Z',
    );
    rawDb.prepare('INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)')
      .run('member-event', 'artist-1');
    rawDb.prepare('INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)')
      .run('single-high-event', 'artist-2');

    const ranking = await eventRepository.findTopRatedRootArtistsByYear(
      undefined,
      undefined,
      5,
      '2026-03-15',
      '2026-03-17',
    );
    expect(ranking).toEqual([
      expect.objectContaining({
        artistId: 'artist-1',
        name: 'A1',
        avatarUri: 'file:///artist-1-avatar.jpg',
        averageScore: 4.5,
        ratedCount: 2,
      }),
      expect.objectContaining({
        artistId: 'artist-2',
        name: 'Artist Two',
        averageScore: 5,
        ratedCount: 1,
      }),
    ]);
    expect(ranking[0]?.rankingScore).toBe(90);
    expect(ranking[1]?.rankingScore).toBe(71);
  });

  test('all-time stats include records across years', async () => {
    rawDb.prepare(
      `INSERT INTO fixture_events
         (id, title, event_type, event_date, event_time, city, venue, ticket_price, status, review_score, notes, details, url, setlist_text, trip_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'event-2025', 'Older Completed Event', 'livehouse', '2025-12-20', null, 'Tokyo', 'Older Venue', 100,
      'completed', 5, null, null, null, null, null,
      '2025-12-20T00:00:00.000Z', '2025-12-20T00:00:00.000Z'
    );
    rawDb.prepare(`INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)`).run('event-2025', 'artist-1');
    rawDb.prepare(
      `INSERT INTO cheki (id, event_id, artist_id, photo_uri, date, price, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('cheki-2025', 'event-2025', 'artist-1', 'file:///cheki-2025.jpg', '2025-12-20', 40, null, '2025-12-20T10:00:00.000Z');
    rawDb.prepare(
      `INSERT INTO cheki_manual_entries
         (id, artist_id, event_id, date, count, total_price, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'manual-2025', 'artist-1', 'event-2025', '2025-12-20', 2, 50,
      '2025-12-20T10:00:00.000Z', '2025-12-20T10:00:00.000Z'
    );

    await expect(eventRepository.getYearStatusCounts()).resolves.toEqual({
      completed: 2,
      planned: 1,
      wishlist: 0,
    });
    await expect(eventRepository.findTopCityByYear()).resolves.toEqual({ name: 'Tokyo', count: 2 });
    await expect(eventRepository.findTopVenueByYear()).resolves.toEqual({ name: 'Namba Hatch', count: 1 });
    await expect(eventRepository.findPerfectEventsByYear()).resolves.toEqual([
      expect.objectContaining({ id: 'event-2025' }),
    ]);
    await expect(eventRepository.findPerfectEventsByYear(undefined, undefined, null)).resolves.toEqual([
      expect.objectContaining({ id: 'event-2025' }),
    ]);
    await expect(eventRepository.sumCompletedTicketPriceByYear()).resolves.toBe(300);
    await expect(eventRepository.countCompletedByArtistYear(undefined, 'artist-1')).resolves.toBe(2);
    await expect(eventRepository.findRecentCompletedByArtistYear(undefined, 'artist-1')).resolves.toEqual(
      expect.objectContaining({ id: 'event-1' })
    );
    await expect(eventRepository.getAverageCompletedSpendByYear()).resolves.toBe(280);
    await expect(eventRepository.findTopSpendCompletedByYear(undefined, undefined, 5)).resolves.toEqual([
      expect.objectContaining({
        event: expect.objectContaining({ id: 'event-1' }),
        totalSpend: 370,
      }),
      expect.objectContaining({
        event: expect.objectContaining({ id: 'event-2025' }),
        totalSpend: 190,
      }),
    ]);

    await expect(chekiRepository.countByYear()).resolves.toBe(10);
    await expect(chekiRepository.sumPriceByYear()).resolves.toBe(410);
    await expect(chekiRepository.countDistinctArtistsByYear()).resolves.toBe(2);
    await expect(chekiRepository.countByArtistYear(undefined, 'artist-1')).resolves.toBe(7);
    await expect(chekiRepository.groupByArtistYear(undefined, undefined, 10)).resolves.toEqual([
      { artistId: 'artist-1', name: 'Artist One', avatarUri: 'file:///artist-1-avatar.jpg', count: 7 },
      { artistId: 'artist-2', name: 'Artist Two', avatarUri: null, count: 3 },
    ]);
  });

  test('findFiltered filters events by each dimension and period', async () => {
    const ids = async (filter: Parameters<EventRepository['findFiltered']>[0]) =>
      (await eventRepository.findFiltered(filter)).map((event) => event.id);

    await expect(ids({ city: 'Tokyo' })).resolves.toEqual(['event-1']);
    // 城市 / 场地支持自由输入，按包含匹配
    await expect(ids({ city: 'oky' })).resolves.toEqual(['event-1']);
    await expect(ids({ venue: 'Namba' })).resolves.toEqual(['event-2']);
    await expect(ids({ venue: 'Namba Hatch' })).resolves.toEqual(['event-2']);
    await expect(ids({ status: 'planned' })).resolves.toEqual(['event-2']);
    await expect(ids({ artistId: 'artist-1' })).resolves.toEqual(['event-1']);
    await expect(ids({ keyword: 'Tokyo' })).resolves.toEqual(['event-1']);
    await expect(ids({ keyword: 'Completed Event' })).resolves.toEqual(['event-1']);
    await expect(ids({ keyword: 'Artist One' })).resolves.toEqual(['event-1']);
    // 关键词命中场地等用户可见字段
    await expect(ids({ keyword: 'Zepp' })).resolves.toEqual(['event-1']);
    // 内部枚举（如 event_type 'livehouse'）不参与关键词检索
    await expect(ids({ keyword: 'livehouse' })).resolves.toEqual([]);

    // 周期：按年返回两场，按日期倒序
    await expect(ids({ year: 2026 })).resolves.toEqual(['event-2', 'event-1']);
    // 周期 + 城市组合
    await expect(ids({ city: 'Tokyo', year: 2026, month: 3 })).resolves.toEqual(['event-1']);
    await expect(ids({ city: 'Tokyo', year: 2026, month: 4 })).resolves.toEqual([]);
    // 状态 + 月份组合
    await expect(ids({ status: 'planned', year: 2026, month: 5 })).resolves.toEqual(['event-2']);
    await expect(ids({ status: 'completed', year: 2026, month: 5 })).resolves.toEqual([]);
  });

  test('findFiltered combines multiple artist filters with OR semantics', async () => {
    const ids = async (filter: Parameters<EventRepository['findFiltered']>[0]) =>
      (await eventRepository.findFiltered(filter)).map((event) => event.id);

    rawDb.prepare(
      `INSERT INTO fixture_events
         (id, title, event_type, event_date, event_time, city, venue, ticket_price, status, review_score, notes, details, url, setlist_text, trip_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'event-both', 'Two Artist Event', 'livehouse', '2026-08-01', null, null, null, null,
      'completed', null, null, null, null, null, null,
      '2026-08-01T00:00:00.000Z', '2026-08-01T00:00:00.000Z'
    );
    rawDb.prepare(
      `INSERT INTO fixture_events
         (id, title, event_type, event_date, event_time, city, venue, ticket_price, status, review_score, notes, details, url, setlist_text, trip_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'event-artist-2', 'Artist Two Only', 'livehouse', '2026-09-01', null, null, null, null,
      'completed', null, null, null, null, null, null,
      '2026-09-01T00:00:00.000Z', '2026-09-01T00:00:00.000Z'
    );
    rawDb.prepare(`INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)`).run('event-both', 'artist-1');
    rawDb.prepare(`INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)`).run('event-both', 'artist-2');
    rawDb.prepare(`INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)`).run('event-artist-2', 'artist-2');

    await expect(ids({ artistIds: ['artist-2'] })).resolves.toEqual(['event-artist-2', 'event-both']);
    await expect(ids({ artistIds: ['artist-1', 'artist-2'] })).resolves.toEqual([
      'event-artist-2',
      'event-both',
      'event-1',
    ]);
    await expect(ids({ artistIds: ['artist-1', 'artist-2'], status: 'planned' })).resolves.toEqual([]);
  });

  test('findFiltered searches the activity aggregate and limits session text to the selected date range', async () => {
    const ids = async (filter: Parameters<EventRepository['findFiltered']>[0]) =>
      (await eventRepository.findFiltered(filter)).map((event) => event.id);

    rawDb.prepare(
      `INSERT INTO fixture_events
         (id, title, event_type, event_date, event_time, city, venue, ticket_price, status, review_score, notes, details, url, setlist_text, trip_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      'event-multi', 'Summer Multi Day', 'festival', '2026-08-01', null, 'Tokyo', 'Day Stage', null,
      'planned', null, null, null, null, null, null,
      '2026-08-01T00:00:00.000Z', '2026-08-01T00:00:00.000Z',
    );
    rawDb.prepare(
      `INSERT INTO event_sessions
         (id, event_id, title, session_date, end_date, open_time, start_time, end_time, city, venue, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      'event-multi-session-2', 'event-multi', 'Night Stage', '2026-08-10', null,
      '17:00', '18:00', '21:00', 'ＯＳＡＫＡ', 'Night Hall', 1,
      '2026-08-01T00:00:00.000Z', '2026-08-01T00:00:00.000Z',
    );
    rawDb.prepare(
      `INSERT INTO event_timetable_entries
         (id, session_id, title, artist_id, start_time, end_time, notes, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      'event-multi-entry', 'event-multi-session-2', '特典会', 'artist-2', '19:00', '20:00', '蓝色队列', 0,
      '2026-08-01T00:00:00.000Z', '2026-08-01T00:00:00.000Z',
    );
    rawDb.prepare('INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)').run('event-multi', 'artist-1');

    await expect(ids({ keyword: 'summer artist one' })).resolves.toEqual(['event-multi']);
    await expect(ids({ keyword: 'osaka 特典会' })).resolves.toEqual(['event-multi']);
    await expect(ids({ keyword: 'Artist Two' })).resolves.toContain('event-multi');
    await expect(ids({ keyword: 'osaka', startDate: '2026-08-01', endDate: '2026-08-01' })).resolves.toEqual([]);
    await expect(ids({ keyword: 'osaka 蓝色', startDate: '2026-08-10', endDate: '2026-08-10' })).resolves.toEqual(['event-multi']);
  });

  test('findFiltered uses intersecting session ranges and OR-within / AND-between filter categories', async () => {
    const ids = async (filter: Parameters<EventRepository['findFiltered']>[0]) =>
      (await eventRepository.findFiltered(filter)).map((event) => event.id);

    rawDb.prepare('UPDATE event_sessions SET end_date = ? WHERE event_id = ?').run('2026-03-16', 'event-1');
    rawDb.prepare('UPDATE events SET notes = ?, setlist_text = ?, review_score = ? WHERE id = ?')
      .run('  回顾  ', 'Song A', 5, 'event-1');
    rawDb.prepare(
      `INSERT INTO event_timetable_entries
         (id, session_id, title, artist_id, start_time, end_time, notes, sort_order, created_at, updated_at)
       VALUES ('event-1-entry', 'fixture-session-event-1', 'Main Live', NULL, NULL, NULL, NULL, 0, ?, ?)`,
    ).run('2026-03-01T00:00:00.000Z', '2026-03-01T00:00:00.000Z');
    rawDb.prepare('INSERT INTO photos (id, event_id, local_uri, created_at) VALUES (?, ?, ?, ?)')
      .run('event-1-photo', 'event-1', 'file:///event-1.jpg', '2026-03-01T00:00:00.000Z');

    await expect(ids({ startDate: '2026-03-16', endDate: '2026-03-16' })).resolves.toEqual(['event-1']);
    await expect(ids({ statuses: ['planned', 'completed'], startDate: '2026-05-20', endDate: '2026-05-20' })).resolves.toEqual(['event-2']);
    await expect(ids({ statuses: ['planned'], startDate: '2026-03-16', endDate: '2026-03-16' })).resolves.toEqual([]);
    await expect(ids({ hasNotes: true })).resolves.toEqual(['event-1']);
    await expect(ids({ hasSetlist: true })).resolves.toEqual(['event-1']);
    await expect(ids({ hasTimetable: true })).resolves.toEqual(['event-1']);
    await expect(ids({ hasPhotos: true })).resolves.toEqual(['event-1']);
    await expect(ids({ hasCheki: true })).resolves.toEqual(['event-1']);
  });

  test('findDistinctYears returns deduplicated years in descending order', async () => {
    // 基线两场活动都在 2026，应去重为单个 2026
    await expect(eventRepository.findDistinctYears()).resolves.toEqual([2026]);

    rawDb.prepare(
      `INSERT INTO fixture_events
         (id, title, event_type, event_date, event_time, city, venue, ticket_price, status, review_score, notes, details, url, setlist_text, trip_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'event-3', 'Old Event', 'livehouse', '2024-08-01', null, null, null, null,
      'completed', null, null, null, null, null, null,
      '2024-08-01T00:00:00.000Z', '2024-08-01T00:00:00.000Z'
    );

    await expect(eventRepository.findDistinctYears()).resolves.toEqual([2026, 2024]);
  });

  test('findDistinctCities / findDistinctVenues return non-empty distinct values ordered by frequency', async () => {
    // 基线：event-1=Tokyo/Zepp，event-2=Osaka/Namba Hatch
    // 再插入一场 Tokyo 活动，让 Tokyo 计数领先
    rawDb.prepare(
      `INSERT INTO fixture_events
         (id, title, event_type, event_date, event_time, city, venue, ticket_price, status, review_score, notes, details, url, setlist_text, trip_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'event-4', 'Another Tokyo Event', 'livehouse', '2026-06-01', null, 'Tokyo', '  ', null,
      'planned', null, null, null, null, null, null,
      '2026-06-01T00:00:00.000Z', '2026-06-01T00:00:00.000Z'
    );

    await expect(eventRepository.findDistinctCities()).resolves.toEqual(['Tokyo', 'Osaka']);
    // 空白 venue 被过滤，仅保留有效场地
    await expect(eventRepository.findDistinctVenues()).resolves.toEqual(['Namba Hatch', 'Zepp']);
  });

  test('findFiltered supports rating and oshi/favorite scope', async () => {
    const ids = async (filter: Parameters<EventRepository['findFiltered']>[0]) =>
      (await eventRepository.findFiltered(filter)).map((event) => event.id);

    // 给 event-1（completed）打 5 分
    rawDb.prepare(`UPDATE events SET review_score = 5 WHERE id = ?`).run('event-1');

    await expect(ids({ minScore: 5 })).resolves.toEqual(['event-1']);
    await expect(ids({ minScore: 4 })).resolves.toEqual(['event-1']);
    // event-2 无评分（planned），不命中
    await expect(ids({ status: 'planned', minScore: 3 })).resolves.toEqual([]);

    // artist-1 为收藏且出演 event-1；event-2 无出演者
    await expect(ids({ artistScope: 'favorite' })).resolves.toEqual(['event-1']);

    // 设置单推为 artist-1 → 命中 event-1
    rawDb.prepare(
      `INSERT INTO user_config (id, name, avatar_emoji, oshi_artist_id, updated_at)
       VALUES ('default', 'Otaku', '🎤', ?, ?)`
    ).run('artist-1', '2026-01-01T00:00:00.000Z');
    await expect(ids({ artistScope: 'oshi' })).resolves.toEqual(['event-1']);

    // 单推换成未出演任何活动的 artist-2 → 无命中
    rawDb.prepare(`UPDATE user_config SET oshi_artist_id = ? WHERE id = 'default'`).run('artist-2');
    await expect(ids({ artistScope: 'oshi' })).resolves.toEqual([]);
  });

  test('findFiltered scope matches a typed membership during its date range', async () => {
    const ids = async (filter: Parameters<EventRepository['findFiltered']>[0]) =>
      (await eventRepository.findFiltered(filter)).map((event) => event.id);

    // 团体 group-1，成员 member-1（收藏），成员所属团体出演 event-5
    rawDb.prepare(
      `INSERT INTO artists (id, name, short_name, artist_type, avatar_uri, url, is_favorite, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('group-1', 'Group One', null, 'group', null, null, 0, '2026-01-01T00:00:00.000Z');
    rawDb.prepare(
      `INSERT INTO artists (id, name, short_name, artist_type, avatar_uri, url, is_favorite, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('member-1', 'Member One', null, 'person', null, null, 1, '2026-01-01T00:00:00.000Z');
    rawDb.prepare(
      `INSERT INTO artist_group_memberships
        (id, person_artist_id, group_artist_id, start_date, end_date, created_at, updated_at)
       VALUES ('membership-1', 'member-1', 'group-1', '2026-01-01', NULL, ?, ?)`,
    ).run('2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

    rawDb.prepare(
      `INSERT INTO fixture_events
         (id, title, event_type, event_date, event_time, city, venue, ticket_price, status, review_score, notes, details, url, setlist_text, trip_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'event-5', 'Group Show', 'livehouse', '2026-07-01', null, null, null, null,
      'completed', null, null, null, null, null, null,
      '2026-07-01T00:00:00.000Z', '2026-07-01T00:00:00.000Z'
    );
    rawDb.prepare(`INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)`).run('event-5', 'group-1');

    // 收藏范围：含直接收藏的 artist-1（event-1）+ 收藏成员所属团体 group-1（event-5）
    await expect(ids({ artistScope: 'favorite' })).resolves.toEqual(['event-5', 'event-1']);

    // 单推为成员 member-1：本人未单独出演，但其团体 group-1 出演的 event-5 应命中
    rawDb.prepare(
      `INSERT INTO user_config (id, name, avatar_emoji, oshi_artist_id, updated_at)
       VALUES ('default', 'Otaku', '🎤', ?, ?)`
    ).run('member-1', '2026-01-01T00:00:00.000Z');
    await expect(ids({ artistScope: 'oshi' })).resolves.toEqual(['event-5']);

    // 指定艺人筛选同样递归：选成员 member-1 → 命中其团体 group-1 出演的 event-5
    await expect(ids({ artistId: 'member-1' })).resolves.toEqual(['event-5']);
    await expect(ids({ keyword: 'Member One' })).resolves.toEqual(['event-5']);
    await expect(eventRepository.countCompletedByArtistYear(2026, 'member-1')).resolves.toBe(1);

    // 指定艺人 + scope 同时生效（两个递归 CTE 共存于同一查询）
    await expect(ids({ artistId: 'group-1', artistScope: 'favorite' })).resolves.toEqual(['event-5']);

    // 拍立得始终只按直接关联统计，不沿所属关系归因。
    rawDb.prepare(
      `INSERT INTO cheki (id, event_id, artist_id, photo_uri, date, price, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('cheki-group', 'event-5', 'group-1', 'file:///g.jpg', '2026-07-01', 30, null, '2026-07-01T00:00:00.000Z');
    await expect(chekiRepository.countByArtistYear(2026, 'member-1')).resolves.toBe(0);
  });

  test('findDistinctArtistIds includes direct performers and date-matched typed members', async () => {
    await expect(eventRepository.findDistinctArtistIds()).resolves.toEqual(['artist-1']);

    rawDb.prepare(
      `INSERT INTO artists (id, name, short_name, artist_type, avatar_uri, url, is_favorite, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('group-1', 'Group One', null, 'group', null, null, 0, '2026-01-01T00:00:00.000Z');
    rawDb.prepare(
      `INSERT INTO artists (id, name, short_name, artist_type, avatar_uri, url, is_favorite, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('subgroup-1', 'Subgroup One', null, 'person', null, null, 0, '2026-01-01T00:00:00.000Z');
    rawDb.prepare(
      `INSERT INTO artists (id, name, short_name, artist_type, avatar_uri, url, is_favorite, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('member-1', 'Member One', null, 'person', null, null, 0, '2026-01-01T00:00:00.000Z');
    rawDb.prepare(
      `INSERT INTO artist_group_memberships
        (id, person_artist_id, group_artist_id, start_date, end_date, created_at, updated_at)
       VALUES ('membership-subgroup', 'subgroup-1', 'group-1', NULL, NULL, ?, ?),
              ('membership-member', 'member-1', 'group-1', NULL, NULL, ?, ?)`,
    ).run(
      '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z',
      '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z',
    );

    rawDb.prepare(`INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)`).run('event-2', 'artist-1');
    rawDb.prepare(`INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)`).run('event-2', 'artist-2');
    rawDb.prepare(`INSERT INTO event_artists (event_id, artist_id) VALUES (?, ?)`).run('event-2', 'group-1');

    await expect(eventRepository.findDistinctArtistIds()).resolves.toEqual([
      'artist-1',
      'artist-2',
      'group-1',
      'member-1',
      'subgroup-1',
    ]);
  });
});

describe('UserConfigRepository', () => {
  let rawDb: Database.Database;
  let userConfigRepository: UserConfigRepository;

  beforeEach(() => {
    rawDb = new Database(':memory:');
    rawDb.exec('PRAGMA foreign_keys = ON');
    for (const statement of SCHEMA_STATEMENTS) {
      rawDb.exec(statement);
    }
    userConfigRepository = new UserConfigRepository(createAsyncSQLiteAdapter(rawDb));
  });

  afterEach(() => {
    rawDb.close();
  });

  test('getConfig creates the default profile emoji when config is missing', async () => {
    await expect(userConfigRepository.getConfig()).resolves.toEqual(
      expect.objectContaining({
        id: 'default',
        name: 'Otaku',
        avatar_uri: null,
        avatar_emoji: DEFAULT_PROFILE_EMOJI,
        oshi_artist_id: null,
        artist_confirmation_mode: 'always',
      }),
    );
  });

  test('updateConfig preserves stored avatar_emoji when profile edits omit it', async () => {
    rawDb.prepare(
      `INSERT INTO user_config (id, name, avatar_uri, avatar_emoji, oshi_artist_id, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      'default',
      'Before',
      'file:///before.jpg',
      '🎸',
      null,
      '2026-01-01T00:00:00.000Z',
    );

    await userConfigRepository.updateConfig({
      name: 'After',
      avatar_uri: null,
    });

    const row = rawDb.prepare(
      'SELECT name, avatar_uri, avatar_emoji FROM user_config WHERE id = ?'
    ).get('default') as {
      name: string;
      avatar_uri: string | null;
      avatar_emoji: string;
    };

    expect(row).toEqual({
      name: 'After',
      avatar_uri: null,
      avatar_emoji: '🎸',
    });
  });

  test('updates the artist confirmation preference without changing profile fields', async () => {
    const initial = await userConfigRepository.getConfig();

    await userConfigRepository.updateConfig({ artist_confirmation_mode: 'matches_only' });

    await expect(userConfigRepository.getConfig()).resolves.toEqual(expect.objectContaining({
      name: initial.name,
      avatar_emoji: initial.avatar_emoji,
      artist_confirmation_mode: 'matches_only',
    }));
  });
});
