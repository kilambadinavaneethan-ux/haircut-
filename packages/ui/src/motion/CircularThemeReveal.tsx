import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from './useMotionPreferences';

export interface CircularThemeRevealProps {
  /** Monotonic trigger token — increments whenever a theme change starts. */
  triggerKey: number;
  /** Target theme background color used for the solid expanding circle. */
  color: string;
  /** Exact screen-space tap coordinates (pageX, pageY). */
  origin?: { x: number; y: number } | null;
  /** Circle expansion duration in ms (650–850ms). */
  durationMs?: number;
  /** Invoked at midpoint (~58%) once circle covers core viewport so underlying theme commits seamlessly. */
  onMidpointCommit?: () => void;
  /** Invoked when reveal fully completes and temporary layer clears. */
  onComplete?: () => void;
  /** Disable animation (respects reduced motion preferences). */
  disabled?: boolean;
}

/**
 * 01. Genuine Coordinate-Origin Circular Theme Reveal (Expo Go Compatible).
 *
 * Execution sequence (zero frame-0 flash, zero screen snapshot persisted):
 *   0%        : Solid opaque circle of target theme color starts at exact tapped button (x, y)
 *               with a subtle golden leading ring (#E4BA68). Previous UI stays visible outside.
 *   0% -> 58% : Circle expands smoothly (Easing.inOut(Easing.cubic)) covering viewport.
 *   ~58%      : onMidpointCommit() switches underlying theme while circle continues expanding.
 *   100%      : Circle covers farthest screen corner (header + content + bottom nav),
 *               then smoothly dissolves (220ms) and clears temporary layer.
 */
export function CircularThemeReveal({
  triggerKey,
  color,
  origin = null,
  durationMs = 740,
  onMidpointCommit,
  onComplete,
  disabled = false
}: CircularThemeRevealProps) {
  const { width, height } = useWindowDimensions();
  const osReduced = useReducedMotion();

  const progress = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const lastTriggerRef = useRef(triggerKey);
  const runningRef = useRef<Animated.CompositeAnimation | null>(null);
  const midpointTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const committedRef = useRef(false);

  const onMidpointRef = useRef(onMidpointCommit);
  onMidpointRef.current = onMidpointCommit;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const safeOriginX =
    origin && Number.isFinite(origin.x) ? Math.max(0, Math.min(width, origin.x)) : width * 0.5;
  const safeOriginY =
    origin && Number.isFinite(origin.y) ? Math.max(0, Math.min(height, origin.y)) : height * 0.5;

  const maxRadius = Math.hypot(
    Math.max(safeOriginX, width - safeOriginX),
    Math.max(safeOriginY, height - safeOriginY)
  );
  const diameter = Math.max(80, Math.ceil(maxRadius * 2.08));
  const expandMs = Math.max(650, Math.min(850, durationMs));
  const fadeOutMs = 220;

  useEffect(() => {
    if (triggerKey <= 0 || triggerKey === lastTriggerRef.current) return;
    lastTriggerRef.current = triggerKey;

    if (midpointTimerRef.current) {
      clearTimeout(midpointTimerRef.current);
      midpointTimerRef.current = null;
    }
    runningRef.current?.stop();
    committedRef.current = false;

    if (disabled || osReduced) {
      progress.setValue(0);
      opacity.setValue(0);
      onMidpointRef.current?.();
      onCompleteRef.current?.();
      return;
    }

    progress.setValue(0.001);
    opacity.setValue(1);

    // Commit underlying React theme at ~58% expansion while circle dominates viewport
    midpointTimerRef.current = setTimeout(
      () => {
        if (!committedRef.current) {
          committedRef.current = true;
          onMidpointRef.current?.();
        }
        midpointTimerRef.current = null;
      },
      Math.round(expandMs * 0.58)
    );

    const anim = Animated.sequence([
      Animated.timing(progress, {
        toValue: 1,
        duration: expandMs,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: fadeOutMs,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true
      })
    ]);

    runningRef.current = anim;
    anim.start(({ finished }) => {
      if (finished) {
        if (!committedRef.current) {
          committedRef.current = true;
          onMidpointRef.current?.();
        }
        progress.setValue(0);
        onCompleteRef.current?.();
      }
    });

    return () => {
      if (midpointTimerRef.current) {
        clearTimeout(midpointTimerRef.current);
        midpointTimerRef.current = null;
      }
      anim.stop();
    };
  }, [triggerKey, disabled, osReduced, expandMs, progress, opacity]);

  const scale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.001, 1]
  });

  if (disabled || osReduced) return null;

  return (
    <View pointerEvents="none" style={styles.overlay}>
      <Animated.View
        style={[
          styles.circle,
          {
            width: diameter,
            height: diameter,
            borderRadius: diameter / 2,
            left: safeOriginX - diameter / 2,
            top: safeOriginY - diameter / 2,
            backgroundColor: color,
            borderColor: '#E4BA68',
            opacity,
            transform: [{ scale }]
          }
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
    zIndex: 99999,
    elevation: 99
  },
  circle: {
    position: 'absolute',
    borderWidth: 3
  }
});
