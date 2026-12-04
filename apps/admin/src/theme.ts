import { COLORS, LIGHT_DERIVED_COLORS } from '@quickcut/shared';

const light = COLORS.light;

const ADMIN_WEB_CSS_VARS: Record<string, string> = {
  '--bg-page': light.bg.primary,
  '--bg-sidebar': light.text.primary,
  '--bg-sidebar-hover': `color-mix(in srgb, ${light.bg.elevated} 8%, ${light.text.primary})`,
  '--bg-sidebar-active': `color-mix(in srgb, ${light.brand.gold} 16%, ${light.text.primary})`,
  '--bg-sidebar-footer': `color-mix(in srgb, ${light.text.primary} 92%, ${light.brand.espresso})`,
  '--bg-sidebar-chip': `color-mix(in srgb, ${light.bg.elevated} 11%, ${light.text.primary})`,
  '--border-sidebar': `color-mix(in srgb, ${light.bg.elevated} 12%, ${light.text.primary})`,
  '--bg-card': light.bg.elevated,
  '--bg-card-hover': light.bg.primary,
  '--bg-input': light.bg.elevated,
  '--bg-subtle': light.bg.secondary,
  '--bg-surface-muted': light.bg.tertiary,

  '--text-primary': light.text.primary,
  '--text-secondary': light.text.secondary,
  '--text-muted': light.text.muted,
  '--text-inverse': light.bg.elevated,
  '--text-sidebar': light.brand.cream,
  '--text-sidebar-muted': LIGHT_DERIVED_COLORS.inkMuted,

  '--border-color': light.border.default,
  '--border-subtle': light.border.subtle,
  '--border-strong': light.border.strong,
  '--border-dark': `color-mix(in srgb, ${light.bg.elevated} 16%, ${light.text.primary})`,

  '--accent-gold': light.brand.gold,
  '--accent-gold-hover': `color-mix(in srgb, ${light.brand.gold} 88%, ${light.text.primary})`,
  '--accent-gold-light': LIGHT_DERIVED_COLORS.accentSoft,
  '--accent-gold-border': LIGHT_DERIVED_COLORS.accentBorder,
  '--accent-gold-text': light.status.info.text,

  '--accent-green': light.status.success.default,
  '--accent-green-bg': light.status.success.bg,
  '--accent-green-border': LIGHT_DERIVED_COLORS.statusBorders.success,
  '--accent-green-text': light.status.success.text,

  '--accent-amber': light.status.warning.default,
  '--accent-amber-bg': light.status.warning.bg,
  '--accent-amber-border': LIGHT_DERIVED_COLORS.statusBorders.warning,
  '--accent-amber-text': light.status.warning.text,

  '--accent-rose': light.status.error.default,
  '--accent-rose-bg': light.status.error.bg,
  '--accent-rose-border': LIGHT_DERIVED_COLORS.statusBorders.danger,
  '--accent-rose-text': light.status.error.text,

  '--accent-blue': light.status.info.default,
  '--accent-blue-bg': light.status.info.bg,
  '--accent-blue-border': LIGHT_DERIVED_COLORS.statusBorders.info,
  '--accent-blue-text': light.status.info.text,

  '--accent-purple': light.brand.espresso,
  '--accent-purple-bg': light.bg.tertiary,
  '--accent-purple-border': light.border.strong,

  '--overlay-bg': LIGHT_DERIVED_COLORS.overlay
};

/**
 * Generates and applies web CSS custom properties directly from COLORS.light
 * in @quickcut/shared so the web admin console shares one palette with mobile.
 */
export function applyAdminWebThemeVariables(root?: HTMLElement | null): void {
  const target = root ?? (typeof document !== 'undefined' ? document.documentElement : null);
  if (!target) return;

  for (const [token, value] of Object.entries(ADMIN_WEB_CSS_VARS)) {
    target.style.setProperty(token, value);
  }
}
