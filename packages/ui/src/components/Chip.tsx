import React from 'react';
import { StyleProp, StyleSheet, TouchableOpacity, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { IoniconName, usePreferences, useTheme } from '../theme';
import { AppText } from './AppText';

export interface ChipProps {
  label: string;
  selected?: boolean;
  onPress: () => void;
  icon?: IoniconName;
  count?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Chip({
  label,
  selected = false,
  onPress,
  icon,
  count,
  disabled = false,
  style
}: ChipProps) {
  const theme = useTheme();
  const { t } = usePreferences();
  const localizedLabel = t(label);
  const fg = selected ? theme.colors.onInk : theme.colors.textSecondary;

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.82}
      accessibilityRole="button"
      accessibilityLabel={count !== undefined ? `${localizedLabel} (${count})` : localizedLabel}
      accessibilityState={{ selected, disabled }}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? theme.colors.ink : theme.colors.surface,
          borderColor: selected ? theme.colors.ink : theme.colors.border,
          borderRadius: theme.radius.full
        },
        disabled && styles.disabled,
        style
      ]}
    >
      {icon ? <Ionicons name={icon} size={14} color={fg} /> : null}
      <AppText variant="caption" weight={selected ? '700' : '600'} style={{ color: fg }}>
        {count !== undefined ? `${localizedLabel} (${count})` : localizedLabel}
      </AppText>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6
  },
  disabled: {
    opacity: 0.5
  }
});
