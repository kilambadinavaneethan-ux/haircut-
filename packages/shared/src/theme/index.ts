/**
 * Trimmly Salon Design System
 *
 * Aesthetic: Premium Barbershop — warm, masculine, sophisticated.
 * Materials & Palette: Matte obsidian black, warm aged gold, rich dark espresso, clean vintage cream.
 */

export interface ThemeColorBg {
  primary: string;
  secondary: string;
  tertiary: string;
  elevated: string;
}

export interface ThemeColorText {
  primary: string;
  secondary: string;
  muted: string;
  inverse: string;
}

export interface ThemeColorBrand {
  gold: string;
  espresso: string;
  cream: string;
}

export interface StatusVariant {
  default: string;
  bg: string;
  text: string;
}

export interface ThemeColorStatus {
  success: StatusVariant;
  warning: StatusVariant;
  error: StatusVariant;
  info: StatusVariant;
}

export interface ThemeColorBorder {
  default: string;
  subtle: string;
  strong: string;
}

export interface ThemeColors {
  bg: ThemeColorBg;
  text: ThemeColorText;
  brand: ThemeColorBrand;
  status: ThemeColorStatus;
  border: ThemeColorBorder;
}

export const COLORS = {
  light: {
    bg: {
      primary: '#FAF7F2', // Warm linen / off-white cream
      secondary: '#F3ECE2', // Warm parchment surface
      tertiary: '#EAE0D3', // Warm muted container surface
      elevated: '#FFFFFF' // Clean elevated card surface
    },
    text: {
      primary: '#1C1713', // Rich deep espresso-black
      secondary: '#55483D', // Roasted cocoa
      muted: '#8C7D70', // Warm taupe gray
      inverse: '#FAF7F2' // Clean cream for dark surfaces
    },
    brand: {
      gold: '#C8A96E', // Warm refined gold / brass
      espresso: '#3C2415', // Rich dark roasted espresso
      cream: '#F5F0E8' // Clean warm vintage cream
    },
    status: {
      success: {
        default: '#2E7D32',
        bg: '#E8F5E9',
        text: '#1B5E20'
      },
      warning: {
        default: '#B45309',
        bg: '#FEF3C7',
        text: '#92400E'
      },
      error: {
        default: '#B91C1C',
        bg: '#FEE2E2',
        text: '#991B1B'
      },
      info: {
        default: '#8C6D38',
        bg: '#FDF8F0',
        text: '#5B441D'
      }
    },
    border: {
      default: '#E2D6C5', // Warm sand line
      subtle: '#EFE7DC', // Soft divider
      strong: '#C5B49E' // Distinct outline
    }
  },
  dark: {
    bg: {
      primary: '#121110', // Matte obsidian black
      secondary: '#1C1917', // Rich warm charcoal-espresso
      tertiary: '#292524', // Container surface
      elevated: '#352F2B' // Elevated card / modal surface
    },
    text: {
      primary: '#F5F0E8', // Warm barbershop cream
      secondary: '#C7BFB5', // Muted warm parchment
      muted: '#8E8478', // Warm stone / taupe
      inverse: '#121110' // Matte obsidian for badges
    },
    brand: {
      gold: '#C8A96E', // Warm refined gold / brass
      espresso: '#3C2415', // Rich dark roasted espresso
      cream: '#F5F0E8' // Clean warm vintage cream
    },
    status: {
      success: {
        default: '#34D399',
        bg: '#12261B',
        text: '#6EE7B7'
      },
      warning: {
        default: '#F59E0B',
        bg: '#2C1D07',
        text: '#FCD34D'
      },
      error: {
        default: '#EF4444',
        bg: '#2D1212',
        text: '#FCA5A5'
      },
      info: {
        default: '#C8A96E',
        bg: '#261F12',
        text: '#E6D3A7'
      }
    },
    border: {
      default: '#38322B', // Warm dark border
      subtle: '#26221D', // Very soft separator
      strong: '#544A3F' // Pronounced outline
    }
  },
  // Shared brand reference
  brand: {
    gold: '#C8A96E',
    espresso: '#3C2415',
    cream: '#F5F0E8'
  }
} as const;

