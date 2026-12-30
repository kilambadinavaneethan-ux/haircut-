import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type IoniconName, useTheme } from '../../theme';
import { AppText } from '../AppText';

export function QuickActionCard({
  icon,
  label,
  subtitle,
  badge,
  onPress
}: {
  icon: IoniconName;
  label: string;
  subtitle?: string;
  badge?: number;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        styles.card,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
      ]}
    >
      <View style={styles.topRow}>
        <View style={[styles.iconWrap, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name={icon} size={18} color={theme.colors.accent} />
        </View>
        {badge != null && badge > 0 ? (
          <View style={[styles.badge, { backgroundColor: theme.colors.accent }]}>
            <AppText variant="micro" weight="800" style={{ color: theme.colors.accentForeground }}>
              {badge}
            </AppText>
          </View>
        ) : null}
      </View>
      <AppText variant="caption" weight="700" color="primary">
        {label}
      </AppText>
      {subtitle ? (
        <AppText variant="micro" color="secondary" numberOfLines={1}>
          {subtitle}
        </AppText>
      ) : null}
    </Pressable>
  );
}

export function RecentSearchList({
  items,
  onSelect,
  onClear
}: {
  items: readonly string[];
  onSelect: (query: string) => void;
  onClear: () => void;
}) {
  const theme = useTheme();
  if (items.length === 0) return null;

  return (
    <View style={styles.recentWrap}>
      <View style={styles.recentHeader}>
        <AppText variant="micro" weight="700" color="secondary">
          RECENT SEARCHES
        </AppText>
        <Pressable onPress={onClear} hitSlop={8}>
          <AppText variant="micro" weight="700" style={{ color: theme.colors.link }}>
            Clear
          </AppText>
        </Pressable>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}
      >
        {items.map(term => (
          <Pressable
            key={term}
            onPress={() => onSelect(term)}
            style={[
              styles.chip,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
            ]}
          >
            <Ionicons name="time-outline" size={13} color={theme.colors.textMuted} />
            <AppText variant="micro" weight="600" color="primary">
              {term}
            </AppText>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 82,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 4
  },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  badge: { borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 },
  recentWrap: { gap: 6 },
  recentHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chipsRow: { gap: 8 },
  chip: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5
  }
});
