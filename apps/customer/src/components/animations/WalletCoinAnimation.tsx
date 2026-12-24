import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, StyleSheet, TouchableOpacity, View } from 'react-native';
import { formatCurrencyINR } from '@quickcut/shared';
import { AppText, Button, TrimlyLogo } from '@quickcut/ui';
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
  componentLabel?: 'Trimly Cash' | 'Promotional Credits';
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
 * Presentation-only: uses actual server-confirmed wallet ledger values,
 * never mutates balances or credits money client-side.
 */
export function WalletCoinAnimation({
  visible,
  payload,
  animationsActive,
  sparklesActive,
  hapticsEnabled,
  onDone
}: WalletCoinAnimationProps) {
  const flapAngle = useRef(new Animated.Value(animationsActive ? 0 : 1)).current;
  const glowOpacity = useRef(new Animated.Value(animationsActive ? 0 : 0.7)).current;
  const coinDrops = useRef(COIN_OFFSETS.map(() => new Animated.Value(0))).current;
  const [displayBalance, setDisplayBalance] = useState(0);

  useEffect(() => {
    if (!visible || !payload) return;

    setDisplayBalance(animationsActive ? payload.previousBalancePaise : payload.newBalancePaise);

    if (!animationsActive) {
      flapAngle.setValue(0);
      glowOpacity.setValue(0.6);
      coinDrops.forEach(c => c.setValue(1));
      return;
    }

    flapAngle.setValue(0);
    glowOpacity.setValue(0);
    coinDrops.forEach(c => c.setValue(0));

    // Smooth numeric balance counter driven strictly between server-confirmed values
    const steps = 14;
    const intervalMs = Math.round(ANIMATION_DURATIONS.walletCoinMs / steps);
    let step = 0;
    const timer = setInterval(() => {
      step++;
      const frac = Math.min(1, step / steps);
      setDisplayBalance(
        Math.round(payload.previousBalancePaise + (payload.newBalancePaise - payload.previousBalancePaise) * frac)
      );
      if (step >= steps) clearInterval(timer);
    }, intervalMs);

    Animated.sequence([
      Animated.timing(flapAngle, {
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
        Animated.timing(flapAngle, {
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
    ]).start(() => {
      triggerTrimlyHaptic('success', hapticsEnabled);
    });

    return () => clearInterval(timer);
  }, [animationsActive, coinDrops, flapAngle, glowOpacity, hapticsEnabled, payload, visible]);

  if (!visible || !payload) return null;

  const isRecharge = payload.kind === 'recharge';
  const title = isRecharge ? 'Recharge successful!' : payload.kind === 'refund' ? 'Refund credited!' : 'Reward received!';
  const subtitle = isRecharge
    ? 'Your wallet balance has been updated.'
    : `${formatCurrencyINR(payload.addedPaise)} has been added to your wallet.`;

  const flapScaleY = flapAngle.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0.35]
  });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDone}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          {/* Animated coins dropping into chocolate-brown wallet */}
          <View style={styles.walletStage}>
            <GoldenParticles active={sparklesActive} count={8} spread={66} duration={780} />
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
                  <TrimlyLogo variant="transparent" size={14} accessibilityLabel="Coin" />
                </Animated.View>
              );
            })}

            <Animated.View style={[styles.walletBody, { borderColor: ANIMATION_COLORS.gold }]}>
              <Animated.View style={[styles.walletFlap, { transform: [{ scaleY: flapScaleY }] }]} />
              <TrimlyLogo variant="transparent" size={32} accessibilityLabel="Trimly Wallet" />
              <AppText variant="micro" weight="800" style={{ color: ANIMATION_COLORS.gold }}>
                {payload.componentLabel || (isRecharge ? 'TRIMLY CASH' : 'PROMO CREDITS')}
              </AppText>
            </Animated.View>
          </View>

          <AppText variant="heading" weight="800" style={{ color: ANIMATION_COLORS.brown }}>
            {title}
          </AppText>
          <AppText variant="caption" color="secondary" align="center">
            {subtitle}
          </AppText>

          <Animated.View style={[styles.balanceBox, { borderColor: glowOpacity.interpolate({ inputRange: [0, 1], outputRange: [ANIMATION_COLORS.paperBorder, ANIMATION_COLORS.gold] }) }]}>
            <View style={styles.balRow}>
              <AppText variant="caption" color="secondary">Previous balance</AppText>
              <AppText variant="caption" weight="700">{formatCurrencyINR(payload.previousBalancePaise, 2)}</AppText>
            </View>
            <View style={styles.balRow}>
              <AppText variant="caption" color="secondary">Added</AppText>
              <AppText variant="caption" weight="800" style={{ color: ANIMATION_COLORS.success }}>
                +{formatCurrencyINR(payload.addedPaise, 2)}
              </AppText>
            </View>
            <View style={[styles.balRow, styles.balTotal]}>
              <AppText variant="body" weight="800">New balance</AppText>
              <AppText variant="heading" weight="800" style={{ color: ANIMATION_COLORS.brown }}>
                {formatCurrencyINR(displayBalance, 2)}
              </AppText>
            </View>
          </Animated.View>

          <Button label="Done" variant="primary" fullWidth onPress={onDone} />
          <TouchableOpacity onPress={onDone} style={styles.skipBtn}>
            <AppText variant="micro" color="secondary">Skip</AppText>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(26, 14, 10, 0.84)',
    justifyContent: 'center',
    padding: 22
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
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: ANIMATION_COLORS.gold,
    borderWidth: 2,
    borderColor: ANIMATION_COLORS.brown,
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
  balRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  balTotal: {
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: ANIMATION_COLORS.paperBorder
  },
  skipBtn: { paddingVertical: 4 }
});
