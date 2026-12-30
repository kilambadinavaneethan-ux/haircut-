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
import { formatCurrencyINR } from '@quickcut/shared';
import { AppText, Button } from '@quickcut/ui';
import { TrimlyLogo } from '../Brand';
import {
  ANIMATION_COLORS,
  ANIMATION_DURATIONS,
  ANIMATION_LIMITS,
  triggerTrimlyHaptic
} from './animationConfig';
import { GoldenParticles } from './GoldenParticles';

export type WalletCoinEventKind = 'recharge' | 'reward' | 'referral' | 'feedback' | 'refund';

export interface WalletCoinAnimationPayload {
  eventId: string;
  kind: WalletCoinEventKind;
  previousBalancePaise: number;
  addedPaise: number;
  newBalancePaise: number;
  componentLabel?: 'Trimmly Cash' | 'Promotional Credits';
}

export interface WalletCoinAnimationProps {
  visible: boolean;
  payload: WalletCoinAnimationPayload | null;
  animationsActive: boolean;
  sparklesActive: boolean;
  hapticsEnabled: boolean;
  onDone: () => void;
}

const COIN_OFFSETS = [-36, -12, 14, 38, -22, 24].slice(0, ANIMATION_LIMITS.maxCoins);

/**
 * Golden Coin Wallet drop animation (1,000–1,500 ms).
 * - Initializes displayed balance immediately from the payload (zero ₹0.00 first-paint flash!).
 * - Dark-theme safe explicit colors on cream paper.
 * - Scrollable on short/320dp screens and wraps safely at 200% font scale.
 * - Stops timers, animations, and delayed haptics on unmount/interruption.
 */
