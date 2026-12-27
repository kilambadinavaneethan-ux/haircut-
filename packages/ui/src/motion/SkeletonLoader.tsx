import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle
} from 'react-native';
import { useTheme } from '../theme';
import { MOTION_DURATIONS, MOTION_PALETTE } from './motionConfig';
import { useIsAppActive, useReducedMotion } from './useMotionPreferences';

export interface SkeletonLoaderProps {
  width?: number | `${number}%`;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
  /** Stops shimmer animation when hidden/offscreen to save budget device battery. */
  active?: boolean;
}

/**
 * 03. Skeleton Loading Placeholder with gentle horizontal shimmer (1,200–1,600ms).
 * Automatically pauses when app is backgrounded or reduced-motion is enabled.
 */
export function SkeletonLoader({
  width = '100%',
  height = 16,
  borderRadius = 8,
  style,
  active = true
}: SkeletonLoaderProps) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';
  const reduced = useReducedMotion();
  const appActive = useIsAppActive();
  const shimmer = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active || reduced || !appActive) {
      shimmer.setValue(0.5);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(shimmer, {
        toValue: 1,
        duration: MOTION_DURATIONS.skeletonShimmer,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true
      })
    );
    shimmer.setValue(0);
    loop.start();
    return () => loop.stop();
  }, [active, reduced, appActive, shimmer]);

  const translateX = shimmer.interpolate({
    inputRange: [0, 1],
    outputRange: [-180, 260]
  });

  const pal = isDark ? MOTION_PALETTE.dark : MOTION_PALETTE.light;

  return (
    <View
      accessibilityLabel="Loading"
      style={[
        styles.base,
        {
          width,
          height,
          borderRadius,
          backgroundColor: pal.skeletonBase
        },
        style
      ]}
    >
      {!reduced && active ? (
        <Animated.View
          style={[
            styles.highlight,
            {
              backgroundColor: pal.skeletonHighlight,
              opacity: isDark ? 0.55 : 0.72,
              transform: [{ translateX }]
            }
          ]}
        />
      ) : null}
    </View>
  );
}

export interface SkeletonCardProps {
  lines?: number;
  showAvatar?: boolean;
  style?: StyleProp<ViewStyle>;
  active?: boolean;
}

export function SkeletonCard({
  lines = 3,
  showAvatar = true,
  style,
  active = true
}: SkeletonCardProps) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border
        },
        style
      ]}
    >
      <View style={styles.cardHeader}>
        {showAvatar ? (
          <SkeletonLoader width={44} height={44} borderRadius={12} active={active} />
        ) : null}
        <View style={styles.cardHeaderLines}>
          <SkeletonLoader width="62%" height={14} borderRadius={6} active={active} />
          <SkeletonLoader width="40%" height={11} borderRadius={6} active={active} />
        </View>
      </View>
      {Array.from({ length: Math.max(0, lines - 2) }, (_, i) => (
        <SkeletonLoader
          key={i}
          width={i === lines - 3 ? '74%' : '100%'}
          height={12}
          borderRadius={6}
          active={active}
        />
      ))}
    </View>
  );
}

/**
 * Smooth 200–300ms opacity transition when real content replaces a skeleton placeholder.
 */
export function ContentReveal({
  visible = true,
  children,
  style
}: {
  visible?: boolean;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const opacity = useRef(new Animated.Value(visible ? 1 : 0)).current;

  useEffect(() => {
    if (!visible) {
      opacity.setValue(0);
      return;
    }
    if (reduced) {
      opacity.setValue(1);
      return;
    }
    Animated.timing(opacity, {
      toValue: 1,
      duration: MOTION_DURATIONS.contentReveal,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true
    }).start();
  }, [visible, reduced, opacity]);

  return <Animated.View style={[{ opacity }, style]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
    position: 'relative'
  },
  highlight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 110
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 10
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  cardHeaderLines: {
    flex: 1,
    gap: 6
  }
});
