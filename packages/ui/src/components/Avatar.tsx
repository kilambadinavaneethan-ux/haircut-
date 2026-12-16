import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { BRAND } from '@quickcut/shared';
import { useTheme } from '../theme';
import { AppText } from './AppText';

export type AvatarSize = 'sm' | 'md' | 'lg';
export type AvatarVariant = 'ink' | 'accent' | 'subtle';

export interface AvatarProps {
  name: string;
  size?: AvatarSize;
  variant?: AvatarVariant;
  style?: StyleProp<ViewStyle>;
}

function extractInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return BRAND.shortName;
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Avatar({ name, size = 'md', variant = 'ink', style }: AvatarProps) {
  const theme = useTheme();
  const dim = size === 'sm' ? 36 : size === 'lg' ? 60 : 44;

  const palette = {
    ink: {
      bg: theme.colors.ink,
      border: theme.colors.accent,
      fg: theme.colors.onInk
    },
    accent: {
      bg: theme.colors.accentSoft,
      border: theme.colors.accentBorder,
      fg: theme.colors.ink
    },
    subtle: {
      bg: theme.colors.surfaceMuted,
      border: theme.colors.border,
      fg: theme.colors.text
    }
  }[variant];

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`Avatar for ${name}`}
      style={[
        styles.circle,
        {
          width: dim,
          height: dim,
          borderRadius: dim / 2,
          backgroundColor: palette.bg,
          borderColor: palette.border
        },
        style
      ]}
    >
      <AppText
        variant={size === 'lg' ? 'heading' : size === 'sm' ? 'caption' : 'subheading'}
        weight="800"
        style={{ color: palette.fg }}
      >
        {extractInitials(name)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
