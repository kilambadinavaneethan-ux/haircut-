import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button } from '@quickcut/ui';
import { QRCodeDisplay } from '../QRCodeDisplay';
import {
  ANIMATION_COLORS,
  ANIMATION_DURATIONS,
  ANIMATION_SPRINGS,
  triggerTrimlyHaptic
} from './animationConfig';
import { GoldenParticles } from './GoldenParticles';
import { TrimlyAnimatedLogo } from './TrimlyAnimatedLogo';

export interface QueueTicketAnimationPayload {
  eventId: string;
  salonName: string;
  queueNumber: number;
  servicesLabel: string;
  stylistName: string;
  peopleAhead: number;
  estimatedMinutes: number;
  dateTimeLabel: string;
  paymentStatusLabel?: string;
  qrPayload?: string;
}

export interface QueueTicketAnimationProps {
  visible: boolean;
  payload: QueueTicketAnimationPayload | null;
  animationsActive: boolean;
  sparklesActive: boolean;
  hapticsEnabled: boolean;
  onTrackQueue: () => void;
  onViewDetails: () => void;
  onDone: () => void;
}

/**
 * Realistic digital queue ticket dispenser animation (800–1,200 ms).
 * - Clips paper progressively directly beneath the dispenser slot (`overflow: 'hidden'`).
 * - Triggers golden particles strictly when the check badge reveals.
 * - Uses explicit dark espresso colors on cream paper for dark-theme contrast.
 * - Stops animations & cancels delayed haptics on unmount/close.
 */
