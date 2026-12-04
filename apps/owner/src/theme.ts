import { COLORS, LIGHT_DERIVED_COLORS, RADIUS, TYPOGRAPHY } from '@quickcut/shared';

const light = COLORS.light;

const DERIVED_WEB_CSS_VARS: Record<string, string> = {
  '--bg-page': light.bg.primary,
  '--bg-card': light.bg.elevated,
  '--bg-subtle': light.bg.secondary,
  '--bg-muted': light.bg.tertiary,
  '--bg-sidebar': light.brand.espresso,
  '--bg-sidebar-hover': `color-mix(in srgb, ${light.bg.elevated} 8%, ${light.brand.espresso})`,
  '--bg-sidebar-active': `color-mix(in srgb, ${light.brand.gold} 18%, ${light.brand.espresso})`,
  '--bg-sidebar-card': `color-mix(in srgb, ${light.text.primary} 42%, ${light.brand.espresso})`,

  '--text-primary': light.text.primary,
  '--text-secondary': light.text.secondary,
  '--text-muted': light.text.muted,
  '--text-inverse': light.bg.elevated,
  '--sidebar-text': light.brand.cream,
  '--sidebar-text-muted': LIGHT_DERIVED_COLORS.inkMuted,
  '--sidebar-text-active': light.bg.elevated,

  '--brand-gold': light.brand.gold,
  '--brand-gold-hover': `color-mix(in srgb, ${light.brand.gold} 88%, ${light.text.primary})`,
  '--brand-gold-light': LIGHT_DERIVED_COLORS.accentSoft,
  '--brand-gold-border': LIGHT_DERIVED_COLORS.accentBorder,
  '--brand-espresso': light.brand.espresso,

  '--border-color': light.border.default,
  '--border-subtle': light.border.subtle,
  '--border-strong': light.border.strong,
  '--border-focus': light.brand.gold,

  '--status-success': light.status.success.default,
  '--status-success-bg': light.status.success.bg,
  '--status-success-border': LIGHT_DERIVED_COLORS.statusBorders.success,

  '--status-warning': light.status.warning.default,
  '--status-warning-bg': light.status.warning.bg,
  '--status-warning-border': LIGHT_DERIVED_COLORS.statusBorders.warning,

  '--status-error': light.status.error.default,
  '--status-error-bg': light.status.error.bg,
  '--status-error-border': LIGHT_DERIVED_COLORS.statusBorders.danger,

  '--status-info': light.status.info.default,
  '--status-info-bg': light.status.info.bg,
  '--status-info-border': LIGHT_DERIVED_COLORS.statusBorders.info,

  '--overlay-bg': LIGHT_DERIVED_COLORS.overlay
};

/**
 * Generates and applies web CSS custom properties directly from COLORS.light
 * in @quickcut/shared so the web dashboard shares the exact mobile palette.
 */
export function applyOwnerWebThemeVariables(root?: HTMLElement | null): void {
  const target = root ?? (typeof document !== 'undefined' ? document.documentElement : null);
  if (!target) return;

  for (const [token, value] of Object.entries(DERIVED_WEB_CSS_VARS)) {
    target.style.setProperty(token, value);
  }
}

export const THEME = {
  colors: {
    bg: light.bg.primary,
    bgSubtle: light.bg.secondary,
    bgMuted: light.bg.tertiary,
    card: light.bg.elevated,
    sidebar: light.brand.espresso,
    sidebarCard: 'var(--bg-sidebar-card)',
    sidebarHover: 'var(--bg-sidebar-hover)',
    sidebarActive: 'var(--bg-sidebar-active)',
    sidebarDivider: 'var(--sidebar-divider)',

    textPrimary: light.text.primary,
    textSecondary: light.text.secondary,
    textMuted: light.text.muted,
    textInverse: light.bg.elevated,
    sidebarText: light.brand.cream,
    sidebarTextMuted: LIGHT_DERIVED_COLORS.inkMuted,
    sidebarTextActive: light.bg.elevated,

    brandGold: light.brand.gold,
    brandGoldHover: 'var(--brand-gold-hover)',
    brandGoldLight: LIGHT_DERIVED_COLORS.accentSoft,
    brandGoldBorder: LIGHT_DERIVED_COLORS.accentBorder,
    brandEspresso: light.brand.espresso,

    border: light.border.default,
    borderLight: light.border.subtle,
    borderStrong: light.border.strong,
    borderFocus: light.brand.gold,

    status: {
      success: light.status.success.default,
      successBg: light.status.success.bg,
      successBorder: LIGHT_DERIVED_COLORS.statusBorders.success,
      warning: light.status.warning.default,
      warningBg: light.status.warning.bg,
      warningBorder: LIGHT_DERIVED_COLORS.statusBorders.warning,
      error: light.status.error.default,
      errorBg: light.status.error.bg,
      errorBorder: LIGHT_DERIVED_COLORS.statusBorders.danger,
      info: light.status.info.default,
      infoBg: light.status.info.bg,
      infoBorder: LIGHT_DERIVED_COLORS.statusBorders.info
    },

    overlay: LIGHT_DERIVED_COLORS.overlay
  },
  shadows: {
    card: 'var(--shadow-card)',
    md: 'var(--shadow-md)',
    lg: 'var(--shadow-lg)',
    modal: 'var(--shadow-modal)',
    sidebar: 'var(--shadow-sidebar)',
    goldGlow: 'var(--shadow-gold-glow)',
    subtle: 'var(--shadow-sm)'
  },
  radii: {
    sm: `${RADIUS.sm}px`,
    md: `${RADIUS.md}px`,
    lg: `${RADIUS.lg}px`,
    xl: `${RADIUS.xl}px`,
    full: `${RADIUS.full}px`
  },
  fonts: {
    sans: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    typography: TYPOGRAPHY
  }
} as const;
