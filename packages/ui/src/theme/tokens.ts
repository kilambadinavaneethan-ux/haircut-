import type { ComponentProps } from 'react';
import type Ionicons from '@expo/vector-icons/Ionicons';
import {
  ANIMATION,
  COLORS,
  LIGHT_DERIVED_COLORS,
  LIGHT_SHADOWS,
  RADIUS,
  SPACING,
  TYPOGRAPHY
} from '@quickcut/shared';

export type IoniconName = ComponentProps<typeof Ionicons>['name'];

export interface SemanticStatusToken {
  bg: string;
  border: string;
  text: string;
  solid: string;
}

export interface UIThemeColors {
  background: string;
  surface: string;
  surfaceMuted: string;
  surfaceSubtle: string;
  border: string;
  borderSubtle: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  textInverse: string;
  ink: string;
  onInk: string;
  onInkMuted: string;
  accent: string;
  onAccent: string;
  accentSoft: string;
  accentBorder: string;
  overlay: string;
  status: {
    success: SemanticStatusToken;
    warning: SemanticStatusToken;
    danger: SemanticStatusToken;
    info: SemanticStatusToken;
  };
}

export interface UITheme {
  mode: 'light' | 'dark';
  colors: UIThemeColors;
  typography: typeof TYPOGRAPHY;
  spacing: typeof SPACING;
  radius: typeof RADIUS;
  shadows: typeof LIGHT_SHADOWS;
  animation: typeof ANIMATION;
}

function buildTheme(mode: UITheme['mode']): UITheme {
  const light = COLORS[mode];
  const dark = mode === 'dark';
  return {
    mode,
    colors: {
      background: light.bg.primary,
      surface: light.bg.elevated,
      surfaceMuted: light.bg.secondary,
      surfaceSubtle: light.bg.tertiary,
      border: light.border.default,
      borderSubtle: light.border.subtle,
      borderStrong: light.border.strong,
      text: light.text.primary,
      textSecondary: light.text.secondary,
      textMuted: light.text.muted,
      textInverse: light.text.inverse,
      ink: dark ? light.text.primary : light.brand.espresso,
      onInk: dark ? light.bg.primary : light.brand.cream,
      onInkMuted: dark ? light.bg.tertiary : LIGHT_DERIVED_COLORS.inkMuted,
      accent: light.brand.gold,
      onAccent: light.brand.espresso,
      accentSoft: dark ? light.bg.tertiary : LIGHT_DERIVED_COLORS.accentSoft,
      accentBorder: LIGHT_DERIVED_COLORS.accentBorder,
      overlay: LIGHT_DERIVED_COLORS.overlay,
      status: {
        success: {
          bg: light.status.success.bg,
          border: LIGHT_DERIVED_COLORS.statusBorders.success,
          text: light.status.success.text,
          solid: light.status.success.default
        },
        warning: {
          bg: light.status.warning.bg,
          border: LIGHT_DERIVED_COLORS.statusBorders.warning,
          text: light.status.warning.text,
          solid: light.status.warning.default
        },
        danger: {
          bg: light.status.error.bg,
          border: LIGHT_DERIVED_COLORS.statusBorders.danger,
          text: light.status.error.text,
          solid: light.status.error.default
        },
        info: {
          bg: light.status.info.bg,
          border: LIGHT_DERIVED_COLORS.statusBorders.info,
          text: light.status.info.text,
          solid: light.status.info.default
        }
      }
    },
    typography: TYPOGRAPHY,
    spacing: SPACING,
    radius: RADIUS,
    shadows: LIGHT_SHADOWS,
    animation: ANIMATION
  };
}
export const lightTheme = buildTheme('light');
export const darkTheme = buildTheme('dark');
