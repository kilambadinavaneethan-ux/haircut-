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
import { TrimlyLogo } from '../Brand';
import {
  ANIMATION_COLORS,
  ANIMATION_DURATIONS,
  ANIMATION_SPRINGS,
  triggerTrimlyHaptic
} from './animationConfig';
import { GoldenParticles } from './GoldenParticles';

export interface ScissorCutAnimationPayload {
  eventId: string;
  salonName: string;
  queueNumber: number;
  servicesLabel?: string;
}

export interface ScissorCutAnimationProps {
  visible: boolean;
  payload: ScissorCutAnimationPayload | null;
  animationsActive: boolean;
  sparklesActive: boolean;
  hapticsEnabled: boolean;
  onRateExperience: () => void;
  onViewReceipt: () => void;
  onDone: () => void;
}

/**
 * Signature Trimmly Brand Animation (1,200–1,800 ms):
 * - Measures the dashed track width via `onLayout` and bounds the EXACT original
 *   golden Trimmly T-scissors logo travel cleanly inside the line.
 * - Reserves a dedicated landing lane for the detached lower stub so it never
 *   collides with the "Rate Your Experience" button.
 * - Synchronizes check reveal + golden particle burst strictly AFTER the cut completes.
 * - Explicit dark espresso text on cream paper for dark-theme readability.
 */