export function WalletCoinAnimation({
  visible,
  payload,
  animationsActive,
  sparklesActive,
  hapticsEnabled,
  onDone
}: WalletCoinAnimationProps) {
  const flapLift = useRef(new Animated.Value(animationsActive ? 0 : 0)).current;
  const glowOpacity = useRef(new Animated.Value(animationsActive ? 0 : 1)).current;
  const coinDrops = useRef(COIN_OFFSETS.map(() => new Animated.Value(0))).current;
  const [burstActive, setBurstActive] = useState(false);

  const initialBal = payload
    ? animationsActive
      ? payload.previousBalancePaise
      : payload.newBalancePaise
    : 0;
  const [displayState, setDisplayState] = useState<{ eventId: string | null; value: number }>({
    eventId: payload?.eventId ?? null,
    value: initialBal
  });

  // Derive first-paint value directly so reduced-motion mounts NEVER flash ₹0.00
  const displayedBalance =
    payload && displayState.eventId === payload.eventId ? displayState.value : initialBal;

  useEffect(() => {
    if (!visible || !payload) {
      setBurstActive(false);
      return;
    }

    let cancelled = false;
    setBurstActive(false);

    if (!animationsActive) {
      setDisplayState({ eventId: payload.eventId, value: payload.newBalancePaise });
      flapLift.setValue(0);
      glowOpacity.setValue(1);
      coinDrops.forEach(c => c.setValue(1));
      return;
    }

    setDisplayState({ eventId: payload.eventId, value: payload.previousBalancePaise });
    flapLift.setValue(0);
    glowOpacity.setValue(0);
    coinDrops.forEach(c => c.setValue(0));

    const steps = 14;
    const intervalMs = Math.round(ANIMATION_DURATIONS.walletCoinMs / steps);
    let step = 0;
    const timer = setInterval(() => {
      if (cancelled) return;
      step++;
      const frac = Math.min(1, step / steps);
      setDisplayState({
        eventId: payload.eventId,
        value: Math.round(
          payload.previousBalancePaise +
            (payload.newBalancePaise - payload.previousBalancePaise) * frac
        )
      });
      if (step >= steps) clearInterval(timer);
    }, intervalMs);

    const burstTimer = setTimeout(() => {
      if (!cancelled) setBurstActive(true);
    }, 360);

    const seq = Animated.sequence([
      Animated.timing(flapLift, {
        toValue: 1,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true
      }),
      Animated.stagger(
        70,
        coinDrops.map(val =>
          Animated.timing(val, {
            toValue: 1,
            duration: 420,
            easing: Easing.bounce,
            useNativeDriver: true
          })
        )
      ),
      Animated.parallel([
        Animated.timing(flapLift, {
          toValue: 0,
          duration: 220,
          useNativeDriver: true
        }),
        Animated.timing(glowOpacity, {
          toValue: 1,
          duration: 260,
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
      clearInterval(timer);
      clearTimeout(burstTimer);
      seq.stop();
    };
  }, [animationsActive, coinDrops, flapLift, glowOpacity, hapticsEnabled, payload, visible]);

  if (!visible || !payload) return null;

  const isRecharge = payload.kind === 'recharge';
  const title = isRecharge
    ? 'Recharge successful!'
    : payload.kind === 'refund'
      ? 'Refund credited!'
      : 'Reward received!';
  const subtitle = isRecharge
    ? 'Your wallet balance has been updated.'
    : `${formatCurrencyINR(payload.addedPaise)} has been added to your wallet.`;

  const flapTranslateY = flapLift.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -14]
  });
  const flapOpacity = flapLift.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0.55]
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
          <View style={styles.card}>
            <View style={styles.walletStage}>
              <GoldenParticles
                active={sparklesActive && burstActive}
                count={8}
                spread={66}
                duration={720}
              />
              {COIN_OFFSETS.map((offsetX, i) => {
                const ty = coinDrops[i].interpolate({
                  inputRange: [0, 1],
                  outputRange: [-78, 28]
                });
                const opacity = coinDrops[i].interpolate({
                  inputRange: [0, 0.1, 0.88, 1],
                  outputRange: [0, 1, 1, 0]
                });
                return (
                  <Animated.View
                    key={i}
                    style={[
                      styles.coin,
                      {
                        opacity,
                        transform: [{ translateX: offsetX }, { translateY: ty }]
                      }
                    ]}
                  >
                    <TrimlyLogo variant="transparent" size={16} accessibilityLabel="Coin" />
                  </Animated.View>
                );
              })}

              <View style={styles.walletBody}>
                <Animated.View
                  style={[
                    styles.walletFlap,
                    { opacity: flapOpacity, transform: [{ translateY: flapTranslateY }] }
                  ]}
                />
                <TrimlyLogo variant="transparent" size={32} accessibilityLabel="Trimmly Wallet" />
                <AppText variant="micro" weight="800" style={{ color: ANIMATION_COLORS.gold }}>
                  {payload.componentLabel || (isRecharge ? 'TRIMMLY CASH' : 'PROMO CREDITS')}
                </AppText>
              </View>
            </View>

            <AppText
              variant="heading"
              weight="800"
              style={{ color: ANIMATION_COLORS.brown }}
              align="center"
            >
              {title}
            </AppText>
            <AppText variant="caption" style={styles.paperMuted} align="center">
              {subtitle}
            </AppText>

            <Animated.View
              style={[
                styles.balanceBox,
                {
                  borderColor: glowOpacity.interpolate({
                    inputRange: [0, 1],
                    outputRange: [ANIMATION_COLORS.paperBorder, ANIMATION_COLORS.gold]
                  })
                }
              ]}
            >
              <View style={styles.balRow}>
                <AppText variant="caption" style={styles.paperMuted}>
                  Previous balance
                </AppText>
                <AppText variant="caption" weight="700" style={styles.paperText}>
                  {formatCurrencyINR(payload.previousBalancePaise, 2)}
                </AppText>
              </View>
              <View style={styles.balRow}>
                <AppText variant="caption" style={styles.paperMuted}>
                  Added
                </AppText>
                <AppText variant="caption" weight="800" style={{ color: ANIMATION_COLORS.success }}>
                  +{formatCurrencyINR(payload.addedPaise, 2)}
                </AppText>
              </View>
              <View style={[styles.balRow, styles.balTotal]}>
                <AppText variant="body" weight="800" style={styles.paperText}>
                  New balance
                </AppText>
                <AppText variant="heading" weight="800" style={{ color: ANIMATION_COLORS.brown }}>
                  {formatCurrencyINR(displayedBalance, 2)}
                </AppText>
              </View>
            </Animated.View>

            <Button label="Done" variant="primary" fullWidth onPress={onDone} />
            <TouchableOpacity onPress={onDone} style={styles.skipBtn} accessibilityRole="button">
              <AppText variant="micro" style={styles.paperMuted}>
                Skip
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
    padding: 20
  },
  card: {
    backgroundColor: ANIMATION_COLORS.cream,
    borderRadius: 24,
    padding: 22,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: ANIMATION_COLORS.gold
  },
  walletStage: {
    width: '100%',
    height: 150,
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginBottom: 4
  },
  coin: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: ANIMATION_COLORS.brownDeep,
    borderWidth: 2,
    borderColor: ANIMATION_COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
    top: 32,
    zIndex: 2
  },
  walletBody: {
    width: 176,
    height: 92,
    borderRadius: 18,
    backgroundColor: ANIMATION_COLORS.brown,
    borderWidth: 2,
    borderColor: ANIMATION_COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    zIndex: 3,
    overflow: 'hidden'
  },
  walletFlap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 22,
    backgroundColor: ANIMATION_COLORS.brownDeep,
    borderBottomWidth: 1,
    borderBottomColor: ANIMATION_COLORS.gold
  },
  balanceBox: {
    width: '100%',
    backgroundColor: ANIMATION_COLORS.white,
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 12,
    gap: 6,
    marginVertical: 4
  },
  balRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8
  },
  balTotal: {
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: ANIMATION_COLORS.paperBorder
  },
  paperText: {
    color: ANIMATION_COLORS.textPrimary
  },
  paperMuted: {
    color: ANIMATION_COLORS.textSecondary
  },
  skipBtn: { paddingVertical: 8, paddingHorizontal: 16, minHeight: 40, justifyContent: 'center' }
});
