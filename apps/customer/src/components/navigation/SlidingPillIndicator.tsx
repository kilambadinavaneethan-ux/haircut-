import React from 'react';
import { Animated, StyleSheet } from 'react-native';
import { TAB_BAR_METRICS } from './customerTabConfig';

interface SlidingPillIndicatorProps {
  translateX: Animated.Value;
  width: Animated.Value;
  backgroundColor: string;
}

/**
 * Single shared golden capsule indicator (Style 01 — Sliding Pill).
 * Moves smoothly across all 4 tabs and resizes to wrap the expanded active label.
 */
export function SlidingPillIndicator({
  translateX,
  width,
  backgroundColor
}: SlidingPillIndicatorProps) {
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.pill,
        {
          backgroundColor,
          width,
          transform: [{ translateX }]
        }
      ]}
    />
  );
}

const styles = StyleSheet.create({
  pill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    minHeight: TAB_BAR_METRICS.pillHeight,
    borderRadius: 999
  }
});
