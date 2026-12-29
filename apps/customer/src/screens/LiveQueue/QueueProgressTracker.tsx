import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { QueueEntryWithDetails } from '@quickcut/shared';
import { AppText } from '@quickcut/ui';
import { resolveQueueProgressSteps } from '../../utils/queueUi';
import { Glass, useQueueColors } from './QueueKit';

interface QueueProgressTrackerProps {
  status: QueueEntryWithDetails['status'];
  checkedInAt?: string | null;
  animate: boolean;
  next?: boolean;
}

const icons = [
  'ticket-outline',
  'time-outline',
  'qr-code-outline',
  'cut-outline',
  'sparkles-outline'
] as const;

export function QueueProgressTracker({
  status,
  checkedInAt,
  animate,
  next
}: QueueProgressTrackerProps) {
  const colors = useQueueColors();
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const steps = resolveQueueProgressSteps({ status, checkedInAt });
  const interrupted = ['skipped', 'cancelled', 'no_show', 'expired'].includes(status);
  const complete = status === 'completed';
  // A call invites check-in. It does not confirm the customer has checked in.
  const index = steps.findIndex(step => step.state === 'active');
  const current = index >= 0 ? index : complete ? steps.length - 1 : 2;
  const invited = status === 'called' && !checkedInAt;
  const label = invited ? 'Ready for check-in' : steps[current].label;
  const animationsActive = animate && !interrupted;
  const progress = useRef(new Animated.Value(current)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const success = colors.dark ? '#70DCA0' : '#17704D';
  const segment = width / steps.length;
  const compact = segment < 46 * fontScale;

  useEffect(() => {
    pulse.setValue(0);
    if (!animationsActive) {
      progress.setValue(current);
      return;
    }
    const fill = Animated.timing(progress, {
      toValue: current,
      duration: 480,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
      isInteraction: false
    });
    const highlight = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1450,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
        isInteraction: false
      }),
      { iterations: next ? 4 : 2 }
    );
    fill.start();
    if (!complete) highlight.start();
    return () => {
      fill.stop();
      highlight.stop();
    };
  }, [animationsActive, complete, current, progress, pulse, checkedInAt, next]);

  if (interrupted) return null;

  return (
    <Glass style={{ gap: 16 }}>
      <View
        style={[styles.header, compact && { flexDirection: 'column', alignItems: 'flex-start' }]}
        accessible
        accessibilityLiveRegion="polite"
      >
        <AppText weight="700" style={[!compact && { flex: 1 }, { color: colors.ink }]}>
          {label}
        </AppText>
        <AppText variant="caption" style={{ color: colors.muted }}>
          Step {current + 1} of {steps.length}
        </AppText>
      </View>
      <View style={styles.steps} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
        {width > 0 && (
          <View
            style={[
              styles.track,
              { left: segment / 2, right: segment / 2, backgroundColor: colors.line }
            ]}
          >
            <Animated.View
              style={[
                StyleSheet.absoluteFill,
                {
                  backgroundColor: success,
                  transform: [
                    {
                      translateX: progress.interpolate({
                        inputRange: [0, steps.length - 1],
                        outputRange: [segment - width, 0],
                        extrapolate: 'clamp'
                      })
                    }
                  ]
                }
              ]}
            />
          </View>
        )}
        {steps.map((step, i) => {
          const active = i === current && !complete;
          const done = step.state === 'done';
          const fill = active ? '#F3C770' : done ? success : colors.dark ? '#382822' : '#FFF9F0';
          const text = step.key === 'checked_in' && !done ? 'Check in' : step.label;
          const symbol = done ? 'checkmark' : icons[i];
          return (
            <View
              key={step.key}
              style={styles.step}
              accessible
              accessibilityLabel={
                text + (active ? ', current' : done ? ', complete' : ', upcoming')
              }
            >
              {active && animationsActive && (
                <Animated.View
                  style={[
                    styles.ring,
                    {
                      opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.75, 0] }),
                      transform: [
                        { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }
                      ]
                    }
                  ]}
                />
              )}
              <Animated.View
                style={[
                  styles.node,
                  {
                    borderColor: active || done ? fill : colors.muted,
                    backgroundColor: fill,
                    transform: [
                      {
                        scale: progress.interpolate({
                          inputRange: [i - 0.5, i - 0.15, i, i + 0.25, i + 1],
                          outputRange: [1, 1.12, 1, 1.12, 1],
                          extrapolate: 'clamp'
                        })
                      }
                    ]
                  }
                ]}
              >
                <Ionicons
                  name={symbol}
                  size={16}
                  color={
                    active ? '#392118' : done ? (colors.dark ? '#123628' : '#FFF') : colors.muted
                  }
                />
              </Animated.View>
              {!compact && (
                <AppText
                  align="center"
                  weight={active ? '700' : '500'}
                  style={[styles.label, { color: active ? colors.ink : colors.muted }]}
                >
                  {step.key === 'completed' && segment < 66 * fontScale ? 'Done' : text}
                </AppText>
              )}
            </View>
          );
        })}
      </View>
    </Glass>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  steps: { flexDirection: 'row' },
  step: { flex: 1, alignItems: 'center', gap: 8 },
  track: { position: 'absolute', top: 13, height: 2, overflow: 'hidden' },
  ring: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#F3C770'
  },
  node: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  label: { fontSize: 12, lineHeight: 16 }
});
