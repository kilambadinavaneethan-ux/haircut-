import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { customerSupabaseStorage } from '../../services/supabaseStorage';
import {
  type CustomerAnimationPreferences,
  DEFAULT_ANIMATION_PREFERENCES,
  normalizeAnimationPreferences,
  readSystemReducedMotion
} from './animationConfig';

const PREFS_STORAGE_KEY = 'trimly-customer-anim-prefs-v1';

export function useAnimationPreferencesState() {
  const [preferences, setPreferences] = useState<CustomerAnimationPreferences>(
    DEFAULT_ANIMATION_PREFERENCES
  );
  const [systemReducedMotion, setSystemReducedMotion] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [raw, sysReduced] = await Promise.all([
          customerSupabaseStorage.getItem(PREFS_STORAGE_KEY),
          readSystemReducedMotion()
        ]);
        if (!active) return;
        if (raw) {
          setPreferences(normalizeAnimationPreferences(JSON.parse(raw)));
        }
        setSystemReducedMotion(sysReduced);
      } catch {
        // Keep safe defaults
      } finally {
        if (active) setLoaded(true);
      }
    })();

    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', isEnabled => {
      setSystemReducedMotion(Boolean(isEnabled));
    });

    return () => {
      active = false;
      sub?.remove();
    };
  }, []);

  const updatePreferences = useCallback((patch: Partial<CustomerAnimationPreferences>) => {
    setPreferences(prev => {
      const next = normalizeAnimationPreferences({ ...prev, ...patch });
      void Promise.resolve()
        .then(() => customerSupabaseStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next)))
        .catch(() => {});
      return next;
    });
  }, []);

  const effectiveReducedMotion =
    preferences.reducedMotionOverride === 'on'
      ? true
      : preferences.reducedMotionOverride === 'off'
        ? false
        : systemReducedMotion;

  const animationsActive = preferences.premiumAnimations && !effectiveReducedMotion;
  const sparklesActive = animationsActive && preferences.goldenSparkles;

  return {
    preferences,
    loaded,
    systemReducedMotion,
    effectiveReducedMotion,
    animationsActive,
    sparklesActive,
    updatePreferences
  };
}
