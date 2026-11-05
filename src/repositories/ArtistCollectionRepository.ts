import type { SQLiteDatabase } from 'expo-sqlite';
import type { Artist } from '../types/models';
import { generateId } from '../utils/uuid';
import { toISODate } from '../utils/date';
import type { StatsDateRange } from '../utils/statsDateRange';

export interface ArtistCollection {
  id: string;
  name: string;
  auto_include_members: number;
  created_at: string;
  updated_at: string;
}
export interface CollectionArtist extends Artist {
  manual: number;
  sourceNames: string[];
}
export interface CollectionStatistics {
  activityCount: number;
  ticketSpend: number;
  missingTicketCount: number;
  chekiCount: number;
  chekiSpend: number;
  ranking: Array<{ artistId: string; activityCount: number; chekiCount: number }>;
  trend: Array<{ date: string; activityCount: number; chekiCount: number }>;
}

/** Personal collections expand today's formal memberships, independently of the record date. */
export class ArtistCollectionRepository {
  constructor(private readonly db: SQLiteDatabase) {}

  list(): Promise<ArtistCollection[]> {
    return this.db.getAllAsync('SELECT * FROM artist_collections ORDER BY name COLLATE NOCASE, id');
  }

  entries(): Promise<Array<{ collection_id: string; artist_id: string }>> {
    return this.db.getAllAsync('SELECT collection_id, artist_id FROM artist_collection_artists');
  }

