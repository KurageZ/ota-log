import { useContentWidth } from '../utils/contentWidth';
import { useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { useAppTheme } from '../theme/appTheme';
import { useWindowMode } from '../utils/windowMode';
import { getAdaptiveContentWidth } from './adaptive/AppContainers';
import { getTrendLabelIndices, getTrendValueLabelIndices } from '../utils/statsDateRange';

const STATS_SURFACE_CARD_PADDING = 16;
const TREND_CHART_MAX_WIDTH = 720;
const TREND_VALUE_LABEL_WIDTH = 24;

export function TrendBarChart({
  counts,
  labels,
  colors,
  activeColor,
  prioritizeDataLabels = false,
  showAllLabels = false,
  showBarValues = false,
}: {
  counts: number[];
  labels: string[];
  colors: ReturnType<typeof useAppTheme>['colors'];
  activeColor?: string;
  prioritizeDataLabels?: boolean;
  showAllLabels?: boolean;
  showBarValues?: boolean;
}) {
  const screenWidth = useContentWidth();
  const { fontScale } = useWindowDimensions();
  const { mode } = useWindowMode();
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const maxCount = Math.max(...counts, 1);
  const barColor = activeColor ?? colors.accent;
  const visibleLabelIndices = getTrendLabelIndices(labels.length, counts, {
    prioritizeData: prioritizeDataLabels,
    showAll: showAllLabels,
  });
  const dense = counts.length > 12;
  const valueLabelWidth = dense && showBarValues
    ? Math.ceil(TREND_VALUE_LABEL_WIDTH * Math.max(1, fontScale))
    : TREND_VALUE_LABEL_WIDTH;
  const valueLabelLineHeight = Math.ceil(12 * Math.max(1, fontScale));
  const fallbackWidth = Math.max(
    0,
    getAdaptiveContentWidth(screenWidth, mode, 'dashboard') - STATS_SURFACE_CARD_PADDING * 2,
  );
  const chartContentWidth = Math.min(
    measuredWidth || fallbackWidth,
    TREND_CHART_MAX_WIDTH,
  );
  const denseSlotWidth = counts.length > 0
    ? (chartContentWidth - Math.max(0, counts.length - 1)) / counts.length
    : 0;
  const denseValueLabelGap = dense && showBarValues && denseSlotWidth > 0
    ? Math.max(1, Math.ceil(valueLabelWidth / denseSlotWidth))
    : 1;
  const visibleValueIndices = getTrendValueLabelIndices(counts, dense ? denseValueLabelGap : 1, {
    suppressCollisions: dense && showBarValues,
  });
  const axisLabelWidth = dense ? 18 : 20;
  const chartHeight = Math.max(
    dense ? (showBarValues ? 88 : 68) : 88,
    valueLabelLineHeight + 6 + 60,
  );

  const getAxisLabel = (label: string) => {
    if (prioritizeDataLabels && label.includes('/')) {
      return label.slice(label.lastIndexOf('/') + 1);
    }
    return label.replace('月', '');
  };

  return (
    <View
      onLayout={({ nativeEvent }) => {
        const nextWidth = nativeEvent.layout.width;
        setMeasuredWidth((current) => Math.abs(current - nextWidth) < 0.5 ? current : nextWidth);
      }}
      style={{ width: '100%', maxWidth: TREND_CHART_MAX_WIDTH, alignSelf: 'center' }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: chartHeight, gap: dense ? 1 : 4 }}>
        {counts.map((count, index) => {
          const pct = count / maxCount;
          return (
            <View key={index} style={{ flex: 1, alignItems: 'center', minWidth: 6 }}>
              {(!dense || showBarValues) ? (
                <Text
                  numberOfLines={1}
                  style={{
                    width: valueLabelWidth,
                    minWidth: valueLabelWidth,
                    flexShrink: 0,
                    fontSize: dense ? 9 : 10,
                    lineHeight: valueLabelLineHeight,
                    fontWeight: '700',
                    color: count > 0 ? colors.textSecondary : colors.textMuted,
                    marginBottom: 6,
                    textAlign: 'center',
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {count > 0 && visibleValueIndices.has(index) ? count : ''}
                </Text>
              ) : null}
              <View
                style={{
                  width: dense ? '62%' : '100%',
                  maxWidth: dense ? 12 : undefined,
                  height: count > 0 ? Math.max(dense ? 4 : 6, pct * 60) : dense ? 2 : 6,
                  borderRadius: count > 0 ? (dense ? 3 : 4) : 1,
                  backgroundColor: count > 0 ? barColor : colors.inputBorder,
                  opacity: count > 0 || !dense ? 1 : 0.45,
                }}
              />
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', marginTop: 8, gap: dense ? 1 : 4 }}>
        {labels.map((label, index) => (
          <View key={index} style={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
            <Text
              numberOfLines={1}
              ellipsizeMode="clip"
              style={{
                width: axisLabelWidth,
                fontSize: 8,
                fontWeight: '500',
                color: colors.textMuted,
                lineHeight: 12,
                textAlign: 'center',
                flexShrink: 0,
              }}
            >
              {visibleLabelIndices.has(index) ? getAxisLabel(label) : ''}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

