import React from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';
import { FLOATING_MENU_COLORS } from './customerMenuConfig';

export interface FloatingMenuOverlayProps {
  opacity: Animated.AnimatedInterpolation<number>;
  onPressClose: () => void;
}

/**
 * Lightweight dimmed backdrop (avoids heavy GPU blur cost on budget Android 11 devices).
 * Blocks background touches cleanly while the floating panel is open.
 */
export function FloatingMenuOverlay({ opacity, onPressClose }: FloatingMenuOverlayProps) {
  return (
    <Animated.View style={[styles.backdrop, { opacity }]}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onPressClose}
        accessibilityRole="button"
        accessibilityLabel="Close menu backdrop"
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: FLOATING_MENU_COLORS.backdrop
  }
});