export function QueueTicketAnimation({
  visible,
  payload,
  animationsActive,
  sparklesActive,
  hapticsEnabled,
  onTrackQueue,
  onViewDetails,
  onDone
}: QueueTicketAnimationProps) {
  const slideY = useRef(new Animated.Value(animationsActive ? -220 : 0)).current;
  const unfoldScaleY = useRef(new Animated.Value(animationsActive ? 0.92 : 1)).current;
  const numberScale = useRef(new Animated.Value(animationsActive ? 0.65 : 1)).current;
  const checkOpacity = useRef(new Animated.Value(animationsActive ? 0 : 1)).current;
  const [burstActive, setBurstActive] = useState(false);

  useEffect(() => {
    if (!visible || !payload) {
      setBurstActive(false);
      return;
    }

    let cancelled = false;
    setBurstActive(false);

    if (!animationsActive) {
      slideY.setValue(0);
      unfoldScaleY.setValue(1);
      numberScale.setValue(1);
      checkOpacity.setValue(1);
      return;
    }

    slideY.setValue(-220);
    unfoldScaleY.setValue(0.92);
    numberScale.setValue(0.65);
    checkOpacity.setValue(0);

    const slideDur = Math.round(ANIMATION_DURATIONS.queueTicketMs * 0.58);
    const burstTimer = setTimeout(() => {
      if (!cancelled) setBurstActive(true);
    }, slideDur);

    const seq = Animated.sequence([
      Animated.parallel([
        Animated.timing(slideY, {
          toValue: 0,
          duration: slideDur,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true
        }),
        Animated.spring(unfoldScaleY, {
          toValue: 1,
          ...ANIMATION_SPRINGS.ticket
        })
      ]),
      Animated.parallel([
        Animated.spring(numberScale, {
          toValue: 1,
          ...ANIMATION_SPRINGS.pop
        }),
        Animated.timing(checkOpacity, {
          toValue: 1,
          duration: 280,
          useNativeDriver: true
        })
      ])
    ]);

    seq.start(({ finished }) => {
      if (finished && !cancelled) {
        triggerTrimlyHaptic('success', hapticsEnabled);
      }
    });

    return () => {
      cancelled = true;
      clearTimeout(burstTimer);
      seq.stop();
    };
  }, [
    animationsActive,
    checkOpacity,
    hapticsEnabled,
    numberScale,
    payload,
    slideY,
    unfoldScaleY,
    visible
  ]);

  if (!visible || !payload) return null;

  const hasAhead = Number.isFinite(payload.peopleAhead) && payload.peopleAhead >= 0;
  const hasEta = Number.isFinite(payload.estimatedMinutes) && payload.estimatedMinutes >= 0;

  return (
    <Modal
      visible={visible}
      transparent
      animationType={animationsActive ? 'fade' : 'none'}
      onRequestClose={onDone}
    >
      <View style={styles.backdrop}>
        <ScrollView contentContainerStyle={styles.scrollWrap} showsVerticalScrollIndicator={false}>
          <View style={styles.dispenserUnit}>
            <View style={styles.dispenserSlot}>
              <View style={styles.slotLine} />
              <AppText variant="micro" weight="700" style={styles.dispenserLabel}>
                TRIMMLY QUEUE DISPENSER
              </AppText>
            </View>

            {/* Clipped paper chute directly beneath the dispenser lip */}
            <View style={styles.paperChute}>
              <Animated.View
                style={[
                  styles.ticket,
                  {
                    transform: [{ translateY: slideY }, { scaleY: unfoldScaleY }]
                  }
                ]}
              >
                <View style={styles.topBand}>
                  <TrimlyAnimatedLogo size={30} animate={animationsActive} />
                  <View style={styles.topCopy}>
                    <AppText
                      variant="subheading"
                      weight="800"
                      style={{ color: ANIMATION_COLORS.white }}
                      numberOfLines={2}
                    >
                      {payload.salonName}
                    </AppText>
                    <AppText variant="micro" style={{ color: ANIMATION_COLORS.gold }}>
                      Live Queue Ticket Confirmed
                    </AppText>
                  </View>
                  <Animated.View style={[styles.checkBadge, { opacity: checkOpacity }]}>
                    <Ionicons name="checkmark" size={16} color={ANIMATION_COLORS.brown} />
                    <GoldenParticles
                      active={sparklesActive && burstActive}
                      count={6}
                      spread={28}
                      duration={520}
                    />
                  </Animated.View>
                </View>

                <View style={styles.body}>
                  <AppText variant="micro" weight="700" style={styles.eyebrow}>
                    YOUR TOKEN NUMBER
                  </AppText>
                  <Animated.View style={{ transform: [{ scale: numberScale }] }}>
                    <AppText variant="display" weight="800" style={styles.tokenText}>
                      #{payload.queueNumber}
                    </AppText>
                  </Animated.View>

                  <View style={styles.metricsRow}>
                    <View style={styles.metric}>
                      <AppText variant="micro" style={styles.paperMuted}>
                        Ahead
                      </AppText>
                      <AppText variant="subheading" weight="800" style={styles.paperText}>
                        {hasAhead ? payload.peopleAhead : '—'}
                      </AppText>
                    </View>
                    <View style={styles.metricDivider} />
                    <View style={styles.metric}>
                      <AppText variant="micro" style={styles.paperMuted}>
                        Est. Wait
                      </AppText>
                      <AppText variant="subheading" weight="800" style={styles.paperText}>
                        {hasEta ? `${payload.estimatedMinutes} min` : 'Syncing'}
                      </AppText>
                    </View>
                  </View>

                  <View style={styles.cutLine}>
                    <View style={styles.notchLeft} />
                    <View style={styles.dashedRule} />
                    <View style={styles.notchRight} />
                  </View>

                  <View style={styles.details}>
                    <Row label="Services" value={payload.servicesLabel} />
                    <Row label="Stylist" value={payload.stylistName} />
                    <Row label="Date & Time" value={payload.dateTimeLabel} />
                    {payload.paymentStatusLabel ? (
                      <Row label="Payment" value={payload.paymentStatusLabel} highlight />
                    ) : null}
                  </View>

                  {payload.qrPayload ? (
                    <View style={styles.qrWrap}>
                      <QRCodeDisplay value={payload.qrPayload} size={96} />
                    </View>
                  ) : null}
                </View>
              </Animated.View>
            </View>
          </View>

          <View style={styles.actions}>
            <Button label="Track My Queue" variant="primary" fullWidth onPress={onTrackQueue} />
            <Button label="View Details" variant="outline" fullWidth onPress={onViewDetails} />
            <TouchableOpacity onPress={onDone} style={styles.doneBtn} accessibilityRole="button">
              <AppText variant="caption" weight="700" style={{ color: ANIMATION_COLORS.gold }}>
                Done
              </AppText>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

function Row({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <View style={styles.row}>
      <AppText variant="caption" style={styles.paperMuted}>
        {label}
      </AppText>
      <AppText
        variant="caption"
        weight="700"
        style={{
          color: highlight ? ANIMATION_COLORS.success : ANIMATION_COLORS.textPrimary,
          flexShrink: 1,
          textAlign: 'right'
        }}
      >
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(26, 14, 10, 0.86)',
    justifyContent: 'center'
  },
  scrollWrap: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
    gap: 14
  },
  dispenserUnit: {
    width: '100%'
  },
  dispenserSlot: {
    alignItems: 'center',
    backgroundColor: ANIMATION_COLORS.brownDeep,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderWidth: 1,
    borderColor: ANIMATION_COLORS.gold,
    zIndex: 3
  },
  slotLine: {
    width: '86%',
    height: 4,
    borderRadius: 2,
    backgroundColor: '#120906',
    marginBottom: 4
  },
  dispenserLabel: {
    color: ANIMATION_COLORS.gold,
    letterSpacing: 1.1
  },
  paperChute: {
    overflow: 'hidden',
    paddingTop: 2,
    marginTop: -4
  },
  ticket: {
    backgroundColor: ANIMATION_COLORS.cream,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: ANIMATION_COLORS.paperBorder
  },
  topBand: {
    backgroundColor: ANIMATION_COLORS.brown,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  topCopy: { flex: 1, minWidth: 0 },
  checkBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: ANIMATION_COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center'
  },
  body: {
    padding: 18,
    alignItems: 'center',
    gap: 8
  },
  eyebrow: {
    color: ANIMATION_COLORS.textSecondary,
    letterSpacing: 1.1
  },
  paperText: {
    color: ANIMATION_COLORS.textPrimary
  },
  paperMuted: {
    color: ANIMATION_COLORS.textSecondary
  },
  tokenText: {
    color: ANIMATION_COLORS.brown,
    fontSize: 44,
    lineHeight: 50
  },
  metricsRow: {
    flexDirection: 'row',
    width: '100%',
    backgroundColor: ANIMATION_COLORS.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ANIMATION_COLORS.paperBorder,
    paddingVertical: 10,
    marginTop: 4
  },
  metric: { flex: 1, alignItems: 'center', gap: 2 },
  metricDivider: { width: 1, backgroundColor: ANIMATION_COLORS.paperBorder },
  cutLine: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '112%',
    marginVertical: 10
  },
  notchLeft: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(26, 14, 10, 0.86)'
  },
  notchRight: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(26, 14, 10, 0.86)'
  },
  dashedRule: {
    flex: 1,
    borderTopWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: ANIMATION_COLORS.gold
  },
  details: { width: '100%', gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  qrWrap: {
    marginTop: 10,
    padding: 10,
    backgroundColor: ANIMATION_COLORS.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ANIMATION_COLORS.paperBorder
  },
  actions: { gap: 8 },
  doneBtn: {
    alignSelf: 'center',
    paddingVertical: 10,
    paddingHorizontal: 22,
    minHeight: 44,
    justifyContent: 'center'
  }
});
