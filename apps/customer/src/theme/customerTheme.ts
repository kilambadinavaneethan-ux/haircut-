import { darkTheme, lightTheme, type UITheme } from '@quickcut/ui';

export type CustomerThemePreference = 'system' | 'light' | 'dark';
export type ResolvedThemeMode = 'light' | 'dark';

/**
 * Resolves the effective Light/Dark mode across all 6 combinations:
 *   Phone Light + System = Light
 *   Phone Dark  + System = Dark
 *   Phone Light + Dark   = Dark
 *   Phone Dark  + Light  = Light
 *   Phone Light + Light  = Light
 *   Phone Dark  + Dark   = Dark
 */
export function resolveCustomerThemeMode(
  preference: CustomerThemePreference,
  systemScheme: 'light' | 'dark' | null | undefined
): ResolvedThemeMode {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  return systemScheme === 'dark' ? 'dark' : 'light';
}

export const CUSTOMER_LIGHT_PALETTE = {
  background: '#FAF7F2',
  card: '#FFFFFF',
  elevated: '#FFFFFF',
  navigation: '#3B2118',
  primary: '#3B2118',
  primaryDeep: '#28150C',
  primarySoft: '#4E2E1F',
  accent: '#E4BA68',
  accentForeground: '#21130D',
  accentSoft: 'rgba(228, 186, 104, 0.18)',
  accentBorder: 'rgba(228, 186, 104, 0.42)',
  textPrimary: '#211A17',
  textSecondary: '#716762',
  textMuted: '#8B7E74',
  border: '#E5DDD2',
  inputBg: '#FFFFFF',
  chipBg: '#F3ECE2',
  success: '#2E7D32',
  warning: '#B45309',
  error: '#C62828',
  disabled: '#C7BBB0',
  skeletonBase: '#EFE9DF',
  skeletonHighlight: '#F9F6F0',
  headerBg: '#3B2118',
  headerText: '#FFFFFF',
  headerSubtext: '#DCCCB8'
} as const;

export const CUSTOMER_DARK_PALETTE = {
  background: '#12100F',
  card: '#211B18',
  elevated: '#2B221E',
  navigation: '#241914',
  primary: '#E4BA68',
  primaryDeep: '#18120F',
  primarySoft: '#332721',
  accent: '#E4BA68',
  accentForeground: '#21130D',
  accentSoft: 'rgba(228, 186, 104, 0.2)',
  accentBorder: 'rgba(228, 186, 104, 0.45)',
  textPrimary: '#FFF8EF',
  textSecondary: '#D8C8BD',
  textMuted: '#B8AAA1',
  border: '#49372C',
  inputBg: '#2B221E',
  chipBg: '#2B221E',
  success: '#70CF91',
  warning: '#FFD180',
  error: '#FF8585',
  disabled: '#5A493E',
  skeletonBase: '#211B18',
  skeletonHighlight: '#2B221E',
  headerBg: '#211B18',
  headerText: '#FFF8EF',
  headerSubtext: '#D8C8BD'
} as const;

export type CustomerPalette = {
  readonly [K in keyof typeof CUSTOMER_LIGHT_PALETTE]: string;
};

export function getCustomerPalette(mode: ResolvedThemeMode): CustomerPalette {
  return mode === 'dark' ? CUSTOMER_DARK_PALETTE : CUSTOMER_LIGHT_PALETTE;
}

export const customerLightTheme: UITheme = {
  ...lightTheme,
  mode: 'light',
  colors: {
    ...lightTheme.colors,
    background: CUSTOMER_LIGHT_PALETTE.background,
    surface: CUSTOMER_LIGHT_PALETTE.card,
    elevatedSurface: CUSTOMER_LIGHT_PALETTE.elevated,
    surfaceMuted: '#F3ECE2',
    surfaceSubtle: '#ECE3D6',
    headerBackground: CUSTOMER_LIGHT_PALETTE.headerBg,
    navigationBackground: CUSTOMER_LIGHT_PALETTE.navigation,
    navigationBorder: CUSTOMER_LIGHT_PALETTE.accentBorder,
    activeTabBackground: CUSTOMER_LIGHT_PALETTE.accent,
    activeTabText: CUSTOMER_LIGHT_PALETTE.accentForeground,
    inactiveTabText: '#DCCCB8',
    border: CUSTOMER_LIGHT_PALETTE.border,
    borderSubtle: '#EDE6DC',
    borderStrong: '#D3C7B8',
    text: CUSTOMER_LIGHT_PALETTE.textPrimary,
    primaryText: CUSTOMER_LIGHT_PALETTE.textPrimary,
    textSecondary: CUSTOMER_LIGHT_PALETTE.textSecondary,
    secondaryText: CUSTOMER_LIGHT_PALETTE.textSecondary,
    textMuted: CUSTOMER_LIGHT_PALETTE.textMuted,
    mutedText: CUSTOMER_LIGHT_PALETTE.textMuted,
    ink: CUSTOMER_LIGHT_PALETTE.primary,
    onInk: '#FFFFFF',
    onInkMuted: '#DCCCB8',
    accent: CUSTOMER_LIGHT_PALETTE.accent,
    onAccent: CUSTOMER_LIGHT_PALETTE.accentForeground,
    accentForeground: CUSTOMER_LIGHT_PALETTE.accentForeground,
    inputBackground: CUSTOMER_LIGHT_PALETTE.inputBg,
    placeholder: CUSTOMER_LIGHT_PALETTE.textMuted,
    icon: CUSTOMER_LIGHT_PALETTE.primary,
    link: CUSTOMER_LIGHT_PALETTE.primary,
    buttonBackground: CUSTOMER_LIGHT_PALETTE.primary,
    buttonText: '#FFFFFF',
    disabled: CUSTOMER_LIGHT_PALETTE.disabled,
    mapControls: '#FFFFFF',
    status: {
      ...lightTheme.colors.status,
      success: {
        ...lightTheme.colors.status.success,
        text: CUSTOMER_LIGHT_PALETTE.success,
        solid: CUSTOMER_LIGHT_PALETTE.success
      },
      danger: {
        ...lightTheme.colors.status.danger,
        text: CUSTOMER_LIGHT_PALETTE.error,
        solid: CUSTOMER_LIGHT_PALETTE.error
      }
    }
  }
};

