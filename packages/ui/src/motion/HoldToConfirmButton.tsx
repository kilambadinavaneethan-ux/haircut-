import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText } from '../components/AppText';
import { useTheme } from '../theme';
import { MOTION_DURATIONS } from './motionConfig';
import { useHapticFeedback } from './useMotionPreferences';

export interface HoldToConfirmButtonProps {
  label: string;
  holdingLabel?: string;
  /** Duration in ms (1200–1800ms recommended; ignores motion speed multiplier for safety). */
  holdDurationMs?: number;
  destructive?: boolean;
  disabled?: boolean;
  hapticsEnabled?: boolean;
  onConfirm: () => void;
}

/**
 * 07. Hold-to-Confirm safeguard button for sensitive actions.
 * Progressively fills while held, cancels immediately on early release, fires subtle haptic
 * on start/complete, and supports screen-reader tap activation as an accessible alternative.
 */
export function HoldToConfirmButton({
  label,
  holdingLabel = 'Keep holding...',
  holdDurationMs = MOTION_DURATIONS.holdToConfirmMs,
  destructive = false,
  disabled = false,
  hapticsEnabled = true,
  onConfirm
}: HoldToConfirmButtonProps) {
  const theme = useTheme();
  const { trigger } = useHapticFeedback(hapticsEnabled);
  const progress = useRef(new Animated.Value(0)).current;
  const animRef = useRef<Animated.CompositeAnimation | null>(null);
  const completedRef = useRef(false);
  const [holding, setHolding] = useState(false);

  const safeHoldMs = Math.max(1200, Math.min(1800, holdDurationMs));

  useEffect(() => {
    return () => {
      animRef.current?.stop();
    };
  }, []);

  const handlePressIn = () => {
    if (disabled) return;
    completedRef.current = false;
    setHolding(true);
    trigger('light');
    animRef.current?.stop();
    progress.setValue(0);

    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: safeHoldMs,
      easing: Easing.linear,
      useNativeDriver: false
    });
    animRef.current = anim;
    anim.start(({ finished }) => {
      if (finished && !completedRef.current) {
        completedRef.current = true;
        setHolding(false);
        trigger('confirm');
        onConfirm();
      }
    });
  };

  const handlePressOut = () => {
    if (completedRef.current) return;
    setHolding(false);
    animRef.current?.stop();
    Animated.timing(progress, {
      toValue: 0,
      duration: 140,
      useNativeDriver: false
    }).start();
  };

  const fillWidth = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%']
  });

  const baseBg = destructive ? 'rgba(198, 40, 40, 0.14)' : theme.colors.accentSoft;
  const fillBg = destructive ? theme.colors.status.danger.solid : theme.colors.accent;
  const borderColor = destructive ? theme.colors.status.danger.solid : theme.colors.accent;
  const textColor = destructive
    ? holding
      ? '#FFFFFF'
      : theme.colors.status.danger.text
    : '#21130D';

  return (
    <Pressable
      disabled={disabled}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={`Press and hold for ${(safeHoldMs / 1000).toFixed(1)} seconds to confirm`}
      accessibilityActions={[{ name: 'activate', label }]}
      onAccessibilityAction={event => {
        if (event.nativeEvent.actionName === 'activate' && !disabled) {
          onConfirm();
        }
      }}
      style={[
        styles.button,
        {
          backgroundColor: baseBg,
          borderColor,
          opacity: disabled ? 0.55 : 1
        }
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[styles.fill, { width: fillWidth, backgroundColor: fillBg }]}
      />
      <View style={styles.content}>
        <Ionicons
          name={destructive ? 'shield-outline' : 'hand-left-outline'}
          size={17}
          color={textColor}
        />
        <AppText variant="body" weight="800" style={{ color: textColor }}>
          {holding ? holdingLabel : label}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'relative',
    minHeight: 50,
    borderRadius: 14,
    borderWidth: 1.5,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center'
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
    zIndex: 2
  }
});
