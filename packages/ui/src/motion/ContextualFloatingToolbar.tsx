import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText } from '../components/AppText';
import { useTheme } from '../theme';
import { MOTION_DURATIONS } from './motionConfig';
import { useReducedMotion } from './useMotionPreferences';

export interface ContextualToolbarAction {
  key: string;
  label: string;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  variant?: 'primary' | 'secondary' | 'danger';
  onPress: () => void;
}

export interface ContextualFloatingToolbarProps {
  visible: boolean;
  summary: string;
  subtitle?: string;
  actions: readonly ContextualToolbarAction[];
  onClear?: () => void;
}

/**
 * 08. Contextual Floating Toolbar.
 * Slides and fades in smoothly when users select items, automatically dismissing when cleared.
 */
export function ContextualFloatingToolbar({
  visible,
  summary,
  subtitle,
  actions,
  onClear
}: ContextualFloatingToolbarProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(visible ? 1 : 0)).current;

  useEffect(() => {
    if (reduced) {
      progress.setValue(visible ? 1 : 0);
      return;
    }
    Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: MOTION_DURATIONS.toolbarSlide,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true
    }).start();
  }, [visible, reduced, progress]);

  if (!visible) return null;

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [18, 0]
  });

  return (
    <Animated.View
      style={[
        styles.bar,
        {
          backgroundColor: theme.mode === 'dark' ? '#241914' : '#3B2118',
          borderColor: theme.colors.accent,
          opacity: progress,
          transform: [{ translateY }]
        },
        theme.shadows.lg
      ]}
    >
      <View style={styles.left}>
        <AppText variant="caption" weight="800" style={styles.summary}>
          {summary}
        </AppText>
        {subtitle ? (
          <AppText variant="micro" style={styles.subtitle}>
            {subtitle}
          </AppText>
        ) : null}
      </View>

      <View style={styles.actions}>
        {actions.map(action => {
          const isPrimary = action.variant !== 'secondary' && action.variant !== 'danger';
          const bg =
            action.variant === 'danger'
              ? theme.colors.status.danger.solid
              : isPrimary
                ? theme.colors.accent
                : 'rgba(255,255,255,0.12)';
          const fg = isPrimary ? '#21130D' : '#FFFFFF';
          return (
            <TouchableOpacity
              key={action.key}
              activeOpacity={0.85}
              onPress={action.onPress}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              style={[styles.btn, { backgroundColor: bg }]}
            >
              {action.icon ? <Ionicons name={action.icon} size={14} color={fg} /> : null}
              <AppText variant="micro" weight="800" style={{ color: fg }}>
                {action.label}
              </AppText>
            </TouchableOpacity>
          );
        })}

        {onClear ? (
          <TouchableOpacity
            onPress={onClear}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Clear selection"
            style={styles.closeBtn}
          >
            <Ionicons name="close" size={16} color="#D8C8BD" />
          </TouchableOpacity>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10
  },
  left: {
    flexShrink: 1,
    gap: 1
  },
  summary: {
    color: '#FFF8EF'
  },
  subtitle: {
    color: '#D8C8BD'
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap'
  },
  btn: {
    minHeight: 34,
    borderRadius: 10,
    paddingHorizontal: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
