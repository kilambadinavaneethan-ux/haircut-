import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useTheme } from '../theme';

export interface LoadingSkeletonProps {
  lines?: number;
  height?: number;
  style?: StyleProp<ViewStyle>;
}

export function LoadingSkeleton({ lines = 3, height = 18, style }: LoadingSkeletonProps) {
  const theme = useTheme();
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.9,
          duration: 700,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 700,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true
        })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <View style={[styles.wrap, style]} accessibilityLabel="Loading content">
      {Array.from({ length: Math.max(1, lines) }, (_, idx) => (
        <Animated.View
          key={idx}
          style={[
            styles.bar,
            {
              height,
              width: idx === lines - 1 && lines > 1 ? '68%' : '100%',
              backgroundColor: theme.colors.surfaceSubtle,
              borderRadius: theme.radius.sm,
              opacity: pulse
            }
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 10
  },
  bar: {
    width: '100%'
  }
});
