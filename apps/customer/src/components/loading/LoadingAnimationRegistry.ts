/**
 * Centralized registry of all 25 Trimmly Customer App loading animations.
 * Customer App ONLY — does not modify Owner, Staff, Admin, or Web apps.
 */

export type LoadingAnimationId =
  | 'bouncing_ball'
  | 'spinner_arc'
  | 'bouncing_dots'
  | 'pulse_rings'
  | 'indeterminate_bar'
  | 'skeleton_shimmer'
  | 'orbit'
  | 'equalizer_bars'
  | 'square_morph'
  | 'liquid_fill'
  | 'dot_grid_wave'
  | 'infinity_trail'
  | 'flipping_square'
  | 'gradient_ring'
  | 'typing_dots'
  | 'spoke_spinner'
  | 'percentage_bar'
  | 'chasing_squares'
  | 'text_shimmer'
  | 'battery_charge'
  | 'scissors_cutting'
  | 'moving_comb'
  | 'rotating_trimly_logo'
  | 'barber_pole'
  | 'golden_logo_reveal';

export type LoadingContextKey =
  | 'general'
  | 'content'
  | 'location'
  | 'salon_discovery'
  | 'salon_detail'
  | 'queue'
  | 'appointments'
  | 'wallet'
  | 'payment'
  | 'reviews'
  | 'auth'
  | 'profile'
  | 'button'
  | 'determinate'
  | 'startup';

export interface LoadingAnimationMeta {
  id: LoadingAnimationId;
  index: number; // 1..25
  name: string;
  description: string;
  isTrimlyExclusive: boolean;
  isDeterminate: boolean;
  supportsSmall: boolean;
}

export const TRIMLY_LOADING_THEME = {
  light: {
    primary: '#3C2117',
    primaryDark: '#321A13',
    gold: '#C9A968',
    goldLight: '#E6C581',
    background: '#FAF8F3',
    surface: '#FFFFFF',
    track: '#EAE2D6',
    skeletonBase: '#EFE9DF',
    skeletonHighlight: '#F9F6F0',
    text: '#211C18',
    textSecondary: '#6A5E55',
    border: '#EAE2D6'
  },
  dark: {
    primary: '#E6C581',
    primaryDark: '#321A13',
    gold: '#C9A968',
    goldLight: '#E6C581',
    background: '#24150E',
    surface: '#321A13',
    track: '#4A2C1D',
    skeletonBase: '#3A2217',
    skeletonHighlight: '#4E3122',
    text: '#FAF8F3',
    textSecondary: '#D4C7BA',
    border: '#4E3122'
  }
} as const;

