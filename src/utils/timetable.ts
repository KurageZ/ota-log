import type { EventSession, EventTimetableEntry } from '../types/models';

export const kindNames = { live: 'Live', benefit: '特典会', other: '其他' };
export const priorities = ['未标记', '想看', '必看'] as const;

function minutes(time: string) {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

export function clockLabel(value: number) {
  const time = (value + 1440) % 1440;
  const prefix = value >= 2880 ? '后日 ' : value >= 1440 ? '次日 ' : value < 0 ? '前日 ' : '';
  return prefix + String(Math.floor(time / 60)).padStart(2, '0') + ':' + String(time % 60).padStart(2, '0');
}

export function planItem(session: Pick<EventSession, 'session_date' | 'title' | 'venue' | 'end_date' | 'start_time' | 'open_time'>, entry: EventTimetableEntry) {
  const opening = session.open_time ?? session.start_time;
  const overnight = session.end_date && session.end_date > session.session_date;
  const adjusted = (time: string) => minutes(time) + entry.delay_minutes
    + (overnight && opening && time < opening ? 1440 : 0);
  const start = entry.start_time ? adjusted(entry.start_time) : null;
  let end = entry.end_time ? adjusted(entry.end_time) : null;
  if (start !== null && end !== null && end < start) end += 1440;
  const stage = entry.stage || (entry.kind === 'benefit' ? '特典会' : session.title || session.venue || '主舞台');
  const time = start === null ? (end === null ? '时间待定' : '至 ' + clockLabel(end))
    : clockLabel(start) + (end === null ? '' : '–' + clockLabel(end));
  return { entry, stage, time, start, end, date: session.session_date, session };
}

export type PlanItem = ReturnType<typeof planItem>;

export function relatedBenefits(live: PlanItem, items: PlanItem[]) {
  if (live.entry.kind !== 'live') return [];
  return items.filter(({ entry, date }) => {
    if (date !== live.date || entry.kind !== 'benefit') return false;
    if (live.entry.artist_id && entry.artist_id) return live.entry.artist_id === entry.artist_id;
    return entry.title.trim() === live.entry.title.trim();
  }).sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity));
}

// A benefit session is an attendance window. Show gaps without changing any planned times.
export function benefitGaps(benefit: PlanItem, items: PlanItem[]) {
  const { start, end } = benefit;
  if (start === null || end === null || end <= start) return null;
  const gaps: string[] = [];
  let cursor = start;
  const busy = items.filter((item): item is PlanItem & { start: number; end: number } =>
    item.date === benefit.date && item.entry.priority > 0 && item.entry.id !== benefit.entry.id
    && item.start !== null && item.end !== null && item.end > item.start
    && item.start < end && item.end > start
  ).sort((a, b) => a.start - b.start);
  for (const item of busy) {
    if (item.start > cursor) gaps.push(clockLabel(cursor) + '–' + clockLabel(item.start));
    cursor = Math.max(cursor, item.end);
  }
  if (cursor < end) gaps.push(clockLabel(cursor) + '–' + clockLabel(end));
  return gaps;
}

export function planConflicts(items: PlanItem[]) {
  const conflicts = new Set<string>();
  for (const a of items) {
    if (!a.entry.priority || a.start === null || a.end === null || a.end <= a.start) continue;
    for (const b of items) {
      if (b === a || !b.entry.priority || b.start === null || b.end === null || b.end <= b.start) continue;
      if (a.date === b.date && a.start < b.end && b.start < a.end) {
        conflicts.add(a.entry.id);
        break;
      }
    }
  }
  return conflicts;
}

// Short slots get a readable minimum height. Extra lanes are visual only.
export function planGrid(items: PlanItem[], scale: number) {
  const timed = items.filter((item): item is PlanItem & { start: number } => item.start !== null)
    .sort((a, b) => a.start - b.start);
  const first = Math.floor((timed[0]?.start ?? 0) / 30) * 30;
  const columns = new Map<string, number[]>();
  const cards = timed.map(item => {
    const lanes = columns.get(item.stage) ?? [];
    const top = (item.start - first) * scale;
    const height = Math.max(96, ((item.end ?? item.start) - item.start) * scale);
    let lane = lanes.findIndex(bottom => bottom <= top);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = top + height;
    columns.set(item.stage, lanes);
    return { item, top, height, lane };
  });
  const height = Math.max(0, ...cards.map(card => card.top + card.height));
  const ticks = Array.from({ length: Math.ceil(height / (30 * scale)) }, (_, i) => first + i * 30);
  return { first, columns, cards, ticks, height };
}
