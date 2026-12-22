import { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';

export interface AnimationProps {
  size: number;
  primaryColor: string;
  goldColor: string;
  goldLightColor: string;
  trackColor: string;
  textColor: string;
  surfaceColor: string;
  darkMode: boolean;
  active: boolean;
  reducedMotion: boolean;
  /** Real progress percentage 0..100 for determinate loaders only. */
  progress?: number;
}

/**
 * Reusable 0 -> 1 native-driver loop that automatically pauses when inactive,
 * stops on unmount, and rests cleanly when reducedMotion is enabled.
 */
export function useLinearLoop(
  durationMs: number,
  active: boolean,
  reducedMotion: boolean,
  restingValue = 0
): Animated.Value {
  const val = useRef(new Animated.Value(restingValue)).current;

  useEffect(() => {
    if (!active || reducedMotion) {
      val.stopAnimation();
      val.setValue(restingValue);
      return;
    }
    val.setValue(0);
    const loop = Animated.loop(
      Animated.timing(val, {
        toValue: 1,
        duration: durationMs,
        easing: Easing.linear,
        useNativeDriver: true
      })
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [active, durationMs, reducedMotion, restingValue, val]);

  return val;
}

export function clampRealProgress(progress?: number): number {
  if (typeof progress !== 'number' || !Number.isFinite(progress)) return 0;
  return Math.max(0, Math.min(100, progress));
}
