import { COLORS, RADIUS, SHADOWS } from '@quickcut/shared';

/**
 * Customer app theme tokens anchored to QuickCut's matte-black + warm-gold palette.
 * Changing `accent` updates all primary highlights, active pills, and selected states.
 */
export const theme = {
  background: COLORS.dark.bg.primary,
  surface: COLORS.dark.bg.secondary,
  surface2: COLORS.dark.bg.tertiary,
  surfaceElevated: COLORS.dark.bg.elevated,
  border: COLORS.dark.border.default,
  borderSubtle: COLORS.dark.border.subtle,
  borderStrong: COLORS.dark.border.strong,
  textPrimary: COLORS.dark.text.primary,
  textSecondary: COLORS.dark.text.secondary,
  textMuted: COLORS.dark.text.muted,
  accent: COLORS.brand.gold,
  accentText: COLORS.brand.espresso,
  accentSoft: 'rgba(200, 169, 110, 0.14)',
  success: '#22C55E',
  successBg: COLORS.dark.status.success.bg,
  warning: '#FACC15',
  warningBg: '#2D1F0E',
  danger: COLORS.dark.status.error.default,
  dangerBg: COLORS.dark.status.error.bg,
  radii: {
    sm: RADIUS.sm,
    md: RADIUS.md,
    lg: RADIUS.lg,
    xl: RADIUS.xl,
    pill: RADIUS.full
  },
  shadow: {
    sm: SHADOWS.sm,
    md: SHADOWS.md,
    lg: SHADOWS.lg
  }
} as const;

export type AppTheme = typeof theme;
