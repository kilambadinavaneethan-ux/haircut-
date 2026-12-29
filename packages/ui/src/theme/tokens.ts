import type { ComponentProps } from 'react';
import type Ionicons from '@expo/vector-icons/Ionicons';
import {
  ANIMATION,
  COLORS,
  COMPONENT_HEIGHTS,
  ICON_SIZES,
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
  elevatedSurface: string;
  surfaceMuted: string;
  surfaceSubtle: string;
  headerBackground: string;
  navigationBackground: string;
  navigationBorder: string;
  activeTabBackground: string;
  activeTabText: string;
  inactiveTabText: string;
  border: string;
  borderSubtle: string;
  borderStrong: string;
  text: string;
  primaryText: string;
  textSecondary: string;
  secondaryText: string;
  textMuted: string;
  mutedText: string;
  textInverse: string;
  ink: string;
  onInk: string;
  onInkMuted: string;
  accent: string;
  onAccent: string;
  accentForeground: string;
  accentSoft: string;
  accentBorder: string;
  inputBackground: string;
  placeholder: string;
  icon: string;
  link: string;
  buttonBackground: string;
  buttonText: string;
  disabled: string;
  mapControls: string;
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
  iconSizes: typeof ICON_SIZES;
  componentHeights: typeof COMPONENT_HEIGHTS;
  shadows: typeof LIGHT_SHADOWS;
  animation: typeof ANIMATION;
}

function buildTheme(mode: UITheme['mode']): UITheme {
  const light = COLORS[mode];
  const dark = mode === 'dark';
  const ink = dark ? light.text.primary : light.brand.espresso;
  const onInk = dark ? light.bg.primary : light.brand.cream;
  const onInkMuted = dark ? light.bg.tertiary : LIGHT_DERIVED_COLORS.inkMuted;
  return {
    mode,
    colors: {
      background: light.bg.primary,
      surface: light.bg.elevated,
      elevatedSurface: light.bg.secondary,
      surfaceMuted: light.bg.secondary,
      surfaceSubtle: light.bg.tertiary,
      headerBackground: light.bg.elevated,
      navigationBackground: ink,
      navigationBorder: LIGHT_DERIVED_COLORS.accentBorder,
      activeTabBackground: light.brand.gold,
      activeTabText: light.brand.espresso,
      inactiveTabText: onInkMuted,
      border: light.border.default,
      borderSubtle: light.border.subtle,
      borderStrong: light.border.strong,
      text: light.text.primary,
      primaryText: light.text.primary,
      textSecondary: light.text.secondary,
      secondaryText: light.text.secondary,
      textMuted: light.text.muted,
      mutedText: light.text.muted,
      textInverse: light.text.inverse,
      ink,
      onInk,
      onInkMuted,
      accent: light.brand.gold,
      onAccent: light.brand.espresso,
      accentForeground: light.brand.espresso,
      accentSoft: dark ? light.bg.tertiary : LIGHT_DERIVED_COLORS.accentSoft,
      accentBorder: LIGHT_DERIVED_COLORS.accentBorder,
      inputBackground: light.bg.elevated,
      placeholder: light.text.muted,
      icon: ink,
      link: ink,
      buttonBackground: ink,
      buttonText: onInk,
      disabled: light.border.strong,
      mapControls: light.bg.elevated,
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
    iconSizes: ICON_SIZES,
    componentHeights: COMPONENT_HEIGHTS,
    shadows: LIGHT_SHADOWS,
    animation: ANIMATION
  };
}
export const lightTheme = buildTheme('light');
export const darkTheme = buildTheme('dark');
