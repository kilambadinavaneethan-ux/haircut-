import React from 'react';
import {
  ActivityIndicator,
  StyleProp,
  StyleSheet,
  TouchableOpacity,
  View,
  ViewStyle
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { IoniconName, usePreferences, useTheme } from '../theme';
import { AppText } from './AppText';

export type ButtonVariant = 'primary' | 'accent' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IoniconName;
  iconRight?: IoniconName;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label: sourceLabel,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  iconRight,
  loading = false,
  disabled = false,
  fullWidth = false,
  accessibilityLabel,
  style
}: ButtonProps) {
  const theme = useTheme();
  const label = usePreferences().t(sourceLabel);
  const isDisabled = disabled || loading;

  const palette = {
    primary: {
      bg: theme.colors.ink,
      border: theme.colors.ink,
      fg: theme.colors.onInk
    },
    accent: {
      bg: theme.colors.accent,
      border: theme.colors.accent,
      fg: theme.colors.onAccent
    },
    outline: {
      bg: theme.colors.surface,
      border: theme.colors.borderStrong,
      fg: theme.colors.text
    },
    ghost: {
      bg: 'transparent',
      border: 'transparent',
      fg: theme.colors.ink
    },
    danger: {
      bg: theme.colors.status.danger.bg,
      border: theme.colors.status.danger.border,
      fg: theme.colors.status.danger.text
    }
  }[variant];

  const paddingVertical = size === 'sm' ? 9 : size === 'lg' ? 14 : 11;
  const paddingHorizontal = size === 'sm' ? 12 : size === 'lg' ? 20 : 16;

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={isDisabled}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={[
        styles.base,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderRadius: theme.radius.md,
          paddingVertical,
          paddingHorizontal
        },
        fullWidth && styles.fullWidth,
        isDisabled && styles.disabled,
        style
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.fg} />
      ) : (
        <View style={styles.contentRow}>
          {icon ? <Ionicons name={icon} size={17} color={palette.fg} /> : null}
          <AppText
            variant={size === 'sm' ? 'caption' : 'body'}
            weight="700"
            style={{ color: palette.fg, flexShrink: 1, textAlign: 'center' }}
          >
            {label}
          </AppText>
          {iconRight ? <Ionicons name={iconRight} size={17} color={palette.fg} /> : null}
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    minWidth: 48,
    maxWidth: '100%',
    flexShrink: 1,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  fullWidth: {
    width: '100%'
  },
  disabled: {
    opacity: 0.55
  },
  contentRow: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8
  }
});
