import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type QueueEntryWithDetails } from '@quickcut/shared';
import { useResponsiveLayout, AppText, useTheme } from '@quickcut/ui';
import { useTrimlyAnimationsOptional } from '../../components/animations';
import { type QueueProgressStepState, resolveQueueProgressSteps } from '../../utils/queueUi';

interface QueueProgressTrackerProps {
  status: QueueEntryWithDetails['status'];
  checkedInAt?: string | null;
}

export function QueueProgressTracker({ status, checkedInAt }: QueueProgressTrackerProps) {
  const theme = useTheme();
  const { stack } = useResponsiveLayout();
  const anim = useTrimlyAnimationsOptional();
  const animationsActive = anim?.animationsActive ?? true;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!animationsActive) {
      pulseAnim.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.45,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true
        })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [animationsActive, pulseAnim]);

  const steps = resolveQueueProgressSteps({ status, checkedInAt });

  const getStepColors = (state: QueueProgressStepState) => {
    if (state === 'done') {
      return {
        circleBg: theme.colors.status.success.solid,
        circleBorder: theme.colors.status.success.solid,
        iconColor: theme.colors.surface,
        labelColor: 'primary' as const
      };
    }
    if (state === 'active') {
      return {
        circleBg: theme.colors.accentSoft,
        circleBorder: theme.colors.accent,
        iconColor: theme.colors.ink,
        labelColor: 'ink' as const
      };
    }
    if (state === 'cancelled') {
      return {
        circleBg: theme.colors.status.danger.bg,
        circleBorder: theme.colors.status.danger.solid,
        iconColor: theme.colors.status.danger.text,
        labelColor: 'danger' as const
      };
    }
    return {
      circleBg: theme.colors.surface,
      circleBorder: theme.colors.borderStrong,
      iconColor: theme.colors.textMuted,
      labelColor: 'muted' as const
    };
  };

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border
        }
      ]}
    >
      <View style={[styles.stepsRow, stack && { flexDirection: 'column' }]}>
        {steps.map((step, index) => {
          const colors = getStepColors(step.state);
          const isLast = index === steps.length - 1;
          const nextDone =
            !isLast && (steps[index + 1]?.state === 'done' || steps[index + 1]?.state === 'active');

          return (
            <React.Fragment key={step.key}>
              <View
                style={[styles.stepItem, stack && { width: '100%', flexDirection: 'row', gap: 10 }]}
              >
                <Animated.View
                  style={[
                    styles.dot,
                    {
                      backgroundColor: colors.circleBg,
                      borderColor: colors.circleBorder,
                      opacity: step.state === 'active' ? pulseAnim : 1
                    }
                  ]}
                >
                  {step.state === 'done' ? (
                    <Ionicons name="checkmark" size={12} color={colors.iconColor} />
                  ) : step.state === 'cancelled' ? (
                    <Ionicons name="close" size={12} color={colors.iconColor} />
                  ) : step.state === 'active' ? (
                    <View style={[styles.activeInnerDot, { backgroundColor: theme.colors.ink }]} />
                  ) : null}
                </Animated.View>
                <AppText
                  variant="micro"
                  weight={step.state === 'active' || step.state === 'done' ? '700' : '500'}
                  color={colors.labelColor}
                  align="center"
                  numberOfLines={stack ? undefined : 2}
                  style={styles.stepLabel}
                >
                  {step.label}
                </AppText>
              </View>

              {!isLast ? (
                <View
                  style={[
                    styles.connector,
                    stack && { flex: 0, width: 2, height: 12, marginLeft: 10, marginTop: 0 },
                    {
                      backgroundColor:
                        step.state === 'done' && nextDone
                          ? theme.colors.status.success.solid
                          : theme.colors.border
                    }
                  ]}
                />
              ) : null}
            </React.Fragment>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 12
  },
  stepsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between'
  },
  stepItem: {
    alignItems: 'center',
    width: 52,
    gap: 5
  },
  dot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center'
  },
  activeInnerDot: {
    width: 7,
    height: 7,
    borderRadius: 4
  },
  stepLabel: { flexShrink: 1, fontSize: 10, lineHeight: 13 },
  connector: {
    flex: 1,
    height: 2,
    marginTop: 10,
    marginHorizontal: -6,
    borderRadius: 1
  }
});
