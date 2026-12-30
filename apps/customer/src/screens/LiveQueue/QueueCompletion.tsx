import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { QueueEntryWithDetails } from '@quickcut/shared';
import { AppText } from '@quickcut/ui';
import { TrimlyLogo } from '../../components/Brand';
import { useTrimlyAnimationsOptional } from '../../components/animations/AnimationProvider';
import {
  claimAnimationEventOnce,
  getAnimationEventGuardEpoch
} from '../../components/animations/useAnimationEventGuard';
import { Glass, QueueAction, useQueueColors } from './QueueKit';

interface QueueCompletionProps {
  entry: QueueEntryWithDetails;
  animate: boolean;
  onHome: () => void;
  onHistory: () => void;
  onBookAgain?: () => void;
}

const end = 1450;

function CompletionTicket({ entry, animate }: Pick<QueueCompletionProps, 'entry' | 'animate'>) {
  const colors = useQueueColors();
  const particles = useTrimlyAnimationsOptional()?.sparklesActive ?? true;
  const [width, setWidth] = useState(0);
  const ready = width > 0;
  const play = useRef(animate);
  const time = useRef(new Animated.Value(animate ? 0 : end)).current;
  const claim = useRef<Promise<boolean> | null>(null);

  useEffect(() => {
    if (!animate) play.current = false;
    if (!play.current) {
      time.setValue(end);
      return;
    }
    if (!ready) return;
    let disposed = false;
    // Share the global completion event guard, including across navigation remounts.
    const epoch = getAnimationEventGuardEpoch();
    claim.current ??= claimAnimationEventOnce('scissor:' + entry.id, epoch);
    const cut = Animated.timing(time, {
      toValue: end,
      duration: end,
      easing: Easing.linear,
      useNativeDriver: true,
      isInteraction: false
    });
    void claim.current
      .catch(() => false)
      .then(fresh => {
        if (disposed) return;
        if (fresh && epoch === getAnimationEventGuardEpoch()) cut.start();
        else time.setValue(end);
      });
    return () => {
      disposed = true;
      cut.stop();
    };
  }, [animate, entry.id, ready, time]);

  const frame = (inputRange: number[], outputRange: number[]) =>
    time.interpolate({ inputRange, outputRange, extrapolate: 'clamp' });
  const travel = Math.max(0, width / 2 - 20);
  const surface = colors.dark ? '#30251F' : '#FFF9EF';
  const burst = frame([1040, 1450], [0, 1]);
  return (
    <Animated.View
      style={{
        transform: [{ scale: frame([0, 220], [0.96, 1]) }, { translateY: frame([0, 220], [12, 0]) }]
      }}
    >
      <View style={[styles.top, { backgroundColor: surface }]}>
        <View style={styles.badge}>
          <Animated.View
            style={[
              styles.check,
              {
                opacity: frame([940, 1090], [0, 1]),
                transform: [{ scale: frame([940, 1140, 1260], [0.4, 1.12, 1]) }]
              }
            ]}
          >
            <Ionicons name="checkmark" size={32} color="#123628" />
          </Animated.View>
          {particles &&
            animate &&
            Array.from({ length: 8 }, (_, i) => {
              const angle = (i * Math.PI) / 4;
              const radius = i % 2 ? 48 : 56;
              return (
                <Animated.View
                  key={i}
                  style={[
                    styles.spark,
                    {
                      opacity: frame([1040, 1100, 1270, 1450], [0, 1, 0.85, 0]),
                      transform: [
                        { translateX: Animated.multiply(burst, Math.cos(angle) * radius) },
                        { translateY: Animated.multiply(burst, Math.sin(angle) * radius) },
                        { rotate: '45deg' }
                      ]
                    }
                  ]}
                />
              );
            })}
        </View>
        <AppText
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          weight="700"
          align="center"
          style={[styles.title, { color: colors.ink }]}
        >
          Looking great!
        </AppText>
        <AppText align="center" style={{ color: colors.muted }}>
          Your service is complete.{'\n'}Thank you for choosing Trimmly.
        </AppText>
      </View>
      <Animated.View
        style={[
          styles.stub,
          {
            backgroundColor: surface,
            transform: [{ translateY: frame([840, 1100, 1240], [0, 12, 8]) }]
          }
        ]}
      >
        <AppText weight="700" align="center" style={{ color: colors.gold }}>
          Ticket #{entry.queue_number} · Completed
        </AppText>
        {!!entry.shop?.name && (
          <AppText align="center" style={{ color: colors.ink }}>
            {entry.shop.name}
          </AppText>
        )}
        <View
          style={styles.track}
          accessible={false}
          onLayout={event => setWidth(event.nativeEvent.layout.width)}
        >
          <View style={[styles.seam, { borderColor: colors.line }]} />
          <Animated.View
            style={[
              styles.mark,
              {
                opacity: frame([120, 240, 810, 930], [0, 1, 1, 0]),
                transform: [
                  { translateX: frame([220, 840], [-travel, travel]) },
                  { rotate: '90deg' }
                ]
              }
            ]}
          >
            <TrimlyLogo size={40} accessibilityLabel="" />
          </Animated.View>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

export function QueueCompletion({
  entry,
  animate,
  onHome,
  onHistory,
  onBookAgain
}: QueueCompletionProps) {
  const colors = useQueueColors();
  const complete = entry.status === 'completed';
  if (!complete && !['no_show', 'cancelled', 'skipped', 'expired'].includes(entry.status))
    return null;
  const message =
    entry.status === 'no_show'
      ? 'Marked as no-show'
      : entry.status === 'cancelled'
        ? 'Queue cancelled'
        : entry.status === 'skipped'
          ? 'Skipped · Please speak to the salon'
          : 'Ticket expired';

  return (
    <View style={{ gap: 24 }}>
      {complete ? (
        <CompletionTicket key={entry.id} entry={entry} animate={animate} />
      ) : (
        <Glass style={{ alignItems: 'center', gap: 8 }}>
          <Ionicons
            name="alert-circle-outline"
            size={40}
            color={colors.dark ? '#EC9393' : '#9A3434'}
          />
          <AppText weight="700" align="center" style={[styles.title, { color: colors.ink }]}>
            {message}
          </AppText>
          <AppText align="center" style={{ color: colors.muted }}>
            Ticket #{entry.queue_number}
            {entry.shop?.name ? ' · ' + entry.shop.name : ''}
          </AppText>
        </Glass>
      )}
      <View style={{ gap: 8 }}>
        {complete && onBookAgain && (
          <QueueAction primary label="Book Again" icon="calendar-outline" onPress={onBookAgain} />
        )}
        <QueueAction label="View in History" icon="time-outline" onPress={onHistory} />
        <QueueAction label="Back to Home" icon="home-outline" onPress={onHome} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: {
    padding: 24,
    paddingBottom: 32,
    gap: 8,
    alignItems: 'center',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12
  },
  stub: {
    gap: 4,
    padding: 16,
    paddingTop: 24,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24
  },
  track: {
    height: 40,
    top: -20,
    left: 16,
    right: 16,
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center'
  },
  seam: { width: '100%', height: 1, borderTopWidth: 1, borderStyle: 'dashed' },
  mark: { position: 'absolute', backgroundColor: '#3D2118', borderRadius: 20 },
  badge: { alignItems: 'center', justifyContent: 'center', height: 80, width: 80 },
  check: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#70DCA0',
    alignItems: 'center',
    justifyContent: 'center'
  },
  spark: { position: 'absolute', width: 5, height: 5, backgroundColor: '#E7BB68' },
  title: { fontSize: 24, lineHeight: 32 }
});
