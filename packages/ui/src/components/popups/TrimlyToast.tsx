import React, { useEffect, useRef } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { POPUP_THEME } from '@quickcut/shared';
import { useTheme } from '../../theme';
import { AppText } from '../AppText';

export type ToastTone = 'success' | 'info' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  tone: ToastTone;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
  position?: 'top' | 'bottom';
}

export interface TrimlyToastProps {
  toast: ToastItem | null;
  onDismiss: () => void;
}

export function TrimlyToast({ toast, onDismiss }: TrimlyToastProps) {
  const theme = useTheme();
  const pal = POPUP_THEME[theme.mode];
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(24)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!toast) return;
    translateY.setValue(toast.position === 'top' ? -24 : 24);
    opacity.setValue(0);
    Animated.parallel([
      Animated.spring(translateY, { toValue: 0, friction: 9, tension: 120, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true })
    ]).start();

    const ms = toast.durationMs ?? POPUP_THEME.toastDurationsMs[toast.tone];
    const timer = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 150, useNativeDriver: true }).start(() => {
        onDismiss();
      });
    }, ms);
    return () => clearTimeout(timer);
  }, [onDismiss, opacity, toast, translateY]);

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 8,
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dy) > 28) onDismiss();
      }
    })
  ).current;

  if (!toast) return null;

  const toneColors =
    toast.tone === 'success'
      ? pal.success
      : toast.tone === 'error'
        ? pal.error
        : toast.tone === 'warning'
          ? pal.warning
          : pal.info;

  const iconName =
    toast.tone === 'success'
      ? 'checkmark-circle'
      : toast.tone === 'error'
        ? 'alert-circle'
        : toast.tone === 'warning'
          ? 'warning'
          : 'information-circle';

  const isTop = toast.position === 'top';

  return (
    <Animated.View
      pointerEvents="box-none"
      {...pan.panHandlers}
      style={[
        styles.wrapper,
        isTop
          ? { top: Math.max(insets.top, 12) + 8 }
          : { bottom: Math.max(insets.bottom, 12) + 78 },
        { opacity, transform: [{ translateY }] }
      ]}
    >
      <View
        style={[
          styles.toast,
          {
            backgroundColor: pal.surface,
            borderColor: toneColors.border,
            borderLeftColor: toneColors.solid
          },
          theme.shadows.md
        ]}
      >
        <Ionicons name={iconName} size={20} color={toneColors.solid} />
        <AppText variant="caption" weight="700" color="primary" style={styles.msg}>
          {toast.message}
        </AppText>
        {toast.actionLabel && toast.onAction ? (
          <Pressable
            onPress={() => {
              toast.onAction?.();
              onDismiss();
            }}
            hitSlop={8}
          >
            <AppText variant="caption" weight="800" style={{ color: pal.gold }}>
              {toast.actionLabel}
            </AppText>
          </Pressable>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 9999,
    alignItems: 'center'
  },
  toast: {
    width: '100%',
    maxWidth: 440,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderLeftWidth: 4
  },
  msg: {
    flex: 1
  }
});
