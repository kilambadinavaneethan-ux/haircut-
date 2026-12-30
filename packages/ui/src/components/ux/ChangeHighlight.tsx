import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, ViewStyle } from 'react-native';
import { useTheme } from '../../theme';

/**
 * Change Blindness Prevention wrapper: emits a brief subtle golden highlight pulse
 * whenever `changeKey` updates (skipped automatically when reduced-motion is enabled).
 */
export function ChangeHighlight({
  changeKey,
  children,
  style
}: {
  changeKey: string | number;
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  const theme = useTheme();
  const prevKeyRef = useRef(changeKey);
  const pulse = useRef(new Animated.Value(0)).current;
  const reducedRef = useRef(false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(v => {
        if (alive) reducedRef.current = Boolean(v);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (prevKeyRef.current === changeKey) return;
    prevKeyRef.current = changeKey;
    if (reducedRef.current) return;

    pulse.setValue(1);
    const anim = Animated.timing(pulse, {
      toValue: 0,
      duration: 950,
      useNativeDriver: false
    });
    anim.start();
    return () => anim.stop();
  }, [changeKey, pulse]);

  const backgroundColor = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [
      'transparent',
      theme.mode === 'dark' ? 'rgba(228,186,104,0.22)' : 'rgba(228,186,104,0.28)'
    ]
  });

  return (
    <Animated.View style={[styles.wrap, { backgroundColor }, style]}>{children}</Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 12
  }
});
