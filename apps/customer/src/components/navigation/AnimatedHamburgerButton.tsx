import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, TouchableOpacity, View } from 'react-native';
import { triggerTrimlyHaptic } from '../animations/animationConfig';
import { FLOATING_MENU_COLORS, FLOATING_MENU_LAYOUT } from './customerMenuConfig';

export interface AnimatedHamburgerButtonProps {
  isOpen: boolean;
  onPress: () => void;
  animationsActive?: boolean;
  hapticsEnabled?: boolean;
}

/**
 * Rounded 48x48 dp accessible hamburger button with smooth 3-line -> X morph,
 * subtle press feedback, and light haptic cue.
 */
export function AnimatedHamburgerButton({
  isOpen,
  onPress,
  animationsActive = true,
  hapticsEnabled = true
}: AnimatedHamburgerButtonProps) {
  const morph = useRef(new Animated.Value(isOpen ? 1 : 0)).current;
  const pressScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const anim = Animated.timing(morph, {
      toValue: isOpen ? 1 : 0,
      duration: animationsActive ? 220 : 0,
      useNativeDriver: true
    });
    anim.start();
    return () => anim.stop();
  }, [animationsActive, isOpen, morph]);

  const handlePress = () => {
    triggerTrimlyHaptic('light', hapticsEnabled);
    if (animationsActive) {
      Animated.sequence([
        Animated.timing(pressScale, { toValue: 0.9, duration: 75, useNativeDriver: true }),
        Animated.spring(pressScale, {
          toValue: 1,
          friction: 6,
          tension: 120,
          useNativeDriver: true
        })
      ]).start();
    }
    onPress();
  };

  const topRotate = morph.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] });
  const topY = morph.interpolate({ inputRange: [0, 1], outputRange: [0, 6] });
  const midOpacity = morph.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 0, 0] });
  const botRotate = morph.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-45deg'] });
  const botY = morph.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });

  return (
    <TouchableOpacity
      onPress={handlePress}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={isOpen ? 'Close navigation menu' : 'Open navigation menu'}
      accessibilityState={{ expanded: isOpen }}
      style={styles.touchTarget}
    >
      <Animated.View style={[styles.button, { transform: [{ scale: pressScale }] }]}>
        <View style={styles.linesBox}>
          <Animated.View
            style={[styles.line, { transform: [{ translateY: topY }, { rotate: topRotate }] }]}
          />
          <Animated.View style={[styles.line, styles.midLine, { opacity: midOpacity }]} />
          <Animated.View
            style={[styles.line, { transform: [{ translateY: botY }, { rotate: botRotate }] }]}
          />
        </View>
      </Animated.View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  touchTarget: {
    width: FLOATING_MENU_LAYOUT.hamburgerSize,
    height: FLOATING_MENU_LAYOUT.hamburgerSize,
    alignItems: 'center',
    justifyContent: 'center'
  },
  button: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: '#2F1912',
    borderWidth: 1,
    borderColor: FLOATING_MENU_COLORS.goldBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  linesBox: {
    width: 18,
    height: 14,
    justifyContent: 'space-between'
  },
  line: {
    width: 18,
    height: 2,
    borderRadius: 1,
    backgroundColor: FLOATING_MENU_COLORS.gold
  },
  midLine: {
    width: 13
  }
});
