import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { theme } from '../theme';

export type ShopFilterKey = 'all' | 'open' | 'short_wait' | 'no_wait';

interface FilterOption {
  key: ShopFilterKey;
  label: string;
}

const FILTER_OPTIONS: FilterOption[] = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Open now' },
  { key: 'short_wait', label: 'Short wait' },
  { key: 'no_wait', label: 'No wait' }
];

interface FilterChipsProps {
  activeFilter: ShopFilterKey;
  onSelectFilter: (filter: ShopFilterKey) => void;
}

export function FilterChips({ activeFilter, onSelectFilter }: FilterChipsProps) {
  return (
    <View style={styles.wrapper}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        keyboardShouldPersistTaps="handled"
      >
        {FILTER_OPTIONS.map((option) => {
          const isSelected = option.key === activeFilter;
          return (
            <TouchableOpacity
              key={option.key}
              style={[styles.chip, isSelected && styles.chipSelected]}
              onPress={() => onSelectFilter(option.key)}
              activeOpacity={0.8}
            >
              <Text style={[styles.chipText, isSelected && styles.chipTextSelected]}>
                {option.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginTop: 8
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingRight: 8
  },
  chip: {
    backgroundColor: theme.surface,
    borderRadius: theme.radii.pill,
    borderWidth: 1,
    borderColor: theme.border,
    paddingHorizontal: 14,
    paddingVertical: 7,
    ...theme.shadow.sm
  },
  chipSelected: {
    backgroundColor: theme.surfaceElevated,
    borderColor: theme.borderStrong
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.textMuted
  },
  chipTextSelected: {
    color: theme.textPrimary
  }
});