  async setForArtist(artistId: string, collectionIds: string[]): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync('DELETE FROM artist_collection_artists WHERE artist_id = ?', [artistId]);
      for (const collectionId of new Set(collectionIds)) {
        await this.db.runAsync('INSERT INTO artist_collection_artists (collection_id, artist_id) VALUES (?, ?)', [collectionId, artistId]);
      }
    });
  }

  findByArtistId(artistId: string, today = toISODate(new Date())): Promise<ArtistCollection[]> {
    return this.db.getAllAsync(
      `SELECT c.* FROM artist_collections c
       WHERE EXISTS (
         SELECT 1 FROM artist_collection_artists entry
         WHERE entry.collection_id = c.id AND (entry.artist_id = ? OR c.auto_include_members = 1 AND EXISTS (
           SELECT 1 FROM artist_group_memberships membership
           WHERE membership.group_artist_id = entry.artist_id
             AND membership.person_artist_id = ?
             AND (membership.start_date IS NULL OR membership.start_date <= ?)
             AND (membership.end_date IS NULL OR membership.end_date >= ?)
         ))
       ) ORDER BY c.name COLLATE NOCASE, c.id`, [artistId, artistId, today, today]);
  }

  get(id: string): Promise<ArtistCollection | null> {
    return this.db.getFirstAsync('SELECT * FROM artist_collections WHERE id = ?', [id]);
  }

  async save(id: string | null, name: string, artistIds: string[], autoIncludeMembers?: boolean): Promise<string> {
    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length > 40) throw new Error('标签名称需要为 1–40 个字符');
    const collectionId = id ?? generateId();
    const timestamp = new Date().toISOString();
    await this.db.withTransactionAsync(async () => {
      if (id) {
        await this.db.runAsync('UPDATE artist_collections SET name = ?, updated_at = ?, auto_include_members = COALESCE(?, auto_include_members) WHERE id = ?', [trimmedName, timestamp, autoIncludeMembers === undefined ? null : Number(autoIncludeMembers), id]);
      } else {
        await this.db.runAsync('INSERT INTO artist_collections (id, name, created_at, updated_at, auto_include_members) VALUES (?, ?, ?, ?, ?)', [collectionId, trimmedName, timestamp, timestamp, Number(autoIncludeMembers ?? true)]);
      }
      await this.db.runAsync('DELETE FROM artist_collection_artists WHERE collection_id = ?', [collectionId]);
      for (const artistId of new Set(artistIds)) {
        await this.db.runAsync('INSERT INTO artist_collection_artists (collection_id, artist_id) VALUES (?, ?)', [collectionId, artistId]);
      }
    });
    return collectionId;
  }

  async delete(id: string): Promise<void> {
    await this.db.runAsync('DELETE FROM artist_collections WHERE id = ?', [id]);
  }

  async resolveArtists(id: string, today = toISODate(new Date())): Promise<CollectionArtist[]> {
    const rows = await this.db.getAllAsync<Artist & { manual: number; source_name: string | null }>(
      `WITH sources AS (
        SELECT artist_id, 1 AS manual, NULL AS source_name
        FROM artist_collection_artists WHERE collection_id = ?
        UNION ALL
        SELECT m.person_artist_id, 0, g.name
        FROM artist_collection_artists c
        JOIN artists g ON g.id = c.artist_id AND g.artist_type = 'group'
        JOIN artist_group_memberships m ON m.group_artist_id = g.id
        WHERE c.collection_id = ? AND (SELECT auto_include_members FROM artist_collections WHERE id = c.collection_id) = 1 AND (m.start_date IS NULL OR m.start_date <= ?)
          AND (m.end_date IS NULL OR m.end_date >= ?)
      )
      SELECT a.*, b.parent_artist_id AS parent_id, s.manual, s.source_name FROM sources s
      JOIN artists a ON a.id = s.artist_id
      LEFT JOIN artist_basic_affiliations b ON b.member_artist_id = a.id
      ORDER BY a.name COLLATE NOCASE, a.id, s.source_name`, [id, id, today, today]);
    const artists = new Map<string, CollectionArtist>();
    for (const { source_name, ...row } of rows) {
      const artist = artists.get(row.id) ?? { ...row, sourceNames: [] };
      artist.manual = Math.max(artist.manual, row.manual);
      if (source_name && !artist.sourceNames.includes(source_name)) artist.sourceNames.push(source_name);
      artists.set(row.id, artist);
    }
    return [...artists.values()].sort((a, b) => b.manual - a.manual);
  }

  async statistics(artistIds: string[], range: StatsDateRange): Promise<CollectionStatistics> {
    const result: CollectionStatistics = { activityCount: 0, ticketSpend: 0, missingTicketCount: 0, chekiCount: 0, chekiSpend: 0, ranking: [], trend: [] };
    if (!artistIds.length) return result;
    const ids = [...new Set(artistIds)];
    const slots = ids.map(() => '?').join(',');
    const dates = range.startDate && range.endDate ? [range.startDate, range.endDate] : [];
    const [activities, cheki] = await Promise.all([
      this.db.getAllAsync<{ id: string; event_date: string; actual_expense: number | null; artist_id: string }>(
        `SELECT e.id, e.event_date, e.actual_expense, a.artist_id FROM event_first_summaries e
         JOIN event_artist_attributions a ON a.event_id = e.id
         WHERE e.status = 'completed' AND a.artist_id IN (${slots})
         ${dates.length ? 'AND e.event_date BETWEEN ? AND ?' : ''}`, [...ids, ...dates]),
      this.db.getAllAsync<{ artist_id: string; date: string | null; count: number; spend: number }>(
        `SELECT r.artist_id, r.date, COUNT(i.id) AS count, SUM(i.unit_price) AS spend
         FROM cheki_records r JOIN cheki_items i ON i.record_id = r.id
         WHERE r.artist_id IN (${slots}) ${dates.length ? 'AND r.date BETWEEN ? AND ?' : ''}
         GROUP BY r.artist_id, r.date`, [...ids, ...dates]),
    ]);
    const ranking = new Map(ids.map((artistId) => [artistId, { artistId, activityCount: 0, chekiCount: 0 }]));
    const trend = new Map<string, { date: string; activityCount: number; chekiCount: number }>();
    const seen = new Set<string>();
    for (const activity of activities) {
      ranking.get(activity.artist_id)!.activityCount++;
      if (seen.has(activity.id)) continue;
      seen.add(activity.id);
      result.activityCount++;
      result.ticketSpend += activity.actual_expense ?? 0;
      if (activity.actual_expense === null) result.missingTicketCount++;
      const day = trend.get(activity.event_date) ?? { date: activity.event_date, activityCount: 0, chekiCount: 0 };
      day.activityCount++;
      trend.set(day.date, day);
    }
    for (const row of cheki) {
      result.chekiCount += row.count;
      result.chekiSpend += row.spend;
      ranking.get(row.artist_id)!.chekiCount += row.count;
      if (row.date) {
        const day = trend.get(row.date) ?? { date: row.date, activityCount: 0, chekiCount: 0 };
        day.chekiCount += row.count;
        trend.set(day.date, day);
      }
    }
    result.ranking = [...ranking.values()];
    result.trend = [...trend.values()].sort((a, b) => a.date.localeCompare(b.date));
    return result;
  }
}
