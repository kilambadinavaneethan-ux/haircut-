import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Modal, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, TrimlyLogo } from '@quickcut/ui';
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
 * Signature Trimly Brand Animation (1,200–1,800 ms):
 * Moves the EXACT original golden Trimly T-scissors logo along the dotted cut line,
 * separates the lower ticket stub so it gently falls away, reveals golden checkmark
 * + sparkles, and celebrates with "Looking sharp!".
 *
 * Strictly triggered ONLY on backend-confirmed `completed` status (never cancelled/no_show).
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
  const scissorX = useRef(new Animated.Value(animationsActive ? -130 : 120)).current;
  const scissorOpacity = useRef(new Animated.Value(animationsActive ? 1 : 0)).current;
  const stubDropY = useRef(new Animated.Value(animationsActive ? 0 : 72)).current;
  const stubRotate = useRef(new Animated.Value(animationsActive ? 0 : 1)).current;
  const stubOpacity = useRef(new Animated.Value(animationsActive ? 1 : 0.25)).current;
  const badgeScale = useRef(new Animated.Value(animationsActive ? 0.5 : 1)).current;
  const badgeOpacity = useRef(new Animated.Value(animationsActive ? 0 : 1)).current;

  useEffect(() => {
    if (!visible || !payload) return;
    if (!animationsActive) {
      scissorX.setValue(120);
      scissorOpacity.setValue(0);
      stubDropY.setValue(54);
      stubRotate.setValue(1);
      stubOpacity.setValue(0.35);
      badgeScale.setValue(1);
      badgeOpacity.setValue(1);
      return;
    }

    scissorX.setValue(-130);
    scissorOpacity.setValue(1);
    stubDropY.setValue(0);
    stubRotate.setValue(0);
    stubOpacity.setValue(1);
    badgeScale.setValue(0.5);
    badgeOpacity.setValue(0);

    Animated.sequence([
      Animated.timing(scissorX, {
        toValue: 135,
        duration: Math.round(ANIMATION_DURATIONS.scissorCutMs * 0.52),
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
          toValue: 68,
          duration: 460,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true
        }),
        Animated.timing(stubRotate, {
          toValue: 1,
          duration: 460,
          useNativeDriver: true
        }),
        Animated.timing(stubOpacity, {
          toValue: 0.22,
          duration: 460,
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
    ]).start(() => {
      triggerTrimlyHaptic('success', hapticsEnabled);
    });
  }, [
    animationsActive,
    badgeOpacity,
    badgeScale,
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
    outputRange: ['0deg', '7deg']
  });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDone}>
      <View style={styles.backdrop}>
        <View style={styles.stage}>
          {/* Upper ticket section */}
          <View style={styles.upperTicket}>
            <View style={styles.topRow}>
              <TrimlyLogo variant="transparent" size={28} accessibilityLabel="Trimly" />
              <View style={{ flex: 1 }}>
                <AppText variant="subheading" weight="800" style={{ color: ANIMATION_COLORS.white }} numberOfLines={1}>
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
                <GoldenParticles active={sparklesActive} count={10} spread={54} duration={750} />
              </Animated.View>
              <AppText variant="heading" weight="800" style={{ color: ANIMATION_COLORS.brown }}>
                Looking sharp!
              </AppText>
              <AppText variant="caption" color="secondary" align="center">
                Your service is complete. Thank you for choosing Trimly.
              </AppText>
            </View>
          </View>

          {/* Horizontal dotted cutting line + sliding ORIGINAL golden Trimly scissors logo */}
          <View style={styles.cutTrack}>
            <View style={styles.dashedLine} />
            <Animated.View
              style={[
                styles.movingScissors,
                { opacity: scissorOpacity, transform: [{ translateX: scissorX }] }
              ]}
            >
              <View style={styles.logoHalo}>
                <TrimlyLogo variant="transparent" size={34} accessibilityLabel="Trimly Scissors" />
              </View>
            </Animated.View>
          </View>

          {/* Lower stub section that separates and gently falls away */}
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
            <AppText variant="micro" color="secondary">
              Ticket stub detached
            </AppText>
          </Animated.View>

          <View style={styles.actions}>
            <Button label="Rate Your Experience" variant="primary" fullWidth onPress={onRateExperience} />
            <Button label="View Receipt" variant="outline" fullWidth onPress={onViewReceipt} />
            <TouchableOpacity onPress={onDone} style={styles.doneBtn}>
              <AppText variant="caption" weight="700" style={{ color: ANIMATION_COLORS.gold }}>
                Done
              </AppText>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(26, 14, 10, 0.86)',
    justifyContent: 'center',
    padding: 20
  },
  stage: { gap: 10 },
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
    height: 26,
    justifyContent: 'center',
    alignItems: 'center',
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
  actions: { marginTop: 18, gap: 8 },
  doneBtn: { alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 20 }
});
