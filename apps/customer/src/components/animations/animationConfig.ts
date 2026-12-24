import { AccessibilityInfo, Platform, Vibration } from 'react-native';

export const ANIMATION_COLORS = {
  brown: '#3B2118',
  brownDeep: '#2A1610',
  gold: '#E4BA68',
  goldSoft: '#F3DCAA',
  cream: '#FAF7F2',
  paperBorder: '#E7DCCB',
  white: '#FFFFFF',
  success: '#2E7D32',
  heartRed: '#C62828',
  textPrimary: '#241712',
  textSecondary: '#6F5D51'
} as const;

export const ANIMATION_DURATIONS = {
  queueTicketMs: 1050,
  scissorCutMs: 1450,
  walletCoinMs: 1250,
  receiptPrintMs: 1250,
  favouriteAddMs: 420,
  favouriteRemoveMs: 280
} as const;

export const ANIMATION_LIMITS = {
  maxCoins: 6,
  maxParticles: 10,
  maxEventGuardEntries: 200
} as const;

export const ANIMATION_SPRINGS = {
  gentle: { tension: 65, friction: 9, useNativeDriver: true as const },
  pop: { tension: 110, friction: 8, useNativeDriver: true as const },
  ticket: { tension: 58, friction: 10, useNativeDriver: true as const }
} as const;

export type AnimationHapticStyle = 'light' | 'medium' | 'success' | 'soft';

export interface CustomerAnimationPreferences {
  premiumAnimations: boolean;
  hapticsEnabled: boolean;
  goldenSparkles: boolean;
  reducedMotionOverride: 'system' | 'on' | 'off';
  liveQueueNotifications: boolean;
}

export const DEFAULT_ANIMATION_PREFERENCES: CustomerAnimationPreferences = {
  premiumAnimations: true,
  hapticsEnabled: true,
  goldenSparkles: true,
  reducedMotionOverride: 'system',
  liveQueueNotifications: true
};

export function triggerTrimlyHaptic(style: AnimationHapticStyle, enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') return;
  try {
    // Optional dynamic require so Expo Go works cleanly even without expo-haptics installed
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const haptics = require('expo-haptics') as {
      impactAsync?: (s: unknown) => Promise<void>;
      notificationAsync?: (t: unknown) => Promise<void>;
      ImpactFeedbackStyle?: { Light: unknown; Medium: unknown };
      NotificationFeedbackType?: { Success: unknown };
    };
    if (style === 'success' && haptics.notificationAsync && haptics.NotificationFeedbackType) {
      void haptics.notificationAsync(haptics.NotificationFeedbackType.Success);
      return;
    }
    if (haptics.impactAsync && haptics.ImpactFeedbackStyle) {
      const target =
        style === 'medium'
          ? haptics.ImpactFeedbackStyle.Medium
          : haptics.ImpactFeedbackStyle.Light;
      void haptics.impactAsync(target);
      return;
    }
  } catch {
    // Fallback to gentle native vibration below
  }
  try {
    if (style === 'success') Vibration.vibrate([0, 18, 45, 22]);
    else if (style === 'medium') Vibration.vibrate(24);
    else if (style === 'soft') Vibration.vibrate(10);
    else Vibration.vibrate(15);
  } catch {
    // Ignore on devices/simulators without vibrator support
  }
}

export async function readSystemReducedMotion(): Promise<boolean> {
  try {
    return await AccessibilityInfo.isReduceMotionEnabled();
  } catch {
    return false;
  }
}

export interface LiveQueueNotificationState {
  headline: string;
  body: string;
  progressPct: number;
}

/**
 * Pure state mapper for Android ongoing live-queue notifications.
 * Driven strictly by server-authoritative queue status & estimate.
 */
export function resolveLiveQueueNotificationState(params: {
  status: string;
  queueNumber: number;
  shopName: string;
  peopleAhead: number;
  estimatedMinutes: number;
}): LiveQueueNotificationState {
  const safeAhead = Math.max(0, Math.round(params.peopleAhead));
  const safeMins = Math.max(0, Math.round(params.estimatedMinutes));

  if (params.status === 'in_service') {
    return {
      headline: 'Your service has started.',
      body: `Token #${params.queueNumber} at ${params.shopName}`,
      progressPct: 100
    };
  }
  if (params.status === 'called') {
    return {
      headline: "It's your turn!",
      body: `Token #${params.queueNumber} called at ${params.shopName}. Please proceed to the chair.`,
      progressPct: 95
    };
  }
  if (safeAhead === 0) {
    return {
      headline: "You're next!",
      body: `Token #${params.queueNumber} • ${params.shopName} • Est. wait: ${safeMins} min`,
      progressPct: 88
    };
  }
  if (safeMins > 0 && safeMins < 5) {
    return {
      headline: 'Please get ready.',
      body: `Token #${params.queueNumber} • ${safeAhead} ahead • Est. wait: ${safeMins} min`,
      progressPct: 75
    };
  }
  if (safeMins <= 15) {
    return {
      headline: 'Your turn is getting closer.',
      body: `Token #${params.queueNumber} • ${safeAhead} ahead • Est. wait: ${safeMins || 1} min`,
      progressPct: 50
    };
  }
  return {
    headline: "You're in the queue.",
    body: `Token #${params.queueNumber} • ${safeAhead} ahead • Est. wait: ${safeMins} min`,
    progressPct: 22
  };
}

/**
 * Normalizes stored preferences safely.
 */
export function normalizeAnimationPreferences(raw: unknown): CustomerAnimationPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_ANIMATION_PREFERENCES };
  }
  const obj = raw as Record<string, unknown>;
  const override = obj.reducedMotionOverride;
  return {
    premiumAnimations:
      typeof obj.premiumAnimations === 'boolean'
        ? obj.premiumAnimations
        : DEFAULT_ANIMATION_PREFERENCES.premiumAnimations,
    hapticsEnabled:
      typeof obj.hapticsEnabled === 'boolean'
        ? obj.hapticsEnabled
        : DEFAULT_ANIMATION_PREFERENCES.hapticsEnabled,
    goldenSparkles:
      typeof obj.goldenSparkles === 'boolean'
        ? obj.goldenSparkles
        : DEFAULT_ANIMATION_PREFERENCES.goldenSparkles,
    reducedMotionOverride:
      override === 'on' || override === 'off' || override === 'system'
        ? override
        : DEFAULT_ANIMATION_PREFERENCES.reducedMotionOverride,
    liveQueueNotifications:
      typeof obj.liveQueueNotifications === 'boolean'
        ? obj.liveQueueNotifications
        : DEFAULT_ANIMATION_PREFERENCES.liveQueueNotifications
  };
}
