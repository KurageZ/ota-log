import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { View, Text, TouchableOpacity, Keyboard } from 'react-native';
import { useAppTheme } from '../theme/appTheme';
import { Artist, Event } from '../types/models';
import { ChekiTagOptionList } from './ChekiTagOptionList';
import { SearchCreateField } from './SearchCreateField';
import { EventSearchPicker } from './EventSearchPicker';
import { ArtistSearchPicker } from './ArtistSearchPicker';
import { AppIcon } from './AppIcon';
import { BottomSheetDialog, BottomSheetAction } from './BottomSheetDialog';

export interface FilterOption {
  value: string;
  label: string;
}

/** 分区标题下的一组独立 chip 行；不设置 title 时该组 chips 直接展示 */
export interface FilterChipGroup {
  key: string;
  options: FilterOption[];
  title?: string;
  value?: string | null;
  values?: string[];
  multiple?: boolean;
  onChange?: (value: string | null) => void;
  onValuesChange?: (values: string[]) => void;
  /** 「全部」chip 的文案，默认「全部」 */
  allLabel?: string;
  /** 设置后在该组开头显示「全部」chip */
  showAllChip?: boolean;
}

export interface FilterSection {
  key: string;
  title: string;
  options?: FilterOption[];
  value: string | null;
  onChange: (value: string | null) => void;
  values?: string[];
  onValuesChange?: (values: string[]) => void;
  multiple?: boolean;
  /** 「全部」chip 的文案，默认「全部」 */
  allLabel?: string;
  /** 设置后，该分区顶部显示一个自由文本输入框，options 作为快捷建议 */
  input?: { placeholder?: string };
  /** 设置后，该分区改用共享的 ArtistSearchPicker 渲染艺人选择 */
  artistSearch?: ArtistSearchSectionConfig;
  eventSearch?: { events: Event[] };
  searchPlaceholder?: string;
  /** 按需展开的分区，收起时展示当前条件摘要。 */
  collapsedSummary?: string;
  /** 标题下方、选择器/已选中区域上方的附加内容（例如批量快捷 chip） */
  beforeContent?: ReactNode;
  /** 设置后，该分区改为渲染多组独立 chip 行，不再渲染 options 的默认 chips */
  chipGroups?: FilterChipGroup[];
}

export interface ArtistSearchSectionConfig {
  /** 候选艺人列表（含所属团体），顺序仅作为同档内的稳定序 */
  artists: Artist[];
  /** 完整艺人库（含所属团体），用于搜索匹配与所属链解析；候选列表是子集时传入 */
  lookup?: Artist[];
  oshiArtistId?: string | null;
  parentNameMap?: Record<string, string>;
  placeholder?: string;
  /** 类型优先：'group' 团体优先，'person' 个人优先，不传/null 不区分类型 */
  typePreference?: 'group' | 'person' | null;
  /** 已选但 artists 中不存在对应记录的兜底行（例如已删除的艺人） */
  extraSelectedRows?: Array<{ id: string; label: string; subtitle?: string }>;
}

interface FilterSheetProps {
  title?: string;
  layout?: 'sections' | 'summary';
  visible: boolean;
  sections: FilterSection[];
  isDark: boolean;
  header?: ReactNode;
  onReset: () => void;
  onClose: () => void;
  onApply?: () => void;
}

