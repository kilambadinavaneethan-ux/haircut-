import { useResponsiveLayout } from '../layout/responsive';
import React from 'react';
import { StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';
import { useTheme } from '../theme';

export type CardVariant = 'default' | 'elevated' | 'outlined' | 'muted' | 'accent';

export interface CardProps {
  children: React.ReactNode;
  onPress?: () => void;
  variant?: CardVariant;
  highlighted?: boolean;
  muted?: boolean;
  padding?: number;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function Card({
  children,
  onPress,
  variant,
  highlighted = false,
  muted = false,
  padding,
  accessibilityLabel,
  style
}: CardProps) {
  const theme = useTheme();
  const { gutter } = useResponsiveLayout();
  const resolvedVariant: CardVariant =
    variant ?? (highlighted ? 'accent' : muted ? 'muted' : 'default');

  const variantStyle: ViewStyle = {
    default: {
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
      borderWidth: 1,
      ...theme.shadows.sm
    },
    elevated: {
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.borderSubtle,
      borderWidth: StyleSheet.hairlineWidth,
      ...theme.shadows.md
    },
    outlined: {
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.borderStrong,
      borderWidth: 1
    },
    muted: {
      backgroundColor: theme.colors.surfaceMuted,
      borderColor: theme.colors.borderSubtle,
      borderWidth: StyleSheet.hairlineWidth
    },
    accent: {
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.accentBorder,
      borderWidth: 1,
      ...theme.shadows.sm
    }
  }[resolvedVariant];

  const cardStyle: ViewStyle = {
    borderRadius: theme.radius.lg,
    padding: padding ?? Math.min(gutter, theme.spacing.lg),
    ...variantStyle
  };

  if (onPress) {
    return (
      <TouchableOpacity
        onPress={onPress}
        activeOpacity={0.86}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={[cardStyle, style]}
      >
        {children}
      </TouchableOpacity>
    );
  }

  return <View style={[cardStyle, style]}>{children}</View>;
}
