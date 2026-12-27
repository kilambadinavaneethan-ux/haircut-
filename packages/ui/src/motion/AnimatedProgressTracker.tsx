import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText } from '../components/AppText';
import { useTheme } from '../theme';
import { MOTION_DURATIONS } from './motionConfig';
import { useIsAppActive, useReducedMotion } from './useMotionPreferences';

export type ProgressStepState = 'done' | 'active' | 'pending' | 'failed';

export interface AnimatedProgressStep {
  key: string;
  label: string;
  state: ProgressStepState;
}

export interface AnimatedProgressTrackerProps {
  steps: readonly AnimatedProgressStep[];
  /** When true, displays a smooth indeterminate progress bar below the steps (never fake %). */
  indeterminate?: boolean;
  /** Optional accessibility label summarizing live backend state. */
  accessibilityLabel?: string;
}

/**
 * 02. Animated Progress Indicators.
 * Progressive connecting line fill, animated checkmarks, subtle golden pulse on active step,
 * and indeterminate bar when exact server completion percentage is unknown.
 */
export function AnimatedProgressTracker({
  steps,
  indeterminate = false,
  accessibilityLabel
}: AnimatedProgressTrackerProps) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';
  const reduced = useReducedMotion();
  const appActive = useIsAppActive();

  const lastDoneIdx = steps.reduce((acc, s, i) => (s.state === 'done' || s.state === 'active' ? i : acc), -1);
  const ratio = steps.length > 1 ? Math.max(0, lastDoneIdx) / (steps.length - 1) : 0;

  const lineProgress = useRef(new Animated.Value(ratio)).current;
  const activePulse = useRef(new Animated.Value(1)).current;
  const indeterminateX = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduced) {
      lineProgress.setValue(ratio);
      return;
    }
    Animated.timing(lineProgress, {
      toValue: ratio,
      duration: MOTION_DURATIONS.progressStep,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false
    }).start();
  }, [ratio, reduced, lineProgress]);

  useEffect(() => {
    const hasActive = steps.some(s => s.state === 'active');
    if (!hasActive || reduced || !appActive) {
      activePulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(activePulse, {
          toValue: 1.18,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true
        }),
        Animated.timing(activePulse, {
          toValue: 1,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true
        })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [steps, reduced, appActive, activePulse]);

  useEffect(() => {
    if (!indeterminate || reduced || !appActive) {
      indeterminateX.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(indeterminateX, {
        toValue: 1,
        duration: 1250,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true
      })
    );
    loop.start();
    return () => loop.stop();
  }, [indeterminate, reduced, appActive, indeterminateX]);

  const fillWidth = lineProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%']
  });

  const barTranslate = indeterminateX.interpolate({
    inputRange: [0, 1],
    outputRange: [-120, 260]
  });

  const successColor = theme.colors.status.success.solid;
  const goldColor = theme.colors.accent;
  const dangerColor = theme.colors.status.danger.solid;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border
        }
      ]}
      accessibilityLabel={accessibilityLabel ?? 'Progress tracker'}
    >
      <View style={styles.trackRow}>
        {/* Connecting base + progressive filled line */}
        <View style={[styles.lineBase, { backgroundColor: theme.colors.border }]}>
          <Animated.View
            style={[
              styles.lineFill,
              {
                backgroundColor: successColor,
                width: fillWidth
              }
            ]}
          />
        </View>

        {steps.map(step => {
          const isDone = step.state === 'done';
          const isActive = step.state === 'active';
          const isFailed = step.state === 'failed';

          const circleBg = isDone
            ? successColor
            : isFailed
              ? dangerColor
              : isActive
                ? theme.colors.accentSoft
                : theme.colors.surface;
          const circleBorder = isDone
            ? successColor
            : isFailed
              ? dangerColor
              : isActive
                ? goldColor
                : theme.colors.borderStrong;

          return (
            <View key={step.key} style={styles.stepCol}>
              <Animated.View
                style={[
                  styles.circle,
                  {
                    backgroundColor: circleBg,
                    borderColor: circleBorder,
                    transform: isActive ? [{ scale: activePulse }] : undefined
                  }
                ]}
              >
                {isDone ? (
                  <Ionicons
                    name="checkmark"
                    size={13}
                    color={isDark ? '#12100F' : '#FFFFFF'}
                  />
                ) : isFailed ? (
                  <Ionicons name="close" size={13} color="#FFFFFF" />
                ) : isActive ? (
                  <View style={[styles.activeDot, { backgroundColor: goldColor }]} />
                ) : null}
              </Animated.View>
              <AppText
                variant="micro"
                weight={isDone || isActive ? '700' : '500'}
                color={isFailed ? 'danger' : isDone || isActive ? 'primary' : 'muted'}
                align="center"
                numberOfLines={2}
                style={styles.label}
              >
                {step.label}
              </AppText>
            </View>
          );
        })}
      </View>

      {indeterminate ? (
        <View style={[styles.indetTrack, { backgroundColor: theme.colors.surfaceMuted }]}>
          <Animated.View
            style={[
              styles.indetBar,
              {
                backgroundColor: goldColor,
                transform: [{ translateX: barTranslate }]
              }
            ]}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 14,
    gap: 10
  },
  trackRow: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between'
  },
  lineBase: {
    position: 'absolute',
    left: 20,
    right: 20,
    top: 11,
    height: 2.5,
    borderRadius: 2,
    overflow: 'hidden'
  },
  lineFill: {
    height: '100%',
    borderRadius: 2
  },
  stepCol: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    zIndex: 2
  },
  circle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  activeDot: {
    width: 8,
    height: 8,
    borderRadius: 4
  },
  label: {
    fontSize: 10.5,
    lineHeight: 13
  },
  indetTrack: {
    height: 3,
    borderRadius: 2,
    overflow: 'hidden'
  },
  indetBar: {
    width: 96,
    height: '100%',
    borderRadius: 2
  }
});
