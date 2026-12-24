import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { ANIMATION_COLORS, ANIMATION_LIMITS } from './animationConfig';

export interface GoldenParticlesProps {
  active: boolean;
  count?: number;
  spread?: number;
  duration?: number;
  color?: string;
}

/**
 * Lightweight UI-thread golden sparkle burst (capped for budget Android 11 devices).
 * Respects reduced-motion and golden-sparkle toggles via the `active` prop.
 */
export function GoldenParticles({
  active,
  count = 8,
  spread = 56,
  duration = 650,
  color = ANIMATION_COLORS.gold
}: GoldenParticlesProps) {
  const safeCount = Math.max(1, Math.min(ANIMATION_LIMITS.maxParticles, count));
  const progress = useRef(new Animated.Value(0)).current;

  const angles = useMemo(
    () => Array.from({ length: safeCount }, (_, i) => (Math.PI * 2 * i) / safeCount),
    [safeCount]
  );

  useEffect(() => {
    if (!active) {
      progress.setValue(0);
      return;
    }
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration,
      useNativeDriver: true
    }).start();
  }, [active, duration, progress]);

  if (!active) return null;

  return (
    <View pointerEvents="none" style={styles.layer}>
      {angles.map((angle, idx) => {
        const dist = idx % 2 === 0 ? spread : spread * 0.68;
        const tx = progress.interpolate({
          inputRange: [0, 1],
          outputRange: [0, Math.cos(angle) * dist]
        });
        const ty = progress.interpolate({
          inputRange: [0, 1],
          outputRange: [0, Math.sin(angle) * dist]
        });
        const opacity = progress.interpolate({
          inputRange: [0, 0.2, 0.8, 1],
          outputRange: [0, 1, 0.8, 0]
        });
        const scale = progress.interpolate({
          inputRange: [0, 0.3, 1],
          outputRange: [0.3, 1.15, 0.2]
        });
        return (
          <Animated.View
            key={idx}
            style={[
              styles.dot,
              {
                backgroundColor: color,
                width: idx % 2 === 0 ? 7 : 5,
                height: idx % 2 === 0 ? 7 : 5,
                borderRadius: 4,
                opacity,
                transform: [{ translateX: tx }, { translateY: ty }, { scale }]
              }
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center'
  },
  dot: {
    position: 'absolute'
  }
});
