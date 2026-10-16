import {
  countChekiWidgetFilterCategories,
  createEmptyChekiWidgetFilterRules,
  describeChekiWidgetFilterRules,
} from '../chekiWidgetGroupPresentation';

describe('chekiWidgetGroupPresentation', () => {
  test('describes active filter categories with user-facing names', () => {
    const rules = createEmptyChekiWidgetFilterRules();
    rules.artistIds = ['artist-1', 'artist-2'];
    rules.favoriteOnly = true;
    rules.date = { preset: 'current_month' };
    rules.specs = ['square'];

    expect(countChekiWidgetFilterCategories(rules)).toBe(4);
    expect(describeChekiWidgetFilterRules(
      rules,
      new Map([['artist-1', 'Alice'], ['artist-2', 'Bob']]),
      new Map(),
    )).toBe('本月 · 已收藏 · Alice等 2 个艺人 · 方形 · 展示 48 张');
  });

  test('counts and describes rolling days and a standalone count limit', () => {
    const rules = { ...createEmptyChekiWidgetFilterRules(), recentCount: 10 };
    expect(countChekiWidgetFilterCategories(rules)).toBe(0);
    expect(describeChekiWidgetFilterRules(rules, new Map(), new Map())).toBe('展示 10 张');
    rules.date = { preset: 'recent_days', days: 30 };
    expect(countChekiWidgetFilterCategories(rules)).toBe(1);
    expect(describeChekiWidgetFilterRules(rules, new Map(), new Map())).toBe('最近 30 天 · 展示 10 张');
  });

  test('describes default display quantity without any filter conditions', () => {
    expect(describeChekiWidgetFilterRules(
      createEmptyChekiWidgetFilterRules(),
      new Map(),
      new Map(),
    )).toBe('展示 48 张');
  });
});
