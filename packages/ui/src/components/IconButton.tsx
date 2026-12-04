import React from 'react';
import { StyleProp, StyleSheet, TouchableOpacity, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { IoniconName, useTheme } from '../theme';

export type IconButtonVariant = 'surface' | 'subtle' | 'ink' | 'accent' | 'ghost' | 'danger';

export interface IconButtonProps {
  icon: IoniconName;
  onPress: () => void;
  accessibilityLabel: string;
  variant?: IconButtonVariant;
  size?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function IconButton({
  icon,
  onPress,
  accessibilityLabel,
  variant = 'surface',
  size = 20,
  disabled = false,
  style
}: IconButtonProps) {
  const theme = useTheme();

  const palette = {
    surface: {
      bg: theme.colors.surface,
      border: theme.colors.border,
      fg: theme.colors.text
    },
    subtle: {
      bg: theme.colors.surfaceMuted,
      border: theme.colors.borderSubtle,
      fg: theme.colors.text
    },
    ink: {
      bg: theme.colors.ink,
      border: theme.colors.ink,
      fg: theme.colors.onInk
    },
    accent: {
      bg: theme.colors.accentSoft,
      border: theme.colors.accentBorder,
      fg: theme.colors.ink
    },
    ghost: {
      bg: 'transparent',
      border: 'transparent',
      fg: theme.colors.textSecondary
    },
    danger: {
      bg: theme.colors.status.danger.bg,
      border: theme.colors.status.danger.border,
      fg: theme.colors.status.danger.text
    }
  }[variant];

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      style={[
        styles.base,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderRadius: theme.radius.md
        },
        disabled && styles.disabled,
        style
      ]}
    >
      <Ionicons name={icon} size={size} color={palette.fg} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  base: {
    minWidth: 44,
    minHeight: 44,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  disabled: {
    opacity: 0.5
  }
});