export const MAP_LOCATE_COLORS = {
  surface: '#FFFFFF',
  border: 'rgba(0, 0, 0, 0.08)',
  inactive: '#5F6368',
  active: '#1A73E8'
} as const;

export const MAP_ROLE_PIN_COLORS = {
  customer: '#2563EB',
  staff: '#7C3AED',
  owner: '#D97706',
  admin: '#DC2626'
} as const;

export const SALON_TYPE_COLORS = {
  men: '#2563EB',
  women: '#7C3AED',
  unisex: '#C6923A',
  closed: '#6B7280'
} as const;

export const TYPOGRAPHY = {
  display: { fontSize: 32, fontWeight: '800' as const, lineHeight: 40 },
  title: { fontSize: 24, fontWeight: '700' as const, lineHeight: 32 },
  heading: { fontSize: 20, fontWeight: '600' as const, lineHeight: 28 },
  subheading: { fontSize: 17, fontWeight: '600' as const, lineHeight: 24 },
  body: { fontSize: 15, fontWeight: '400' as const, lineHeight: 22 },
  caption: { fontSize: 13, fontWeight: '400' as const, lineHeight: 18 },
  micro: { fontSize: 11, fontWeight: '500' as const, lineHeight: 16 }
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  '2xl': 24,
  '3xl': 32,
  '4xl': 40,
  '5xl': 48,
  '6xl': 64
} as const;

export const RADIUS = {
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
  full: 9999
} as const;

export const ICON_SIZES = {
  xs: 14,
  sm: 16,
  md: 20,
  lg: 24,
  xl: 28,
  '2xl': 32
} as const;

export const COMPONENT_HEIGHTS = {
  touchMin: 48,
  buttonSm: 40,
  buttonMd: 48,
  buttonLg: 52,
  input: 48,
  searchBar: 48,
  chip: 36,
  header: 56,
  tabBar: 68
} as const;

export const SHADOWS = {
  sm: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 3,
    elevation: 2
  },
  md: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
    elevation: 4
  },
  lg: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.26,
    shadowRadius: 12,
    elevation: 8
  }
} as const;

/**
 * Soft, low-opacity espresso-tinted shadows tailored for the light / white-mixed theme.
 */
export const LIGHT_SHADOWS = {
  sm: {
    shadowColor: COLORS.brand.espresso,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 1
  },
  md: {
    shadowColor: COLORS.brand.espresso,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.09,
    shadowRadius: 10,
    elevation: 3
  },
  lg: {
    shadowColor: COLORS.brand.espresso,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.13,
    shadowRadius: 18,
    elevation: 6
  }
} as const;

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Derived translucent surface/overlay tokens built strictly from COLORS.light.
 */
export const LIGHT_DERIVED_COLORS = {
  accentSoft: hexToRgba(COLORS.light.brand.gold, 0.16),
  accentBorder: hexToRgba(COLORS.light.brand.gold, 0.42),
  inkMuted: hexToRgba(COLORS.light.brand.cream, 0.72),
  overlay: hexToRgba(COLORS.light.text.primary, 0.55),
  statusBorders: {
    success: hexToRgba(COLORS.light.status.success.default, 0.35),
    warning: hexToRgba(COLORS.light.status.warning.default, 0.35),
    danger: hexToRgba(COLORS.light.status.error.default, 0.35),
    info: hexToRgba(COLORS.light.status.info.default, 0.35),
    neutral: COLORS.light.border.default
  }
} as const;

export const ANIMATION = {
  fast: 150,
  normal: 250,
  slow: 400,
  press: 100,
  feedback: 150,
  transition: 200,
  modal: 250,
  durations: {
    fast: 150,
    normal: 250,
    slow: 400,
    press: 100,
    feedback: 150,
    transition: 200,
    modal: 250
  }
} as const;

