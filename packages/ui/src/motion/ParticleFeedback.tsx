import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { MOTION_DURATIONS, MOTION_PARTICLES } from './motionConfig';
import { useReducedMotion } from './useMotionPreferences';

export interface ParticleFeedbackProps {
  /** Increment to trigger a subtle one-shot golden particle burst. */
  triggerKey: number;
  count?: number;
  enabled?: boolean;
}

/**
 * 09. Subtle Golden Particle Success Feedback.
 * Maximum 6–12 golden circles & tiny sparkles with gentle gravity and fade (400–700ms).
 * Never repeats on mount; skips cleanly when reduced motion or disabled.
 */
export function ParticleFeedback({
  triggerKey,
  count = MOTION_PARTICLES.defaultCount,
  enabled = true
}: ParticleFeedbackProps) {
  const reduced = useReducedMotion();
  const safeCount = Math.max(6, Math.min(MOTION_PARTICLES.maxCount, count));
  const progress = useRef(new Animated.Value(0)).current;
  const lastTriggerRef = useRef(triggerKey);

  const particles = useMemo(
    () =>
      Array.from({ length: safeCount }, (_, i) => {
        const angle = (Math.PI * 2 * i) / safeCount - Math.PI / 2;
        const radius = 26 + (i % 3) * 10;
        return {
          id: i,
          dx: Math.cos(angle) * radius,
          dy: Math.sin(angle) * radius + 12, // subtle gravity pull
          size: i % 2 === 0 ? 6 : 4,
          color: MOTION_PARTICLES.colors[i % MOTION_PARTICLES.colors.length],
          isDiamond: i % 3 === 0
        };
      }),
    [safeCount]
  );

  useEffect(() => {
    if (triggerKey <= 0 || triggerKey === lastTriggerRef.current) return;
    lastTriggerRef.current = triggerKey;
    if (!enabled || reduced) return;

    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: MOTION_DURATIONS.particleBurst,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true
    }).start();
  }, [triggerKey, enabled, reduced, progress]);

  if (!enabled || reduced) return null;

  const opacity = progress.interpolate({
    inputRange: [0, 0.15, 0.75, 1],
    outputRange: [0, 1, 0.8, 0]
  });

  return (
    <View pointerEvents="none" style={styles.container}>
      {particles.map(p => {
        const tx = progress.interpolate({ inputRange: [0, 1], outputRange: [0, p.dx] });
        const ty = progress.interpolate({ inputRange: [0, 1], outputRange: [0, p.dy] });
        const sc = progress.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0.4, 1.1, 0.6] });

        return (
          <Animated.View
            key={p.id}
            style={[
              styles.particle,
              {
                width: p.size,
                height: p.size,
                borderRadius: p.isDiamond ? 1 : p.size / 2,
                backgroundColor: p.color,
                opacity,
                transform: [
                  { translateX: tx },
                  { translateY: ty },
                  { scale: sc },
                  ...(p.isDiamond ? [{ rotate: '45deg' }] : [])
                ]
              }
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    width: 0,
    height: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50
  },
  particle: {
    position: 'absolute'
  }
});
