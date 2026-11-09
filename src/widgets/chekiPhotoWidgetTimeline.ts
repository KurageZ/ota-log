import type { WidgetTimelineEntry } from 'expo-widgets';
import {
  CHEKI_WIDGET_ROTATION_INTERVAL_MS,
  type ResolvedChekiWidgetGroup,
} from '../types/chekiWidgetGroups';
import type { ChekiPhotoWidgetGroupProps, ChekiPhotoWidgetProps } from './ChekiPhotoWidget';

export { CHEKI_WIDGET_ROTATION_INTERVAL_MS } from '../types/chekiWidgetGroups';
export const CHEKI_WIDGET_TIMELINE_ENTRY_COUNT = 48;

export interface ResolvedChekiWidgetGroupPresentation {
  id?: string;
  slot?: number;
  state: 'content' | 'unconfigured' | 'no_match' | 'unavailable';
  imageUris: string[];
  imageSpans?: number[];
  initialIndex?: number;
  emptyDeepLink: string;
}

function frameForGroup(group: ResolvedChekiWidgetGroupPresentation, index: number): ChekiPhotoWidgetGroupProps {
  if (group.state !== 'content' || group.imageUris.length === 0) return { state: group.state, emptyDeepLink: group.emptyDeepLink };
  const step = index + (group.initialIndex ?? 0);
  const small = step % group.imageUris.length;
  const batchAt = (start: number): number[] => {
    const batch: number[] = [];
    let used = 0;
    while (batch.length < group.imageUris.length) {
      const next = (start + batch.length) % group.imageUris.length;
      const span = group.imageSpans?.[next] ?? 1;
      if (used + span > 3) break;
      batch.push(next);
      used += span;
    }
    return batch;
  };
  const starts: number[] = [];
  const seen = new Map<number, number>();
  let current = 0;
  while (!seen.has(current)) {
    seen.set(current, starts.length);
    starts.push(current);
    current = (current + batchAt(current).length) % group.imageUris.length;
  }
  const cycleStart = seen.get(current)!;
  const position = step < starts.length ? step : cycleStart + (step - cycleStart) % (starts.length - cycleStart);
  current = starts[position];
  const selected = batchAt(current);
  const leading = selected.length === 3 ? selected[1] : undefined;
  const trailing = selected.length >= 2 ? selected[selected.length - 1] : undefined;
  return {
    state: 'content', imageUri: group.imageUris[current], smallImageUri: group.imageUris[small],
    imageSpan: group.imageSpans?.[current],
    leadingImageUri: leading === undefined ? undefined : group.imageUris[leading],
    leadingImageSpan: leading === undefined ? undefined : group.imageSpans?.[leading],
    trailingImageUri: trailing === undefined ? undefined : group.imageUris[trailing],
    trailingImageSpan: trailing === undefined ? undefined : group.imageSpans?.[trailing],
    emptyDeepLink: group.emptyDeepLink,
  };
}

export function createChekiWidgetGroupPresentation(
  group: ResolvedChekiWidgetGroup,
  cachedImageUris: ReadonlyMap<string, string>,
  failedItemIds: ReadonlySet<string>,
  now: Date,
): ResolvedChekiWidgetGroupPresentation {
  const imageSpans: number[] = [];
  const imageUris = group.items.flatMap((item) => {
    const uri = cachedImageUris.get(item.id);
    if (!uri) return [];
    imageSpans.push(item.spec === 'five_inch_landscape' ? 2 : 1);
    return [uri];
  });
  const state: ResolvedChekiWidgetGroupPresentation['state'] = imageUris.length
    ? 'content'
    : group.state === 'unconfigured'
      ? 'unconfigured'
      : group.state === 'unavailable' || group.items.some((item) => failedItemIds.has(item.id))
        ? 'unavailable'
        : group.state === 'no_match'
          ? 'no_match'
          : 'unavailable';
  const anchor = group.rotationAnchorAt ? Date.parse(group.rotationAnchorAt) : now.getTime();
  const initialIndex = imageUris.length
    ? Math.max(0, Math.floor((now.getTime() - anchor) / CHEKI_WIDGET_ROTATION_INTERVAL_MS))
    : 0;
  return { id: group.id, slot: group.slot, state, imageUris, imageSpans, initialIndex, emptyDeepLink: `otalog:///settings/widget/${group.slot}` };
}

export function createChekiPhotoWidgetTimeline(groups: ResolvedChekiWidgetGroupPresentation[], startTime = Date.now()): WidgetTimelineEntry<ChekiPhotoWidgetProps>[] {
  const timelineStart = Math.floor(startTime / CHEKI_WIDGET_ROTATION_INTERVAL_MS) * CHEKI_WIDGET_ROTATION_INTERVAL_MS;
  return Array.from({ length: CHEKI_WIDGET_TIMELINE_ENTRY_COUNT }, (_, index) => {
    const props: ChekiPhotoWidgetProps = {};
    groups.forEach((group, position) => {
      const frame = frameForGroup(group, index);
      props[group.id ?? `group${position + 1}`] = frame;
      // Existing iOS instances keep their group1...group6 configuration after upgrading.
      if ((group.slot ?? position + 1) <= 6) props[`group${group.slot ?? position + 1}`] = frame;
    });
    return { date: new Date(timelineStart + index * CHEKI_WIDGET_ROTATION_INTERVAL_MS), props };
  });
}