export type ColorScheme = 'light' | 'dark';
export type SemanticColors = ThemeColors;
export type TypographyScale = typeof TYPOGRAPHY;
export type SpacingScale = typeof SPACING;
export type RadiusScale = typeof RADIUS;
export type IconSizeScale = typeof ICON_SIZES;
export type ComponentHeightScale = typeof COMPONENT_HEIGHTS;
export type ShadowTokens = typeof SHADOWS;
export type AnimationTokens = typeof ANIMATION;

export interface QuickCutTheme {
  colors: ThemeColors;
  typography: TypographyScale;
  spacing: SpacingScale;
  radius: RadiusScale;
  iconSizes: IconSizeScale;
  componentHeights: ComponentHeightScale;
  shadows: ShadowTokens;
  animation: AnimationTokens;
  isDark: boolean;
}

/**
 * Returns complete theme tokens tailored for either dark (default) or light mode.
 */
export function getTheme(mode: ColorScheme = 'dark'): QuickCutTheme {
  return {
    colors: COLORS[mode],
    typography: TYPOGRAPHY,
    spacing: SPACING,
    radius: RADIUS,
    iconSizes: ICON_SIZES,
    componentHeights: COMPONENT_HEIGHTS,
    shadows: SHADOWS,
    animation: ANIMATION,
    isDark: mode === 'dark'
  };
}

export const THEME = {
  colors: COLORS,
  typography: TYPOGRAPHY,
  spacing: SPACING,
  radius: RADIUS,
  iconSizes: ICON_SIZES,
  componentHeights: COMPONENT_HEIGHTS,
  shadows: SHADOWS,
  animation: ANIMATION,
  getTheme
} as const;

/**
 * Trimmly Premium Pop-Up Design System Tokens (Light & Dark).
 * Matches brand specification without altering existing screen tokens.
 */
export const POPUP_THEME = {
  light: {
    primary: '#3C2117',
    primaryDark: '#321A13',
    gold: '#C9A968',
    goldLight: '#E6C581',
    background: '#FAF8F3',
    surface: '#FFFFFF',
    secondarySurface: '#F4EFE6',
    text: '#211C18',
    textSecondary: '#756B63',
    border: '#E8E0D5',
    overlay: 'rgba(33, 28, 24, 0.56)',
    success: { solid: '#217346', bg: '#E7F5ED', border: '#B6E2C8', text: '#175432' },
    error: { solid: '#B42318', bg: '#FEECEA', border: '#F6C0BA', text: '#8A1A11' },
    warning: { solid: '#A15C00', bg: '#FFF5E0', border: '#F2D399', text: '#7A4500' },
    info: { solid: '#285EA8', bg: '#EBF2FC', border: '#BBD1F2', text: '#1C447A' }
  },
  dark: {
    primary: '#E0BC78',
    primaryDark: '#C9A968',
    gold: '#E0BC78',
    goldLight: '#E6C581',
    background: '#15110F',
    surface: '#241B17',
    secondarySurface: '#30241E',
    text: '#FAF8F3',
    textSecondary: '#C8BBB1',
    border: '#49382F',
    overlay: 'rgba(10, 7, 6, 0.72)',
    success: { solid: '#34D399', bg: '#13291E', border: '#24523A', text: '#86EFAC' },
    error: { solid: '#F87171', bg: '#2F1715', border: '#5F2B26', text: '#FCA5A5' },
    warning: { solid: '#FBBF24', bg: '#2D210B', border: '#5E4416', text: '#FDE68A' },
    info: { solid: '#60A5FA', bg: '#142235', border: '#28456C', text: '#BFDBFE' }
  },
  animation: {
    openMs: 210,
    closeMs: 170,
    sheetRadius: 26,
    dialogRadius: 22
  },
  toastDurationsMs: {
    success: 2500,
    info: 3000,
    warning: 4000,
    error: 5000
  }
} as const;