export const LOADING_ANIMATION_REGISTRY: readonly LoadingAnimationMeta[] = [
  {
    id: 'bouncing_ball',
    index: 1,
    name: 'Bouncing Ball',
    description: 'Smooth golden ball bouncing with shadow squash',
    isTrimlyExclusive: false,
    isDeterminate: false,
    supportsSmall: true
  },
  {
    id: 'spinner_arc',
    index: 2,
    name: 'Spinner Arc',
    description: 'Crisp rotating golden & brown arc ring',
    isTrimlyExclusive: false,
    isDeterminate: false,
    supportsSmall: true
  },
  {
    id: 'bouncing_dots',
    index: 3,
    name: 'Bouncing Dots',
    description: 'Three rhythmic bouncing dots',
    isTrimlyExclusive: false,
    isDeterminate: false,
    supportsSmall: true
  },
  {
    id: 'pulse_rings',
    index: 4,
    name: 'Pulse Rings',
    description: 'Expanding golden ripple rings',
    isTrimlyExclusive: false,
    isDeterminate: false,
    supportsSmall: false
  },
  {
    id: 'indeterminate_bar',
    index: 5,
    name: 'Indeterminate Progress Bar',
    description: 'Sweeping golden shimmer progress track',
    isTrimlyExclusive: false,
    isDeterminate: false,
    supportsSmall: false
  },
  {
    id: 'skeleton_shimmer',
    index: 6,
    name: 'Skeleton Shimmer',
    description: 'Content placeholder with moving highlight sweep',
    isTrimlyExclusive: false,
    isDeterminate: false,
    supportsSmall: false
  },
  {
    id: 'orbit',
    index: 7,
    name: 'Orbit',
    description: 'Two golden dots orbiting around a brown core',
    isTrimlyExclusive: false,
    isDeterminate: false,
    supportsSmall: true
  },
  {
    id: 'equalizer_bars',
    index: 8,
    name: 'Equalizer Bars',
    description: 'Four animated vertical rhythm bars',
    isTrimlyExclusive: false,
    isDeterminate: false,
    supportsSmall: true
  },
  {
    id: 'square_morph',
    index: 9,
    name: 'Square Morph',
    description: 'Rotating square pulsing smoothly in scale',
    isTrimlyExclusive: false,
    isDeterminate: false,
    supportsSmall: true
  },
  {
    id: 'liquid_fill',
    index: 10,
    name: 'Liquid Fill',
    description: 'Real-progress rising golden liquid vessel',
    isTrimlyExclusive: false,
    isDeterminate: true,
    supportsSmall: false
  },
  {
    id: 'dot_grid_wave',
    index: 11,
    name: 'Dot Grid Wave',
    description: '3×3 grid rippling in a diagonal wave',
    isTrimlyExclusive: false,
    isDeterminate: false,
    supportsSmall: false
  },
  {
    id: 'infinity_trail',
    index: 12,
    name: 'Infinity Trail',
    description: 'Looping figure-eight golden bead trail',
    isTrimlyExclusive: false,
    isDeterminate: false,
    supportsSmall: false
  },
  {
    id: 'flipping_square',
    index: 13,
    name: 'Flipping Square',
    description: 'Smooth 3D perspective flipping square card',
    isTrimlyExclusive: false,
    isDeterminate: false,
    supportsSmall: true
  },
  {
    id: 'gradient_ring',
    index: 14,
    name: 'Gradient Ring',
    description: 'Dual-tone rotating gold & espresso ring',
    isTrimlyExclusive: false,
    isDeterminate: false,
    supportsSmall: true
  },
  {
    id: 'typing_dots',
    index: 15,
    name: 'Typing Dots',
    description: 'Soft sequential fade typing indicator',
    isTrimlyExclusive: false,
    isDeterminate: false,
    supportsSmall: true
  },
  {
    id: 'spoke_spinner',
    index: 16,
    name: 'Spoke Spinner',
    description: 'Classic 8-spoke radial luxury spinner',
    isTrimlyExclusive: false,
    isDeterminate: false,
    supportsSmall: true
  },
  {
    id: 'percentage_bar',
    index: 17,
    name: 'Percentage Progress Bar',
    description: 'Real-progress horizontal bar with percentage',
    isTrimlyExclusive: false,
    isDeterminate: true,
    supportsSmall: false
  },
  {
    id: 'chasing_squares',
    index: 18,
    name: 'Chasing Squares',
    description: '2×2 squares lighting up in clockwise chase',
    isTrimlyExclusive: false,
    isDeterminate: false,
    supportsSmall: true
  },
  {
    id: 'text_shimmer',
    index: 19,
    name: 'Text Shimmer',
    description: 'Luminous sweeping sheen across Trimmly wordmark',
    isTrimlyExclusive: false,
    isDeterminate: false,
    supportsSmall: false
  },
  {
    id: 'battery_charge',
    index: 20,
    name: 'Battery Charge',
    description: 'Segmented golden charge meter for real progress',
    isTrimlyExclusive: false,
    isDeterminate: true,
    supportsSmall: false
  },
  {
    id: 'scissors_cutting',
    index: 21,
    name: 'Scissors Cutting',
    description: 'Exclusive golden scissors snipping smoothly',
    isTrimlyExclusive: true,
    isDeterminate: false,
    supportsSmall: false
  },
  {
    id: 'moving_comb',
    index: 22,
    name: 'Moving Salon Comb',
    description: 'Exclusive golden salon comb sweeping gently',
    isTrimlyExclusive: true,
    isDeterminate: false,
    supportsSmall: false
  },
  {
    id: 'rotating_trimly_logo',
    index: 23,
    name: 'Rotating Trimmly Logo',
    description: 'Original golden T-scissors logo with gentle rotation',
    isTrimlyExclusive: true,
    isDeterminate: false,
    supportsSmall: false
  },
  {
    id: 'barber_pole',
    index: 24,
    name: 'Rotating Barber Pole',
    description: 'Classic rotating pole in brown, cream & gold stripes',
    isTrimlyExclusive: true,
    isDeterminate: false,
    supportsSmall: false
  },
  {
    id: 'golden_logo_reveal',
    index: 25,
    name: 'Golden Trimmly Logo Reveal',
    description: 'Original Trimmly logo reveal with golden sheen',
    isTrimlyExclusive: true,
    isDeterminate: false,
    supportsSmall: false
  }
] as const;

export const LOADING_ANIMATION_MAP: Record<LoadingAnimationId, LoadingAnimationMeta> =
  LOADING_ANIMATION_REGISTRY.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<LoadingAnimationId, LoadingAnimationMeta>
  );

export type RotationPoolKey =
  | 'general'
  | 'content'
  | 'location'
  | 'queue'
  | 'button'
  | 'determinate'
  | 'startup';

export const LOADING_ANIMATION_POOLS: Record<RotationPoolKey, readonly LoadingAnimationId[]> = {
  general: [
    'bouncing_ball',
    'spinner_arc',
    'bouncing_dots',
    'orbit',
    'square_morph',
    'dot_grid_wave',
    'infinity_trail',
    'flipping_square',
    'gradient_ring',
    'chasing_squares',
    'scissors_cutting',
    'moving_comb',
    'rotating_trimly_logo'
  ],
  content: ['skeleton_shimmer', 'text_shimmer', 'indeterminate_bar', 'dot_grid_wave'],
  location: ['pulse_rings', 'orbit', 'gradient_ring'],
  queue: ['equalizer_bars', 'bouncing_dots', 'barber_pole', 'spinner_arc'],
  button: ['spinner_arc', 'bouncing_dots', 'spoke_spinner'],
  determinate: ['percentage_bar', 'liquid_fill', 'battery_charge'],
  startup: ['golden_logo_reveal', 'rotating_trimly_logo', 'scissors_cutting', 'text_shimmer']
};

export function resolvePoolForContext(
  context: LoadingContextKey,
  hasRealProgress = false
): RotationPoolKey {
  if (hasRealProgress || context === 'determinate') {
    return hasRealProgress ? 'determinate' : 'general';
  }
  switch (context) {
    case 'startup':
      return 'startup';
    case 'location':
      return 'location';
    case 'queue':
      return 'queue';
    case 'button':
      return 'button';
    case 'content':
      return 'content';
    case 'salon_discovery':
    case 'salon_detail':
    case 'appointments':
    case 'wallet':
    case 'payment':
    case 'reviews':
    case 'auth':
    case 'profile':
    case 'general':
    default:
      return 'general';
  }
}

export const LOADING_SIZES = {
  button: 20,
  inline: 32,
  section: 56,
  popup: 72,
  fullscreen: 96
} as const;
