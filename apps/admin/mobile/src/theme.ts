import { COLORS, RADIUS, SHADOWS } from '@quickcut/shared';

/**
 * Admin mobile theme tokens aligned with Customer & Owner mobile apps
 * (matte obsidian black + warm aged gold).
 */
export const adminTheme = {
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
  successBg: COLORS.dark.status.success.bg,
  successBorder: 'rgba(34, 197, 94, 0.35)',
  warning: '#FACC15',
  warningBg: '#2D1F0E',
  warningBorder: 'rgba(245, 158, 11, 0.4)',
  danger: COLORS.dark.status.error.default,
  dangerBg: COLORS.dark.status.error.bg,
  dangerBorder: 'rgba(239, 68, 68, 0.4)',
  info: '#60A5FA',
  infoBg: 'rgba(59, 130, 246, 0.14)',
  infoBorder: 'rgba(59, 130, 246, 0.35)',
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

export type AdminTheme = typeof adminTheme;
