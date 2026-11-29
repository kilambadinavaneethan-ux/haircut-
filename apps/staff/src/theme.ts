import { COLORS, RADIUS, SHADOWS } from '@quickcut/shared';

/**
 * Staff App dark theme tokens aligned with QuickCut's matte-black and warm-gold palette.
 */
export const staffTheme = {
  background: COLORS.dark.bg.primary,
  surface: COLORS.dark.bg.secondary,
  surface2: COLORS.dark.bg.tertiary,
  surfaceElevated: COLORS.dark.bg.elevated,
  border: COLORS.dark.border.default,
  borderSubtle: COLORS.dark.border.subtle,
  borderStrong: COLORS.dark.border.strong,
  text: COLORS.dark.text.primary,
  textPrimary: COLORS.dark.text.primary,
  textSecondary: COLORS.dark.text.secondary,
  muted: COLORS.dark.text.muted,
  textMuted: COLORS.dark.text.muted,
  accent: COLORS.brand.gold,
  accentText: COLORS.brand.espresso,
  accentSoft: 'rgba(200, 169, 110, 0.14)',
  accentBorder: 'rgba(200, 169, 110, 0.35)',
  success: '#22C55E',
  successBg: 'rgba(34, 197, 94, 0.12)',
  successBorder: 'rgba(34, 197, 94, 0.32)',
  warning: '#FACC15',
  warningBg: 'rgba(250, 204, 21, 0.12)',
  warningBorder: 'rgba(250, 204, 21, 0.32)',
  danger: '#EF4444',
  dangerBg: 'rgba(239, 68, 68, 0.12)',
  dangerBorder: 'rgba(239, 68, 68, 0.32)',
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

export type StaffTheme = typeof staffTheme;
