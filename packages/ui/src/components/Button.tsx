import React, { useCallback, useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  StyleProp,
  StyleSheet,
  TouchableOpacity,
  View,
  ViewStyle
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { IoniconName, usePreferences, useTheme } from '../theme';
import { AppText } from './AppText';

const AnimatedTouchable = Animated.createAnimatedComponent(TouchableOpacity);
const PRESS_SCALE = 0.97;
const DOUBLE_TAP_GUARD_MS = 250;

export type ButtonVariant = 'primary' | 'accent' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IoniconName;
  iconRight?: IoniconName;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label: sourceLabel,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  iconRight,
  loading = false,
  disabled = false,
  fullWidth = false,
  accessibilityLabel,
  style
}: ButtonProps) {
  const theme = useTheme();
  const label = usePreferences().t(sourceLabel);
  const isDisabled = disabled || loading;
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const reduceMotionRef = useRef(false);
  const lastPressAtRef = useRef(0);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(enabled => {
        if (mounted) reduceMotionRef.current = enabled;
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', enabled => {
      reduceMotionRef.current = enabled;
      if (enabled) scaleAnim.setValue(1);
    });
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, [scaleAnim]);

  const animateScale = useCallback(
    (toValue: number) => {
      if (reduceMotionRef.current) return;
      Animated.timing(scaleAnim, {
        toValue,
        duration: theme.animation.press,
        useNativeDriver: true
      }).start();
    },
    [scaleAnim, theme.animation.press]
  );

  const handlePressIn = useCallback(() => {
    if (isDisabled) return;
    animateScale(PRESS_SCALE);
  }, [animateScale, isDisabled]);

  const handlePressOut = useCallback(() => {
    animateScale(1);
  }, [animateScale]);

  const handlePress = useCallback(() => {
    if (isDisabled || !onPress) return;
    const now = Date.now();
    if (now - lastPressAtRef.current < DOUBLE_TAP_GUARD_MS) {
      return;
    }
    lastPressAtRef.current = now;
    onPress();
  }, [isDisabled, onPress]);

  const palette = {
    primary: {
      bg: theme.colors.ink,
      border: theme.colors.ink,
      fg: theme.colors.onInk
    },
    accent: {
      bg: theme.colors.accent,
      border: theme.colors.accent,
      fg: theme.colors.onAccent
    },
    outline: {
      bg: theme.colors.surface,
      border: theme.colors.borderStrong,
      fg: theme.colors.text
    },
    ghost: {
      bg: 'transparent',
      border: 'transparent',
      fg: theme.colors.ink
    },
    danger: {
      bg: theme.colors.status.danger.bg,
      border: theme.colors.status.danger.border,
      fg: theme.colors.status.danger.text
    }
  }[variant];

  const paddingVertical = size === 'sm' ? 9 : size === 'lg' ? 14 : 11;
  const paddingHorizontal =
    size === 'sm' ? theme.spacing.md : size === 'lg' ? theme.spacing.xl : theme.spacing.lg;
  const iconSize = size === 'sm' ? theme.iconSizes.sm : size === 'lg' ? theme.iconSizes.md : 17;

  return (
    <AnimatedTouchable
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={isDisabled}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={[
        styles.base,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderRadius: theme.radius.md,
          minHeight: theme.componentHeights.touchMin,
          minWidth: theme.componentHeights.touchMin,
          paddingVertical,
          paddingHorizontal,
          transform: [{ scale: scaleAnim }]
        },
        fullWidth && styles.fullWidth,
        isDisabled && styles.disabled,
        style
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.fg} />
      ) : (
        <View style={styles.contentRow}>
          {icon ? <Ionicons name={icon} size={iconSize} color={palette.fg} /> : null}
          <AppText
            variant={size === 'sm' ? 'caption' : 'body'}
            weight="700"
            style={{ color: palette.fg, flexShrink: 1, textAlign: 'center' }}
          >
            {label}
          </AppText>
          {iconRight ? <Ionicons name={iconRight} size={iconSize} color={palette.fg} /> : null}
        </View>
      )}
    </AnimatedTouchable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    minWidth: 48,
    maxWidth: '100%',
    flexShrink: 1,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  fullWidth: {
    width: '100%'
  },
  disabled: {
    opacity: 0.55
  },
  contentRow: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8
  }
});