function Chip({
  label,
  active,
  isDark,
  onPress,
}: {
  label: string;
  active: boolean;
  isDark: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.78}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      style={{
        minHeight: 44,
        paddingHorizontal: 14,
        borderRadius: 99,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.5,
        backgroundColor: active ? colors.accent : isDark ? colors.input : colors.cardAlt,
        borderColor: active ? colors.accent : colors.inputBorder,
      }}
    >
      <Text
        style={{
          fontSize: 13,
          fontWeight: '700',
          color: active ? colors.onAccent : colors.textSecondary,
        }}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

export function FilterSheet({ visible, sections, isDark, header, onReset, onClose, onApply, layout = 'sections', title = '筛选' }: FilterSheetProps) {
  const { colors } = useAppTheme();
  // 输入型分区的本地草稿，避免受 URL 参数回写影响光标
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [expandedSections, setExpandedSections] = useState<string[]>([]);
  const [tagSearchReset, setTagSearchReset] = useState(0);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const editingSection = sections.find((section) => section.key === editingKey);
  const returnToSummary = () => { Keyboard.dismiss(); flushInputDrafts(); setEditingKey(null); };
  // 输入型分区的防抖计时器，按 section.key 区分
  const debounceTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const dirtyInputKeys = useRef<Set<string>>(new Set());
  const clearDebounceTimers = () => {
    for (const timer of Object.values(debounceTimers.current)) clearTimeout(timer);
    debounceTimers.current = {};
  };

  const clearDebounceTimer = (sectionKey: string) => {
    const timer = debounceTimers.current[sectionKey];
    if (timer) clearTimeout(timer);
    delete debounceTimers.current[sectionKey];
  };

  useEffect(() => () => clearDebounceTimers(), []);

  useEffect(() => {
    if (visible) {
      setEditingKey(null);
      setExpandedSections([]);
      const next: Record<string, string> = {};
      for (const section of sections) {
        if (section.input) next[section.key] = section.value ?? '';
      }
      setDrafts(next);
      setTagSearchReset((value) => value + 1);
      dirtyInputKeys.current.clear();
    } else {
      clearDebounceTimers();
    }
  }, [visible]);

  const subText = colors.textSecondary;

  const setSectionValue = (section: FilterSection, value: string | null) => {
    if (section.input) {
      clearDebounceTimer(section.key);
      dirtyInputKeys.current.delete(section.key);
      setDrafts((prev) => ({ ...prev, [section.key]: value ?? '' }));
    }
    section.onChange(value);
  };

  const flushInputDrafts = () => {
    for (const section of sections) {
      if (!section.input) continue;
      if (!dirtyInputKeys.current.has(section.key)) continue;
      clearDebounceTimer(section.key);
      const trimmed = (drafts[section.key] ?? '').trim();
      section.onChange(trimmed ? trimmed : null);
    }
    dirtyInputKeys.current.clear();
  };

  const handleReset = () => {
    clearDebounceTimers();
    dirtyInputKeys.current.clear();
    setDrafts({});
    setTagSearchReset((value) => value + 1);
    onReset();
  };

  const handleApply = () => {
    flushInputDrafts();
    onApply?.();
  };

  const applyButton = (
    <BottomSheetAction label="应用" accessibilityLabel="应用筛选" onPress={handleApply} />
  );

  const content = (
    <>
      {header}
      {sections.map((section) => {
        if (layout === 'summary' && editingKey !== section.key) return null;
        const inputStyle = {
          backgroundColor: isDark ? colors.input : colors.cardMuted,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.inputBorder,
          paddingHorizontal: 12,
          height: 42,
          fontSize: 14,
          color: colors.text,
        } as const;
        const allOptions = section.options ?? [];
        const query = (drafts[section.key] ?? '').trim().toLocaleLowerCase();
        const options = section.searchPlaceholder && query
          ? allOptions.filter((option) => option.label.toLocaleLowerCase().includes(query))
          : allOptions;

        const selectedValues = section.values ?? (section.value != null ? [section.value] : []);
        const selectedSet = new Set(selectedValues);
        const showAllChip = !section.input;
        const showSearchPicker = Boolean(section.artistSearch || section.eventSearch || section.searchPlaceholder);
        const collapsible = layout === 'sections' && section.collapsedSummary !== undefined;
        const expanded = !collapsible || expandedSections.includes(section.key);

        return (
          <View key={section.key} style={{ marginBottom: 18 }}>
            {collapsible ? <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={section.title}
              accessibilityState={{ expanded }}
              onPress={() => setExpandedSections((keys) => expanded ? keys.filter((key) => key !== section.key) : [...keys, section.key])}
              style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12,
                paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.card, marginBottom: expanded ? 10 : 0 }}
            >
              <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>{section.title}</Text>
              <Text numberOfLines={1} style={{ flex: 1, textAlign: 'right', fontSize: 13, color: colors.textSecondary }}>{section.collapsedSummary}</Text>
              <AppIcon name="chevron" variant={expanded ? 'up' : 'down'} size={16} color={colors.textSecondary} />
            </TouchableOpacity> : layout === 'sections' ? <Text style={{ fontSize: 13, fontWeight: '700', color: subText, marginBottom: 10 }}>
              {section.title}
            </Text> : null}

            {expanded ? <>

            {section.beforeContent ? (
              <View style={{ marginBottom: 10 }}>{section.beforeContent}</View>
            ) : null}

            {section.artistSearch ? (
              <ArtistSearchPicker
                artists={section.artistSearch.artists}
                lookup={section.artistSearch.lookup}
                selectedIds={selectedValues}
                oshiArtistId={section.artistSearch.oshiArtistId}
                isDark={isDark}
                searchValue={drafts[section.key] ?? ''}
                onSearchChange={(text) => setDrafts((prev) => ({ ...prev, [section.key]: text }))}
                parentNameMap={section.artistSearch.parentNameMap}
                placeholder={section.artistSearch.placeholder}
                typePreference={section.artistSearch.typePreference}
                inputVariant="bottomSheet"
                selectedLabel="已选中"
                maxHeight={236}
                extraSelectedRows={section.artistSearch.extraSelectedRows}
                onSelectArtist={(artist) => {
                  if (section.multiple) {
                    section.onValuesChange?.([...selectedValues, artist.id]);
                  } else {
                    setSectionValue(section, artist.id);
                  }
                }}
                onRemoveArtist={(artist) => {
                  if (section.multiple) {
                    section.onValuesChange?.(selectedValues.filter((value) => value !== artist.id));
                  } else {
                    setSectionValue(section, null);
                  }
                }}
                onRemoveExtraSelectedRow={(id) => {
                  if (section.multiple) {
                    section.onValuesChange?.(selectedValues.filter((value) => value !== id));
                  } else {
                    setSectionValue(section, null);
                  }
                }}
              />
            ) : null}

            {section.eventSearch ? (
              <EventSearchPicker
                events={section.eventSearch.events}
                selectedIds={selectedValues}
                searchValue={drafts[section.key] ?? ''}
                onSearchChange={(text) => setDrafts((prev) => ({ ...prev, [section.key]: text }))}
                onSelect={(id) => {
                  if (section.multiple) section.onValuesChange?.([...selectedValues, id]);
                  else setSectionValue(section, id);
                }}
                onRemove={(id) => {
                  if (section.multiple) section.onValuesChange?.(selectedValues.filter((value) => value !== id));
                  else setSectionValue(section, null);
                }}
              />
            ) : null}

            {section.searchPlaceholder ? (() => {
              const selectedOptions = allOptions.filter((option) => selectedSet.has(option.value));
              const candidates = layout === 'summary' ? options : options.filter((option) => !selectedSet.has(option.value));
              const visibleCandidates = candidates.slice(0, query ? 80 : 32);
              const toggle = (value: string) => {
                const selected = selectedSet.has(value);
                if (section.multiple) {
                  section.onValuesChange?.(selected ? selectedValues.filter((id) => id !== value) : [...selectedValues, value]);
                } else setSectionValue(section, selected ? null : value);
              };
              return <>
                {layout !== 'summary' && selectedOptions.length ? <View style={{ marginBottom: 10 }}>
                  <Text style={{ marginBottom: 6, fontSize: 12, fontWeight: '700', color: colors.textSecondary }}>已选中</Text>
                  <ChekiTagOptionList options={selectedOptions} selected onPress={toggle} />

                </View> : null}
                <SearchCreateField key={tagSearchReset} preserveComposition searchValue={drafts[section.key] ?? ''} onSearchChange={(text) => setDrafts((prev) => ({ ...prev, [section.key]: text }))}
                  placeholder={section.searchPlaceholder} inputVariant="bottomSheet" />
                <ChekiTagOptionList options={visibleCandidates} selectedValues={layout === 'summary' ? selectedValues : undefined} onPress={toggle}>
                  {!candidates.length ? <Text style={{ padding: 14, textAlign: 'center', fontSize: 13, color: colors.textMuted }}>{query ? '没有匹配的标签' : '暂无可选标签'}</Text> : null}
                  {candidates.length > visibleCandidates.length ? <Text style={{ padding: 12, textAlign: 'center', fontSize: 12, color: colors.textMuted }}>还有 {candidates.length - visibleCandidates.length} 个标签，输入关键词继续筛选</Text> : null}
                </ChekiTagOptionList>
              </>;
            })() : null}

            {section.input ? (
              <BottomSheetTextInput
                style={{ ...inputStyle, marginBottom: options.length > 0 ? 10 : 0 }}
                placeholder={section.input.placeholder}
                placeholderTextColor={colors.placeholder}
                value={drafts[section.key] ?? ''}
                onChangeText={(text) => {
                  dirtyInputKeys.current.add(section.key);
                  setDrafts((prev) => ({ ...prev, [section.key]: text }));
                  const trimmed = text.trim();
                  const existing = debounceTimers.current[section.key];
                  if (existing) clearTimeout(existing);
                  debounceTimers.current[section.key] = setTimeout(() => {
                    section.onChange(trimmed ? trimmed : null);
                    dirtyInputKeys.current.delete(section.key);
                    delete debounceTimers.current[section.key];
                  }, 300);
                }}
                clearButtonMode="while-editing"
                autoCorrect={false}
                returnKeyType="search"
              />
            ) : null}

            {!showSearchPicker && section.chipGroups ? (
              <View style={{ gap: 12 }}>
                {section.chipGroups.map((group) => {
                  const groupSelected = group.values ?? (group.value != null ? [group.value] : []);
                  const groupSelectedSet = new Set(groupSelected);
                  return (
                    <View key={group.key}>
                      {group.title ? (
                        <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textSecondary, marginBottom: 8 }}>
                          {group.title}
                        </Text>
                      ) : null}
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                        {group.showAllChip ? (
                          <Chip
                            label={group.allLabel ?? '全部'}
                            active={groupSelected.length === 0}
                            isDark={isDark}
                            onPress={() => {
                              if (group.multiple) group.onValuesChange?.([]);
                              else group.onChange?.(null);
                            }}
                          />
                        ) : null}
                        {group.options.map((option) => {
                          const active = group.multiple
                            ? groupSelectedSet.has(option.value)
                            : group.value === option.value;
                          return (
                            <Chip
                              key={option.value}
                              label={option.label}
                              active={active}
                              isDark={isDark}
                              onPress={() => {
                                if (group.multiple) {
                                  const next = active
                                    ? groupSelected.filter((value) => value !== option.value)
                                    : [...groupSelected, option.value];
                                  group.onValuesChange?.(next);
                                } else if (active) {
                                  group.onChange?.(null);
                                } else {
                                  group.onChange?.(option.value);
                                }
                              }}
                            />
                          );
                        })}
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : !showSearchPicker && (options.length > 0 || showAllChip) ? (
              // 限制最多三行（chip 34 + gap 8），超出部分裁掉，靠输入找其余项
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {showAllChip ? (
                  <Chip
                    label={section.allLabel ?? '全部'}
                    active={selectedValues.length === 0}
                    isDark={isDark}
                    onPress={() => {
                      if (section.multiple) section.onValuesChange?.([]);
                      else setSectionValue(section, null);
                    }}
                  />
                ) : null}
                {options.map((option) => {
                  const active = section.multiple ? selectedSet.has(option.value) : section.value === option.value;
                  return (
                    <Chip
                      key={option.value}
                      label={option.label}
                      active={active}
                      isDark={isDark}
                      onPress={() => {
                        if (section.multiple) {
                          const next = active
                            ? selectedValues.filter((value) => value !== option.value)
                            : [...selectedValues, option.value];
                          section.onValuesChange?.(next);
                        } else if (active) {
                          setSectionValue(section, null);
                        } else {
                          setSectionValue(section, option.value);
                        }
                      }}
                    />
                  );
                })}
              </View>
            ) : null}
            </> : null}
          </View>
        );
      })}
    </>
  );

  return (
    <BottomSheetDialog
      visible={visible}
      title={layout === 'summary' && editingSection ? editingSection.title : title}
      onClose={onClose}
      onBack={layout === 'summary' && editingSection ? returnToSummary : undefined}
      headerLeading={layout === 'summary' && editingSection ? (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="返回筛选" onPress={returnToSummary}
          style={{ minWidth: 44, minHeight: 44, justifyContent: 'center' }}>
          <AppIcon name="chevron" variant="back" size={22} color={colors.accent} />
        </TouchableOpacity>
      ) : undefined}
      scrollable
      headerAccessory={layout === 'summary' && editingSection ? undefined : (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="重置筛选"
          onPress={handleReset}
          style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ fontSize: 14, fontWeight: '700', color: colors.accent }}>重置</Text>
        </TouchableOpacity>
      )}
      footer={onApply && !(layout === 'summary' && editingSection) ? applyButton : undefined}
      >
      {layout === 'summary' && !editingSection ? (
        <View style={{ backgroundColor: colors.card, borderRadius: 14, overflow: 'hidden' }}>
          {sections.map((section, index) => {
            const values = section.values ?? (section.value ? [section.value] : []);
            const labels = values.map((value) => section.options?.find((option) => option.value === value)?.label ?? '已删除的标签');
            const summary = labels.length > 2 ? `${labels.slice(0, 2).join('、')} +${labels.length - 2}` : labels.join('、') || '不限';
            return <TouchableOpacity key={section.key} accessibilityRole="button" accessibilityLabel={`${section.title}，${summary}`}
              onPress={() => setEditingKey(section.key)}
              style={{ minHeight: 56, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12,
                borderBottomWidth: index < sections.length - 1 ? 1 : 0, borderBottomColor: colors.divider }}>
              <Text style={{ fontSize: 14, color: colors.text }}>{section.title}</Text>
              <Text numberOfLines={2} style={{ flex: 1, textAlign: 'right', fontSize: 13, color: colors.textSecondary }}>{summary}</Text>
              <AppIcon name="chevron" size={16} color={colors.textMuted} />
            </TouchableOpacity>;
          })}
        </View>
      ) : content}
    </BottomSheetDialog>
  );
}
