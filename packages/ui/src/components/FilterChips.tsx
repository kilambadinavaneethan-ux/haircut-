import React from 'react';
import { ScrollView, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { IoniconName } from '../theme';
import { Chip } from './Chip';

export interface FilterChipOption<T extends string> {
  key: T;
  label: string;
  count?: number;
  icon?: IoniconName;
}

export interface FilterChipsProps<T extends string> {
  options: readonly FilterChipOption<T>[];
  value: T;
  onChange: (next: T) => void;
  scrollable?: boolean;
  style?: StyleProp<ViewStyle>;
  chipStyle?: StyleProp<ViewStyle>;
}

export function FilterChips<T extends string>({
  options,
  value,
  onChange,
  scrollable = false,
  style,
  chipStyle
}: FilterChipsProps<T>) {
  const chips = options.map(opt => (
    <Chip
      key={opt.key}
      label={opt.label}
      count={opt.count}
      icon={opt.icon}
      selected={value === opt.key}
      onPress={() => onChange(opt.key)}
      style={chipStyle}
    />
  ));

  if (scrollable) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.scrollRow, style]}
      >
        {chips}
      </ScrollView>
    );
  }

  return <View style={[styles.wrapRow, style]}>{chips}</View>;
}

const styles = StyleSheet.create({
  scrollRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 2,
    paddingRight: 16
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  }
});
