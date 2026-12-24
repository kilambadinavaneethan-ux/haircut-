import { useResponsiveLayout } from '../layout/responsive';
import React from 'react';
import { StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';
import { useTheme } from '../theme';

export interface CardProps {
  children: React.ReactNode;
  onPress?: () => void;
  highlighted?: boolean;
  muted?: boolean;
  padding?: number;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function Card({
  children,
  onPress,
  highlighted = false,
  muted = false,
  padding,
  accessibilityLabel,
  style
}: CardProps) {
  const theme = useTheme();
  const { gutter } = useResponsiveLayout();
  const cardStyle: ViewStyle = {
    backgroundColor: muted ? theme.colors.surfaceMuted : theme.colors.surface,
    borderColor: highlighted ? theme.colors.accentBorder : theme.colors.border,
    borderRadius: theme.radius.lg,
    padding: padding ?? Math.min(gutter, theme.spacing.lg),
    ...theme.shadows.sm
  };

  if (onPress) {
    return (
      <TouchableOpacity
        onPress={onPress}
        activeOpacity={0.86}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={[styles.base, cardStyle, style]}
      >
        {children}
      </TouchableOpacity>
    );
  }

  return <View style={[styles.base, cardStyle, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  base: {
    borderWidth: 1
  }
});
