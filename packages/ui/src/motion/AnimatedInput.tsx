import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  TextInput,
  type TextInputProps,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText } from '../components/AppText';
import { useTheme } from '../theme';
import { MOTION_DURATIONS } from './motionConfig';
import { useReducedMotion } from './useMotionPreferences';

export interface AnimatedInputProps extends TextInputProps {
  label?: string;
  error?: string | null;
  valid?: boolean;
  /** Increment to trigger subtle horizontal shake on failed form submit. */
  shakeTrigger?: number;
  helperText?: string;
  rightSlot?: React.ReactNode;
}

/**
 * 04. Animated Input Feedback.
 * Golden border highlight on focus, green checkmark when valid, red border + gentle shake
 * + inline error message on failed submission. Preserves user input at all times.
 */
export function AnimatedInput({
  label,
  error = null,
  valid = false,
  shakeTrigger = 0,
  helperText,
  rightSlot,
  onFocus,
  onBlur,
  style,
  ...rest
}: AnimatedInputProps) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';
  const reduced = useReducedMotion();
  const [focused, setFocused] = useState(false);

  const shakeX = useRef(new Animated.Value(0)).current;
  const checkScale = useRef(new Animated.Value(valid ? 1 : 0)).current;
  const errorOpacity = useRef(new Animated.Value(error ? 1 : 0)).current;
  const prevShakeRef = useRef(shakeTrigger);

  useEffect(() => {
    if (shakeTrigger === prevShakeRef.current || !error) return;
    prevShakeRef.current = shakeTrigger;
    if (reduced) return;

    shakeX.setValue(0);
    Animated.sequence([
      Animated.timing(shakeX, { toValue: -7, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeX, { toValue: 7, duration: 65, useNativeDriver: true }),
      Animated.timing(shakeX, { toValue: -4, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeX, { toValue: 4, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeX, { toValue: 0, duration: 55, useNativeDriver: true })
    ]).start();
  }, [shakeTrigger, error, reduced, shakeX]);

  useEffect(() => {
    if (reduced) {
      checkScale.setValue(valid && !error ? 1 : 0);
      return;
    }
    Animated.spring(checkScale, {
      toValue: valid && !error ? 1 : 0,
      speed: 26,
      bounciness: 6,
      useNativeDriver: true
    }).start();
  }, [valid, error, reduced, checkScale]);

  useEffect(() => {
    if (reduced) {
      errorOpacity.setValue(error ? 1 : 0);
      return;
    }
    Animated.timing(errorOpacity, {
      toValue: error ? 1 : 0,
      duration: MOTION_DURATIONS.inputFeedback,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true
    }).start();
  }, [error, reduced, errorOpacity]);

  const borderColor = error
    ? theme.colors.status.danger.solid
    : focused
      ? theme.colors.accent
      : theme.colors.border;

  const inputBg = focused
    ? isDark
      ? '#2E231D'
      : '#FFFCF6'
    : theme.colors.inputBackground;

  return (
    <View style={styles.wrap}>
      {label ? (
        <AppText
          variant="caption"
          weight="700"
          color={error ? 'danger' : focused ? 'primary' : 'secondary'}
        >
          {label}
        </AppText>
      ) : null}

      <Animated.View
        style={[
          styles.field,
          {
            backgroundColor: inputBg,
            borderColor,
            borderWidth: focused || Boolean(error) ? 1.6 : 1,
            transform: [{ translateX: shakeX }]
          }
        ]}
      >
        <TextInput
          {...rest}
          placeholderTextColor={theme.colors.placeholder}
          selectionColor={theme.colors.accent}
          onFocus={e => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={e => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, { color: theme.colors.text }, style]}
        />

        {valid && !error ? (
          <Animated.View style={{ transform: [{ scale: checkScale }] }}>
            <Ionicons
              name="checkmark-circle"
              size={19}
              color={theme.colors.status.success.solid}
            />
          </Animated.View>
        ) : null}

        {rightSlot}
      </Animated.View>

      {error ? (
        <Animated.View style={[styles.errorRow, { opacity: errorOpacity }]}>
          <Ionicons
            name="alert-circle-outline"
            size={13}
            color={theme.colors.status.danger.text}
          />
          <AppText variant="micro" color="danger" style={styles.errorText}>
            {error}
          </AppText>
        </Animated.View>
      ) : helperText ? (
        <AppText variant="micro" color="muted">
          {helperText}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 5
  },
  field: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  input: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 10
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5
  },
  errorText: {
    flex: 1
  }
});
