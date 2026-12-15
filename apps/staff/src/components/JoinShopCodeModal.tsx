import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatShopJoinCode,
  normalizeShopJoinCode,
  type RedeemShopJoinCodeResult
} from '@quickcut/shared';
import { AppText, Button, Card, Input, ModalSheet, useTheme } from '@quickcut/ui';
import { redeemStaffShopCode } from '../services/staffShopService';

function mapRedeemError(result: RedeemShopJoinCodeResult): string {
  switch (result.error) {
    case 'INVALID_CODE':
      return 'Code not valid or already used. Ask your owner for a new one.';
    case 'LOCKED':
      return 'Too many wrong tries. Try again in 15 minutes.';
    case 'IN_SERVICE':
      return 'Finish your current customer first.';
    case 'ALREADY_IN_SHOP':
      return 'You are already at that shop.';
    case 'SHOP_NOT_AVAILABLE':
      return 'This shop is not currently approved or available.';
    case 'UNAUTHENTICATED':
      return 'Your session expired. Please sign in again.';
    case 'NETWORK_ERROR':
      return 'Network error while verifying code. Check your connection and try again.';
    default:
      return result.message || 'Could not redeem shop code.';
  }
}

export interface JoinShopCodeFormProps {
  hasCurrentShop: boolean;
  currentShopName?: string | null;
  onSuccess: (result: RedeemShopJoinCodeResult) => Promise<void> | void;
  onCancel?: () => void;
  resetTrigger?: boolean;
}

export function JoinShopCodeForm({
  hasCurrentShop,
  currentShopName,
  onSuccess,
  onCancel,
  resetTrigger
}: JoinShopCodeFormProps) {
  const theme = useTheme();
  const [code, setCode] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setCode('');
    setErrorMsg(null);
    setConfirming(false);
    setSubmitting(false);
  }, [resetTrigger]);

  const normalized = normalizeShopJoinCode(code);
  const isComplete = normalized.length === 8;

  const handleCodeChange = (rawText: string) => {
    setCode(formatShopJoinCode(rawText));
    if (errorMsg) setErrorMsg(null);
    if (confirming) setConfirming(false);
  };

  const handlePrimaryPress = async () => {
    if (submitting) return;
    if (!normalized) {
      setErrorMsg('Please enter your joining code.');
      return;
    }
    if (!isComplete) {
      setErrorMsg('Invalid or expired joining code. Enter all 8 characters (XXXX-XXXX).');
      return;
    }

    if (hasCurrentShop && !confirming) {
      setConfirming(true);
      setErrorMsg(null);
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const result = await redeemStaffShopCode(normalized);
      if (!result.success) {
        setErrorMsg(mapRedeemError(result));
        setConfirming(false);
        return;
      }
      await onSuccess(result);
    } catch {
      setErrorMsg('Unexpected error while switching shops. Please try again.');
      setConfirming(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.formGap}>
      <Input
        label="8-Character Owner Code"
        placeholder="XXXX-XXXX"
        value={code}
        onChangeText={handleCodeChange}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        leftIcon="key-outline"
        returnKeyType="done"
        onSubmitEditing={handlePrimaryPress}
        editable={!submitting}
        selectTextOnFocus
        errorText={errorMsg ?? undefined}
      />

      {confirming && hasCurrentShop ? (
        <Card
          style={{
            backgroundColor: theme.colors.status.warning.bg,
            borderColor: theme.colors.status.warning.border
          }}
        >
          <View style={styles.confirmHeader}>
            <Ionicons name="warning-outline" size={18} color={theme.colors.status.warning.text} />
            <AppText variant="body" color="warning" weight="700">
              Confirm shop change
            </AppText>
          </View>
          <AppText variant="caption" color="warning" style={styles.confirmBody}>
            Switching shops removes you from {currentShopName || 'your current shop'} right away.
            Continue?
          </AppText>
        </Card>
      ) : null}

      <View style={styles.actionsRow}>
        {confirming ? (
          <Button
            label="Back"
            variant="outline"
            disabled={submitting}
            onPress={() => setConfirming(false)}
            style={styles.actionBtn}
          />
        ) : onCancel ? (
          <Button
            label="Cancel"
            variant="outline"
            disabled={submitting}
            onPress={onCancel}
            style={styles.actionBtn}
          />
        ) : null}

        <Button
          label={
            confirming ? 'Yes, Switch Shop' : hasCurrentShop ? 'Verify & Continue' : 'Join Shop'
          }
          variant="primary"
          loading={submitting}
          onPress={handlePrimaryPress}
          style={styles.actionBtn}
        />
      </View>
    </View>
  );
}

export interface JoinShopCodeModalProps {
  visible: boolean;
  hasCurrentShop: boolean;
  currentShopName?: string | null;
  onClose: () => void;
  onSuccess: (result: RedeemShopJoinCodeResult) => Promise<void> | void;
}

export function JoinShopCodeModal({
  visible,
  hasCurrentShop,
  currentShopName,
  onClose,
  onSuccess
}: JoinShopCodeModalProps) {
  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title={hasCurrentShop ? 'Change Shop With Code' : 'Enter Owner Shop Code'}
      subtitle={
        hasCurrentShop
          ? 'Enter the 8-character one-time code from your new shop owner.'
          : 'Enter the 8-character one-time code from your shop owner to join.'
      }
    >
      <JoinShopCodeForm
        hasCurrentShop={hasCurrentShop}
        currentShopName={currentShopName}
        onSuccess={onSuccess}
        onCancel={onClose}
        resetTrigger={visible}
      />
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  formGap: {
    gap: 12
  },
  confirmHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4
  },
  confirmBody: {
    lineHeight: 18
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10
  },
  actionBtn: {
    flex: 1
  }
});
