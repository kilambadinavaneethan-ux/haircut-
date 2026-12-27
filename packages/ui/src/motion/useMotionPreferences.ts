import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform, Vibration } from 'react-native';
import { createExpoSupabaseStorage } from '../utils/supabaseStorage';
import { MOTION_HAPTICS, type MotionSpeed, scaleMotionDuration } from './motionConfig';

export interface MotionPreferences {
  premiumAnimations: boolean;
  hapticFeedback: boolean;
  goldenParticles: boolean;
  reducedMotion: boolean;
  motionSpeed: MotionSpeed;
}

export const DEFAULT_MOTION_PREFERENCES: MotionPreferences = {
  premiumAnimations: true,
  hapticFeedback: true,
  goldenParticles: true,
  reducedMotion: false,
  motionSpeed: 'normal'
};

const defaultStorage = createExpoSupabaseStorage('trimly-motion-prefs');

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(v => {
        if (alive) setReduced(Boolean(v));
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', v => {
      if (alive) setReduced(Boolean(v));
    });
    return () => {
      alive = false;
      sub?.remove?.();
    };
  }, []);

  return reduced;
}

export function useIsAppActive(): boolean {
  const [active, setActive] = useState(() => (AppState.currentState ?? 'active') === 'active');

  useEffect(() => {
    const sub = AppState.addEventListener?.('change', state => {
      setActive(state === 'active');
    });
    return () => {
      sub?.remove?.();
    };
  }, []);

  return active;
}

export function useMotionPreferences(storageNamespace?: string) {
  const osReduced = useReducedMotion();
  const appActive = useIsAppActive();
  const [prefs, setPrefs] = useState<MotionPreferences>(DEFAULT_MOTION_PREFERENCES);
  const storageRef = useRef(
    storageNamespace ? createExpoSupabaseStorage(storageNamespace) : defaultStorage
  );

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const raw = await storageRef.current.getItem('motion_preferences');
        if (!raw || !alive) return;
        const parsed = JSON.parse(raw) as Partial<MotionPreferences>;
        setPrefs(prev => ({
          premiumAnimations:
            typeof parsed.premiumAnimations === 'boolean'
              ? parsed.premiumAnimations
              : prev.premiumAnimations,
          hapticFeedback:
            typeof parsed.hapticFeedback === 'boolean'
              ? parsed.hapticFeedback
              : prev.hapticFeedback,
          goldenParticles:
            typeof parsed.goldenParticles === 'boolean'
              ? parsed.goldenParticles
              : prev.goldenParticles,
          reducedMotion:
            typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : prev.reducedMotion,
          motionSpeed:
            parsed.motionSpeed === 'fast' ||
            parsed.motionSpeed === 'normal' ||
            parsed.motionSpeed === 'relaxed'
              ? parsed.motionSpeed
              : prev.motionSpeed
        }));
      } catch {
        // Keep safe defaults
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const updatePreferences = useCallback((patch: Partial<MotionPreferences>) => {
    setPrefs(prev => {
      const next = { ...prev, ...patch };
      void Promise.resolve(
        storageRef.current.setItem('motion_preferences', JSON.stringify(next))
      ).catch(() => undefined);
      return next;
    });
  }, []);

  const effectiveReducedMotion = osReduced || prefs.reducedMotion;
  const animationsActive = prefs.premiumAnimations && !effectiveReducedMotion && appActive;
  const particlesActive = animationsActive && prefs.goldenParticles;

  const duration = useCallback(
    (baseMs: number) => (animationsActive ? scaleMotionDuration(baseMs, prefs.motionSpeed) : 0),
    [animationsActive, prefs.motionSpeed]
  );

  return {
    preferences: prefs,
    updatePreferences,
    osReducedMotion: osReduced,
    effectiveReducedMotion,
    appActive,
    animationsActive,
    particlesActive,
    duration
  };
}

export function useHapticFeedback(enabled = true) {
  const trigger = useCallback(
    (kind: 'light' | 'selection' | 'confirm' | 'warning' = 'light') => {
      if (!enabled || Platform.OS === 'web') return;
      const ms =
        kind === 'confirm'
          ? MOTION_HAPTICS.confirmMs
          : kind === 'warning'
            ? MOTION_HAPTICS.warningMs
            : kind === 'selection'
              ? MOTION_HAPTICS.selectionMs
              : MOTION_HAPTICS.lightMs;
      try {
        Vibration.vibrate(ms);
      } catch {
        // Ignore unsupported hardware
      }
    },
    [enabled]
  );
  return { trigger };
}

/**
 * Deduplicates particle/success celebrations per unique server event ID
 * so opening a screen again never replays old animations.
 */
export function useMotionEventGuard() {
  const seenRef = useRef<Set<string>>(new Set());

  const claim = useCallback((eventKey: string | null | undefined): boolean => {
    if (!eventKey) return false;
    if (seenRef.current.has(eventKey)) return false;
    seenRef.current.add(eventKey);
    if (seenRef.current.size > 200) {
      const first = seenRef.current.values().next().value;
      if (first) seenRef.current.delete(first);
    }
    return true;
  }, []);

  const reset = useCallback(() => {
    seenRef.current.clear();
  }, []);

  return { claim, reset };
}

export function useSelectionAnimation(max = 50) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const toggle = useCallback(
    (id: string) => {
      setSelectedIds(prev => {
        if (prev.includes(id)) return prev.filter(x => x !== id);
        if (prev.length >= max) return prev;
        return [...prev, id];
      });
    },
    [max]
  );

  const selectAll = useCallback(
    (ids: readonly string[]) => {
      setSelectedIds(ids.slice(0, max));
    },
    [max]
  );

  const clear = useCallback(() => setSelectedIds([]), []);
  const isSelected = useCallback((id: string) => selectedIds.includes(id), [selectedIds]);

  return {
    selectedIds,
    selectedCount: selectedIds.length,
    toggle,
    selectAll,
    clear,
    isSelected
  };
}
