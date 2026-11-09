import type { ChekiSpec } from '../domain/chekiSpec';

// Numeric route key retained for legacy widget links; widget bindings use the UUID.
export type ChekiWidgetSlot = number;
export type ChekiWidgetSourceType = 'manual' | 'filter';
export type ChekiWidgetDatePreset = 'current_month' | 'current_year' | 'custom' | 'recent_days';
export const CHEKI_WIDGET_ROTATION_INTERVAL_MS = 30 * 60 * 1000;

export interface ChekiWidgetFilterRules {
  artistIds: string[];
  eventIds: string[];
  favoriteOnly: boolean;
  /** 展示数量；null 使用默认值 48，沿用已有持久化字段。 */
  recentCount: number | null;
  date: null | { preset: 'current_month' | 'current_year' } | { preset: 'recent_days'; days: number } | {
    preset: 'custom';
    startDate: string;
    endDate: string;
  };
  specs: ChekiSpec[];
}

export type ChekiWidgetGroupSource =
  | { type: 'manual'; itemIds: string[] }
  | { type: 'filter'; rules: ChekiWidgetFilterRules };

export type SaveChekiWidgetGroupInput = {
  name: string;
  source: ChekiWidgetGroupSource;
};

export interface ResolvedChekiWidgetItem {
  spec: ChekiSpec;
  id: string;
  frontPhotoUri: string;
  date: string | null;
  createdAt: string;
  sortOrder: number;
}

export interface ChekiWidgetGroupSummary {
  id: string;
  slot: ChekiWidgetSlot;
  name: string;
  sourceType: ChekiWidgetSourceType | null;
  displayCount: number;
}

export interface ChekiWidgetGroupEditorState {
  id: string;
  slot: ChekiWidgetSlot;
  name: string;
  source: ChekiWidgetGroupSource | null;
  resolvedItems: ResolvedChekiWidgetItem[];
}

export interface ResolvedChekiWidgetGroup {
  id: string;
  slot: ChekiWidgetSlot;
  name: string;
  sourceType: ChekiWidgetSourceType | null;
  state: 'unconfigured' | 'no_match' | 'unavailable' | 'content';
  items: ResolvedChekiWidgetItem[];
  collectionFingerprint: string | null;
  rotationAnchorAt: string | null;
}

export function isChekiWidgetSlot(value: number): value is ChekiWidgetSlot {
  return Number.isSafeInteger(value) && value >= 1;
}

export function defaultChekiWidgetGroupName(slot: ChekiWidgetSlot): string {
  return `分组 ${slot}`;
}