export function ScissorCutAnimation({
  visible,
  payload,
  animationsActive,
  sparklesActive,
  hapticsEnabled,
  onRateExperience,
  onViewReceipt,
  onDone
}: ScissorCutAnimationProps) {
  const [trackWidth, setTrackWidth] = useState(260);
  const [burstActive, setBurstActive] = useState(false);

  const halfTravel = Math.max(60, Math.floor((trackWidth - 48) / 2));

  const scissorX = useRef(new Animated.Value(animationsActive ? -halfTravel : halfTravel)).current;
  const scissorOpacity = useRef(new Animated.Value(animationsActive ? 1 : 0)).current;
  const stubDropY = useRef(new Animated.Value(animationsActive ? 0 : 28)).current;
  const stubRotate = useRef(new Animated.Value(animationsActive ? 0 : 1)).current;
  const stubOpacity = useRef(new Animated.Value(animationsActive ? 1 : 0.35)).current;
  const badgeScale = useRef(new Animated.Value(animationsActive ? 0.5 : 1)).current;
  const badgeOpacity = useRef(new Animated.Value(animationsActive ? 0 : 1)).current;

  useEffect(() => {
    if (!visible || !payload) {
      setBurstActive(false);
      return;
    }

    let cancelled = false;
    setBurstActive(false);

    if (!animationsActive) {
      scissorX.setValue(halfTravel);
      scissorOpacity.setValue(0);
      stubDropY.setValue(24);
      stubRotate.setValue(1);
      stubOpacity.setValue(0.45);
      badgeScale.setValue(1);
      badgeOpacity.setValue(1);
      return;
    }

    scissorX.setValue(-halfTravel);
    scissorOpacity.setValue(1);
    stubDropY.setValue(0);
    stubRotate.setValue(0);
    stubOpacity.setValue(1);
    badgeScale.setValue(0.5);
    badgeOpacity.setValue(0);

    const cutDur = Math.round(ANIMATION_DURATIONS.scissorCutMs * 0.52);
    const burstTimer = setTimeout(() => {
      if (!cancelled) setBurstActive(true);
    }, cutDur);

    const seq = Animated.sequence([
      Animated.timing(scissorX, {
        toValue: halfTravel,
        duration: cutDur,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true
      }),
      Animated.parallel([
        Animated.timing(scissorOpacity, {
          toValue: 0,
          duration: 180,
          useNativeDriver: true
        }),
        Animated.timing(stubDropY, {
          toValue: 26,
          duration: 440,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true
        }),
        Animated.timing(stubRotate, {
          toValue: 1,
          duration: 440,
          useNativeDriver: true
        }),
        Animated.timing(stubOpacity, {
          toValue: 0.42,
          duration: 440,
          useNativeDriver: true
        }),
        Animated.spring(badgeScale, {
          toValue: 1,
          ...ANIMATION_SPRINGS.pop
        }),
        Animated.timing(badgeOpacity, {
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
    badgeOpacity,
    badgeScale,
    halfTravel,
    hapticsEnabled,
    payload,
    scissorOpacity,
    scissorX,
    stubDropY,
    stubOpacity,
    stubRotate,
    visible
  ]);

  if (!visible || !payload) return null;

  const rotateDeg = stubRotate.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '4.5deg']
  });

  return (
    <Modal
      visible={visible}
      transparent
      animationType={animationsActive ? 'fade' : 'none'}
      onRequestClose={onDone}
    >
      <View style={styles.backdrop}>
        <ScrollView contentContainerStyle={styles.scrollWrap} showsVerticalScrollIndicator={false}>
          <View style={styles.upperTicket}>
            <View style={styles.topRow}>
              <TrimlyLogo variant="transparent" size={28} accessibilityLabel="Trimmly" />
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText
                  variant="subheading"
                  weight="800"
                  style={{ color: ANIMATION_COLORS.white }}
                  numberOfLines={2}
                >
                  {payload.salonName}
                </AppText>
                <AppText variant="micro" style={{ color: ANIMATION_COLORS.gold }}>
                  Token #{payload.queueNumber} Completed
                </AppText>
              </View>
            </View>

            <View style={styles.revealArea}>
              <Animated.View
                style={[
                  styles.checkCircle,
                  { opacity: badgeOpacity, transform: [{ scale: badgeScale }] }
                ]}
              >
                <Ionicons name="checkmark" size={28} color={ANIMATION_COLORS.brown} />
                <GoldenParticles
                  active={sparklesActive && burstActive}
                  count={10}
                  spread={54}
                  duration={680}
                />
              </Animated.View>
              <AppText
                variant="heading"
                weight="800"
                style={{ color: ANIMATION_COLORS.brown }}
                align="center"
              >
                Looking sharp!
              </AppText>
              <AppText variant="caption" style={styles.paperMuted} align="center">
                Your service is complete. Thank you for choosing Trimmly.
              </AppText>
            </View>
          </View>

          {/* Measured horizontal dotted cutting line + bounded original golden Trimmly scissors logo */}
          <View
            style={styles.cutTrack}
            onLayout={e => {
              const w = e.nativeEvent.layout.width;
              if (w > 80) setTrackWidth(w);
            }}
          >
            <View style={styles.dashedLine} />
            <Animated.View
              style={[
                styles.movingScissors,
                { opacity: scissorOpacity, transform: [{ translateX: scissorX }] }
              ]}
            >
              <View style={styles.logoHalo}>
                <TrimlyLogo variant="transparent" size={32} accessibilityLabel="Trimmly Scissors" />
              </View>
            </Animated.View>
          </View>

          {/* Dedicated landing lane so the detached stub NEVER overlaps action buttons */}
          <View style={styles.stubLane}>
            <Animated.View
              style={[
                styles.lowerStub,
                {
                  opacity: stubOpacity,
                  transform: [{ translateY: stubDropY }, { rotate: rotateDeg }]
                }
              ]}
            >
              <AppText variant="caption" weight="700" style={{ color: ANIMATION_COLORS.brown }}>
                #{payload.queueNumber} · {payload.servicesLabel || 'Service Complete'}
              </AppText>
              <AppText variant="micro" style={styles.paperMuted}>
                Ticket stub detached
              </AppText>
            </Animated.View>
          </View>

          <View style={styles.actions}>
            <Button
              label="Rate Your Experience"
              variant="primary"
              fullWidth
              onPress={onRateExperience}
            />
            <Button label="View Receipt" variant="outline" fullWidth onPress={onViewReceipt} />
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
    gap: 8
  },
  upperTicket: {
    backgroundColor: ANIMATION_COLORS.cream,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: ANIMATION_COLORS.paperBorder
  },
  topRow: {
    backgroundColor: ANIMATION_COLORS.brown,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  revealArea: {
    padding: 22,
    alignItems: 'center',
    gap: 8
  },
  paperMuted: {
    color: ANIMATION_COLORS.textSecondary
  },
  checkCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: ANIMATION_COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4
  },
  cutTrack: {
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    zIndex: 5
  },
  dashedLine: {
    width: '100%',
    borderTopWidth: 2,
    borderStyle: 'dashed',
    borderColor: ANIMATION_COLORS.gold
  },
  movingScissors: {
    position: 'absolute'
  },
  logoHalo: {
    backgroundColor: ANIMATION_COLORS.brownDeep,
    borderRadius: 22,
    padding: 4,
    borderWidth: 1,
    borderColor: ANIMATION_COLORS.gold
  },
  stubLane: {
    minHeight: 106,
    justifyContent: 'flex-start',
    paddingBottom: 12
  },
  lowerStub: {
    backgroundColor: ANIMATION_COLORS.cream,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
    borderWidth: 1,
    borderColor: ANIMATION_COLORS.paperBorder,
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: 'center',
    gap: 2
  },
  actions: { marginTop: 8, gap: 8 },
  doneBtn: {
    alignSelf: 'center',
    paddingVertical: 10,
    paddingHorizontal: 22,
    minHeight: 44,
    justifyContent: 'center'
  }
});
