/**
 * Centralized Trimmly Micro-Interaction Configuration
 * Single source of truth for durations, springs, easing, particles & motion speed multipliers.
 * Never alters payment verification, backend processes, or required security hold durations.
 */

export type MotionSpeed = 'fast' | 'normal' | 'relaxed';

export const MOTION_SPEED_MULTIPLIER: Record<MotionSpeed, number> = {
  fast: 0.72,
  normal: 1,
  relaxed: 1.38
};

export const MOTION_DURATIONS = {
  fast: 160,
  standard: 260,
  slow: 420,
  themeReveal: 740, // 01: Circular theme switching (650–850ms)
  progressStep: 320, // 02: Progress indicator transition (250–400ms)
  skeletonShimmer: 1380, // 03: Skeleton shimmer cycle (1200–1600ms)
  contentReveal: 240, // 03: Content fade reveal (200–300ms)
  inputFeedback: 200, // 04: Input focus/valid/error transition
  inputShake: 320, // 04: Subtle horizontal shake on invalid submit
  holdToConfirmMs: 1400, // 07: Security hold duration (1200–1800ms; ignores speed multiplier)
  particleBurst: 560, // 09: Golden particles (400–700ms)
  emptyStateEnter: 320, // 11: Empty state fade + scale reveal
  toolbarSlide: 220 // 08: Contextual floating toolbar slide + fade
} as const;

export const MOTION_SPRINGS = {
  damping: 20,
  stiffness: 240,
  mass: 0.9,
  gentle: { damping: 24, stiffness: 180, mass: 1 },
  snappy: { damping: 18, stiffness: 300, mass: 0.8 }
} as const;

export const MOTION_PARTICLES = {
  defaultCount: 8, // 6–12 subtle golden particles
  maxCount: 12,
  colors: ['#E4BA68', '#F3D79A', '#C9A66B', '#FFF8EF'] as const
} as const;

export const MOTION_HAPTICS = {
  lightMs: 8,
  selectionMs: 10,
  confirmMs: 18,
  warningMs: 16
} as const;

export const MOTION_PALETTE = {
  light: {
    background: '#FAF7F2',
    surface: '#FFFFFF',
    chocolate: '#3B2118',
    gold: '#E4BA68',
    text: '#211A17',
    textSecondary: '#716762',
    border: '#E5DDD2',
    skeletonBase: '#EFE9DF',
    skeletonHighlight: '#FAF7F2',
    success: '#2E7D32',
    danger: '#C62828'
  },
  dark: {
    background: '#12100F',
    surface: '#211B18',
    elevated: '#2B221E',
    navigation: '#241914',
    gold: '#E4BA68',
    text: '#FFF8EF',
    textSecondary: '#D8C8BD',
    border: '#49372C',
    skeletonBase: '#211B18',
    skeletonHighlight: '#332721',
    success: '#70CF91',
    danger: '#FF8585'
  }
} as const;

export function scaleMotionDuration(baseMs: number, speed: MotionSpeed): number {
  return Math.max(80, Math.round(baseMs * MOTION_SPEED_MULTIPLIER[speed]));
}
