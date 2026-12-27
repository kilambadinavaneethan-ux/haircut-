import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, Vibration } from 'react-native';

interface QueueNotificationDotProps {
  visible: boolean;
  isActiveTab: boolean;
  statusKey?: string | null;
  isApproaching?: boolean;
  activeColor: string;
  inactiveColor: string;
  animationsEnabled?: boolean;
  hapticsEnabled?: boolean;
}

/**
 * Subtle live queue indicator dot on the My Queue icon.
 * Pulses ONCE briefly when the backend queue status changes (no distracting infinite loop).
 */
export function QueueNotificationDot({
  visible,
  isActiveTab,
  statusKey = null,
  isApproaching = false,
  activeColor,
  inactiveColor,
  animationsEnabled = true,
  hapticsEnabled = true
}: QueueNotificationDotProps) {
  const pulseScale = useRef(new Animated.Value(1)).current;
  const prevStatusRef = useRef<string | null>(statusKey);
  const prevApproachingRef = useRef<boolean>(isApproaching);

  useEffect(() => {
    if (!visible) {
      prevStatusRef.current = statusKey;
      prevApproachingRef.current = isApproaching;
      return;
    }

    const statusChanged =
      prevStatusRef.current != null && statusKey !== prevStatusRef.current;
    const becameApproaching = isApproaching && !prevApproachingRef.current;
    prevStatusRef.current = statusKey;
    prevApproachingRef.current = isApproaching;

    if ((statusChanged || becameApproaching) && animationsEnabled) {
      Animated.sequence([
        Animated.timing(pulseScale, {
          toValue: 1.55,
          duration: 180,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true
        }),
        Animated.timing(pulseScale, {
          toValue: 1,
          duration: 240,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true
        })
      ]).start();
    }

    if (becameApproaching && hapticsEnabled && Platform.OS !== 'web') {
      try {
        Vibration.vibrate(12);
      } catch {
        // Ignore unsupported vibration hardware
      }
    }
  }, [visible, statusKey, isApproaching, animationsEnabled, hapticsEnabled, pulseScale]);

  if (!visible) return null;

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[
        styles.dot,
        {
          backgroundColor: isActiveTab ? activeColor : inactiveColor,
          transform: [{ scale: pulseScale }]
        }
      ]}
    />
  );
}

const styles = StyleSheet.create({
  dot: {
    position: 'absolute',
    top: -2,
    right: -4,
    width: 8,
    height: 8,
    borderRadius: 4
  }
});