export const customerDarkTheme: UITheme = {
  ...darkTheme,
  mode: 'dark',
  colors: {
    ...darkTheme.colors,
    background: CUSTOMER_DARK_PALETTE.background,
    surface: CUSTOMER_DARK_PALETTE.card,
    elevatedSurface: CUSTOMER_DARK_PALETTE.elevated,
    surfaceMuted: CUSTOMER_DARK_PALETTE.elevated,
    surfaceSubtle: '#332721',
    headerBackground: CUSTOMER_DARK_PALETTE.headerBg,
    navigationBackground: CUSTOMER_DARK_PALETTE.navigation,
    navigationBorder: CUSTOMER_DARK_PALETTE.border,
    activeTabBackground: CUSTOMER_DARK_PALETTE.accent,
    activeTabText: CUSTOMER_DARK_PALETTE.accentForeground,
    inactiveTabText: CUSTOMER_DARK_PALETTE.textSecondary,
    border: CUSTOMER_DARK_PALETTE.border,
    borderSubtle: '#352A23',
    borderStrong: '#5E4B3E',
    text: CUSTOMER_DARK_PALETTE.textPrimary,
    primaryText: CUSTOMER_DARK_PALETTE.textPrimary,
    textSecondary: CUSTOMER_DARK_PALETTE.textSecondary,
    secondaryText: CUSTOMER_DARK_PALETTE.textSecondary,
    textMuted: CUSTOMER_DARK_PALETTE.textMuted,
    mutedText: CUSTOMER_DARK_PALETTE.textMuted,
    textInverse: '#12100F',
    ink: CUSTOMER_DARK_PALETTE.accent,
    onInk: CUSTOMER_DARK_PALETTE.accentForeground,
    onInkMuted: CUSTOMER_DARK_PALETTE.textSecondary,
    accent: CUSTOMER_DARK_PALETTE.accent,
    onAccent: CUSTOMER_DARK_PALETTE.accentForeground,
    accentForeground: CUSTOMER_DARK_PALETTE.accentForeground,
    accentSoft: CUSTOMER_DARK_PALETTE.accentSoft,
    accentBorder: CUSTOMER_DARK_PALETTE.accentBorder,
    inputBackground: CUSTOMER_DARK_PALETTE.inputBg,
    placeholder: CUSTOMER_DARK_PALETTE.textMuted,
    icon: CUSTOMER_DARK_PALETTE.accent,
    link: CUSTOMER_DARK_PALETTE.accent,
    buttonBackground: CUSTOMER_DARK_PALETTE.accent,
    buttonText: CUSTOMER_DARK_PALETTE.accentForeground,
    disabled: CUSTOMER_DARK_PALETTE.disabled,
    mapControls: CUSTOMER_DARK_PALETTE.navigation,
    status: {
      success: {
        bg: 'rgba(112, 207, 145, 0.14)',
        border: 'rgba(112, 207, 145, 0.35)',
        text: CUSTOMER_DARK_PALETTE.success,
        solid: CUSTOMER_DARK_PALETTE.success
      },
      warning: {
        bg: 'rgba(255, 209, 128, 0.16)',
        border: 'rgba(255, 209, 128, 0.38)',
        text: CUSTOMER_DARK_PALETTE.warning,
        solid: CUSTOMER_DARK_PALETTE.warning
      },
      danger: {
        bg: 'rgba(255, 133, 133, 0.14)',
        border: 'rgba(255, 133, 133, 0.38)',
        text: CUSTOMER_DARK_PALETTE.error,
        solid: CUSTOMER_DARK_PALETTE.error
      },
      info: {
        bg: 'rgba(147, 197, 253, 0.14)',
        border: 'rgba(147, 197, 253, 0.35)',
        text: '#BFDBFE',
        solid: '#60A5FA'
      }
    }
  }
};
