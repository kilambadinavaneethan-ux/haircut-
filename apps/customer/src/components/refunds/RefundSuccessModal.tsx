import React, { useEffect, useRef } from 'react';
import { Animated, Platform, StyleSheet, Vibration, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatCompactRupees } from '@quickcut/shared';
import { AppText, Button, ModalSheet, ParticleFeedback, useTheme } from '@quickcut/ui';
import { TrimlyLogo } from '../Brand';

export interface RefundSuccessModalProps {
  visible: boolean;
  /** MUST only be shown after confirmed backend refund completion. */
  backendConfirmed: boolean;
  refundAmountPaise: number;
  previousBalancePaise: number;
  newBalancePaise: number;
  destinationLabel?: string;
  onViewWallet: () => void;
  onBookAgain: () => void;
  onClose: () => void;
}

/**
 * Displays golden coin/sparkle celebration, green checkmark, and updated wallet balance
 * strictly AFTER backend refund confirmation.
 */
export function RefundSuccessModal({
  visible,
  backendConfirmed,
  refundAmountPaise,
  previousBalancePaise,
  newBalancePaise,
  destinationLabel = 'Trimmly Wallet',
  onViewWallet,
  onBookAgain,
  onClose
}: RefundSuccessModalProps) {
  const theme = useTheme();
  const checkScale = useRef(new Animated.Value(0.6)).current;
  const burstKeyRef = useRef(0);

  const shouldShow = visible && backendConfirmed;

  useEffect(() => {
    if (!shouldShow) return;
    burstKeyRef.current += 1;
    checkScale.setValue(0.6);
    Animated.spring(checkScale, {
      toValue: 1,
      speed: 22,
      bounciness: 6,
      useNativeDriver: true
    }).start();

    if (Platform.OS !== 'web') {
      try {
        Vibration.vibrate(14);
      } catch {
        // Ignore unsupported vibration hardware
      }
    }
  }, [shouldShow, checkScale]);

  if (!shouldShow) return null;

  return (
    <ModalSheet visible={shouldShow} onClose={onClose} title="Refund Successful!" snapPoint="40%">
      <View style={styles.body}>
        <View style={styles.heroStage}>
          <ParticleFeedback triggerKey={burstKeyRef.current} enabled />
          <Animated.View
            style={[
              styles.checkCircle,
              {
                backgroundColor: theme.colors.status.success.bg,
                borderColor: theme.colors.status.success.solid,
                transform: [{ scale: checkScale }]
              }
            ]}
          >
            <Ionicons name="checkmark" size={30} color={theme.colors.status.success.solid} />
          </Animated.View>
          <TrimlyLogo variant="transparent" size={26} />
        </View>

        <AppText variant="body" weight="800" align="center" color="primary">
          {formatCompactRupees(refundAmountPaise)} credited to your {destinationLabel}.
        </AppText>

        <View
          style={[
            styles.balanceBox,
            { backgroundColor: theme.colors.surfaceMuted, borderColor: theme.colors.border }
          ]}
        >
          <View style={styles.row}>
            <AppText variant="caption" color="secondary">
              Previous balance
            </AppText>
            <AppText variant="caption" weight="700">
              {formatCompactRupees(previousBalancePaise)}
            </AppText>
          </View>
          <View style={styles.row}>
            <AppText variant="body" weight="800">
              New balance
            </AppText>
            <AppText variant="body" weight="800" color="success">
              {formatCompactRupees(newBalancePaise)}
            </AppText>
          </View>
        </View>

        <View style={styles.actions}>
          <Button
            label="View Wallet"
            variant="primary"
            onPress={onViewWallet}
            style={{ flex: 1 }}
          />
          <Button label="Book Again" variant="outline" onPress={onBookAgain} style={{ flex: 1 }} />
        </View>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: 14,
    paddingBottom: 8
  },
  heroStage: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6
  },
  checkCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  balanceBox: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 6
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  actions: {
    flexDirection: 'row',
    gap: 10
  }
});
