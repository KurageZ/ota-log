import { relatedBenefits, benefitGaps, planConflicts, planGrid, planItem } from '../timetable';
import type { EventTimetableEntry } from '../../types/models';

const session = { session_date: '2026-10-03', title: '会场', venue: null, end_date: null, start_time: '11:00', open_time: null };
const entry: EventTimetableEntry = {
  id: '1', session_id: 'a', title: 'Live', artist_id: null, stage: null, kind: 'live',
  priority: 1, watched: 0, delay_minutes: 0, start_time: '12:00', end_time: '12:20',
  sort_order: 0, created_at: '', updated_at: '', notes: null,
};

test('only selected intervals conflict, with touching endpoints allowed and stage offsets applied', () => {
  const a = planItem(session, entry);
  const b = planItem(session, { ...entry, id: '2', kind: 'benefit', start_time: '12:20', end_time: '13:00', priority: 2 });
  expect(b.stage).toBe('特典会');
  expect(planConflicts([a, b, planItem(session, { ...entry, id: '3', priority: 0 }),
    planItem(session, { ...entry, id: '4', end_time: null })])).toEqual(new Set());
  expect(planConflicts([planItem(session, { ...entry, delay_minutes: 5 }), b])).toEqual(new Set(['1', '2']));
});

test('short overlapping items get separate lanes and unknown times stay outside the grid', () => {
  const grid = planGrid([planItem(session, entry), planItem(session, { ...entry, start_time: '12:03' }),
    planItem(session, { ...entry, start_time: null })], 5);
  expect(grid.cards.map(card => [card.top, card.lane])).toEqual([[0, 0], [15, 1]]);
  expect(grid.columns.size).toBe(1);
  expect(grid.ticks).toEqual([720]);
});

test('overnight acts remain together after midnight', () => {
  const night = { ...session, end_date: '2026-10-04', start_time: '23:00' };
  const a = planItem(night, { ...entry, start_time: '23:50', end_time: '00:20' });
  const b = planItem(night, { ...entry, id: '2', start_time: '00:10', end_time: '01:00' });
  expect(a.time).toBe('23:50–次日 00:20');
  expect(b.start).toBe(1450);
  expect(planConflicts([a, b]).size).toBe(2);
});

test('links same-day benefits by artist or unlinked title and sorts by adjusted time', () => {
  const live = planItem(session, { ...entry, artist_id: 'one' });
  const b = { ...entry, kind: 'benefit' as const };
  const early = planItem(session, { ...b, id: 'b1' });
  const late = planItem(session, { ...b, id: 'b2', artist_id: 'one', title: '握手会', delay_minutes: 10 });
  expect(relatedBenefits(live, [late, early, live,
    planItem(session, { ...b, artist_id: 'two' }),
    planItem({ ...session, session_date: '2026-10-04' }, b),
  ])).toEqual([early, late]);
  expect(relatedBenefits(early, [late])).toEqual([]);
});

test('subtracts overlapping plans from a benefit window without double-counting', () => {
  const benefit = planItem(session, { ...entry, id: 'b', kind: 'benefit', end_time: '13:00' });
  const a = planItem(session, { ...entry, start_time: '12:05' });
  const b = planItem(session, { ...entry, id: '2', start_time: '12:15', end_time: '12:40' });
  const ignored = planItem(session, { ...entry, priority: 0, end_time: '13:00' });
  expect(benefitGaps(benefit, [b, benefit, a, ignored])).toEqual(['12:00–12:05', '12:40–13:00']);
  expect(benefitGaps(benefit, [planItem(session, { ...entry, end_time: '13:00' })])).toEqual([]);
  expect(benefitGaps({ ...benefit, end: null }, [])).toBeNull();
});
