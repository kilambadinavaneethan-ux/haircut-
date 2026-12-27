import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText } from '../components/AppText';
import { Button } from '../components/Button';
import { TrimlyLogo } from '../components/TrimlyLogo';
import { type IoniconName, useTheme } from '../theme';
import { MOTION_DURATIONS } from './motionConfig';
import { useReducedMotion } from './useMotionPreferences';

export type EmptyStateKind = 'empty' | 'no_results' | 'error' | 'permission_denied';

export interface AnimatedEmptyStateProps {
  kind?: EmptyStateKind;
  title: string;
  subtitle?: string;
  icon?: IoniconName;
  showTrimlyLogo?: boolean;
  actionLabel?: string;
  onAction?: () => void;
}

/**
 * 11. Animated Empty-State Transitions.
 * Soft fade + scale entrance distinguishing empty data, no matching results, errors, and permission denials.
 * Never display this while loading.
 */
export function AnimatedEmptyState({
  kind = 'empty',
  title,
  subtitle,
  icon,
  showTrimlyLogo = false,
  actionLabel,
  onAction
}: AnimatedEmptyStateProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const opacity = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const scale = useRef(new Animated.Value(reduced ? 1 : 0.94)).current;

  useEffect(() => {
    if (reduced) {
      opacity.setValue(1);
      scale.setValue(1);
      return;
    }
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: MOTION_DURATIONS.emptyStateEnter,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true
      }),
      Animated.spring(scale, {
        toValue: 1,
        damping: 22,
        stiffness: 200,
        useNativeDriver: true
      })
    ]).start();
  }, [reduced, opacity, scale, title, kind]);

  const resolvedIcon: IoniconName =
    icon ??
    (kind === 'error'
      ? 'cloud-offline-outline'
      : kind === 'permission_denied'
        ? 'lock-closed-outline'
        : kind === 'no_results'
          ? 'search-outline'
          : 'sparkles-outline');

  const circleBg =
    kind === 'error'
      ? theme.colors.status.danger.bg
      : kind === 'permission_denied'
        ? theme.colors.status.warning.bg
        : theme.colors.accentSoft;

  const iconColor =
    kind === 'error'
      ? theme.colors.status.danger.text
      : kind === 'permission_denied'
        ? theme.colors.status.warning.text
        : theme.colors.accent;

  return (
    <Animated.View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          opacity,
          transform: [{ scale }]
        }
      ]}
    >
      <View
        style={[
          styles.iconCircle,
          { backgroundColor: circleBg, borderColor: theme.colors.border }
        ]}
      >
        {showTrimlyLogo ? (
          <TrimlyLogo variant="transparent" size={34} />
        ) : (
          <Ionicons name={resolvedIcon} size={28} color={iconColor} />
        )}
      </View>

      <AppText variant="subheading" weight="800" color="primary" align="center">
        {title}
      </AppText>

      {subtitle ? (
        <AppText variant="caption" color="secondary" align="center" style={styles.subtitle}>
          {subtitle}
        </AppText>
      ) : null}

      {actionLabel && onAction ? (
        <View style={styles.actionWrap}>
          <Button label={actionLabel} variant="primary" size="sm" onPress={onAction} />
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 20,
    paddingVertical: 26,
    alignItems: 'center',
    gap: 8
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4
  },
  subtitle: {
    maxWidth: 280,
    lineHeight: 18
  },
  actionWrap: {
    marginTop: 8
  }
});
