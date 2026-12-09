import type { ChekiSpec } from '../../domain/chekiSpec';
import type { Repositories } from '../../context/DBContext';
import { toISODate } from '../../utils/date';

export interface Moment {
  id: string;
  date: string;
  title: string;
  uri: string | null;
}

export async function loadYearbook(
  { rawDb, cheki, artists }: Pick<Repositories, 'rawDb' | 'cheki' | 'artists'>, year: string, today = toISODate(new Date()),
) {
  const start = year + '-01-01';
  const end = today < year + '-12-31' ? today : year + '-12-31';
  const [events, cuts, ranking, topChekiEvents, artistOptions, monthlyCheki] = await Promise.all([
    rawDb.getAllAsync<Moment>(
      `SELECT e.id, e.event_date AS date, e.title,
         (SELECT local_uri FROM photos WHERE event_id=e.id ORDER BY created_at, id LIMIT 1) AS uri
       FROM event_first_summaries e WHERE e.status='completed' AND e.event_date BETWEEN ? AND ?
       ORDER BY e.event_date, e.event_time, e.id`, [start, end]),
    rawDb.getAllAsync<Moment & { artistId: string | null; eventId: string | null; spec: ChekiSpec }>(
      `SELECT i.id, strftime('%Y-%m-%d', COALESCE(r.date, r.created_at)) AS date,
         COALESCE(NULLIF(TRIM(a.short_name), ''), a.name, '拍立得') AS title, r.artist_id AS artistId, r.event_id AS eventId, i.spec,
         COALESCE(f.photo_uri, b.photo_uri) AS uri
       FROM cheki_records r JOIN cheki_items i ON i.record_id=r.id
       LEFT JOIN artists a ON a.id=r.artist_id
       LEFT JOIN cheki_item_images f ON f.item_id=i.id AND f.side='front'
       LEFT JOIN cheki_item_images b ON b.item_id=i.id AND b.side='back'
       WHERE strftime('%Y-%m-%d', COALESCE(r.date, r.created_at)) BETWEEN ? AND ?
       ORDER BY date, r.created_at, r.id, i.sort_order, i.id`, [start, end]),
    cheki.groupByArtistYear(undefined, undefined, undefined, start, end),
    rawDb.getAllAsync<{ id: string; title: string; count: number }>(
      `WITH counts AS (
         SELECT event_id, SUM(quantity) AS count FROM cheki_records
         WHERE event_id IS NOT NULL AND strftime('%Y-%m-%d', COALESCE(date, created_at)) BETWEEN ? AND ?
         GROUP BY event_id
       )
       SELECT e.id, e.title, c.count FROM counts c JOIN events e ON e.id = c.event_id
       WHERE c.count = (SELECT MAX(count) FROM counts) ORDER BY e.title, e.id`, [start, end]),
    artists.findAll(end),
    cheki.getMonthlyCountsByYear(Number(year), end),
  ]);
  const named = ranking.filter(row => row.artistId !== null);
  const winners = named.filter(row => row.count === named[0].count);
  const months = Array.from({ length: 12 }, () => [] as Moment[]);
  for (const event of events) months[Number(event.date.slice(5, 7)) - 1].push(event);
  const peak = Math.max(...months.map(month => month.length));
  return { events, cuts, artistOptions, months, monthlyCheki, peak, winners, topChekiEvents, end,
    total: ranking.reduce((sum, row) => sum + row.count, 0) };
}

export type Yearbook = Awaited<ReturnType<typeof loadYearbook>>;
