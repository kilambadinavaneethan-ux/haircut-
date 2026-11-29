import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  formatShopJoinCode,
  normalizeShopJoinCode,
  redeemShopJoinCode,
  type RedeemShopJoinCodeResult
} from '@quickcut/shared';
import { staffTheme } from '../theme';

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

/**
 * Reusable XXXX-XXXX owner shop-code form shared between the inline
 * unassigned "Join your shop" screen and the Profile switch-shop modal.
 */
export function JoinShopCodeForm({
  hasCurrentShop,
  currentShopName,
  onSuccess,
  onCancel,
  resetTrigger
}: JoinShopCodeFormProps) {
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
    if (!isComplete || submitting) {
      setErrorMsg('Enter the full 8-character owner code (XXXX-XXXX).');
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
      const result = await redeemShopJoinCode(normalized);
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
    <View>
      <Text style={styles.inputLabel}>8-CHARACTER OWNER CODE</Text>
      <TextInput
        style={[styles.codeInput, errorMsg ? styles.codeInputError : null]}
        value={code}
        onChangeText={handleCodeChange}
        placeholder="XXXX-XXXX"
        placeholderTextColor={staffTheme.textMuted}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        keyboardType="default"
        returnKeyType="done"
        onSubmitEditing={handlePrimaryPress}
        editable={!submitting}
        selectTextOnFocus
      />

      {errorMsg ? (
        <View style={styles.errorBox}>
          <Ionicons
            name="alert-circle-outline"
            size={16}
            color={staffTheme.danger}
          />
          <Text style={styles.errorText}>{errorMsg}</Text>
        </View>
      ) : null}

      {confirming && hasCurrentShop ? (
        <View style={styles.confirmBox}>
          <View style={styles.confirmHeader}>
            <Ionicons
              name="warning-outline"
              size={18}
              color={staffTheme.warning}
            />
            <Text style={styles.confirmTitle}>Confirm shop change</Text>
          </View>
          <Text style={styles.confirmBody}>
            Switching shops removes you from{' '}
            {currentShopName || 'your current shop'} right away. Continue?
          </Text>
        </View>
      ) : null}

      <View style={styles.actionsRow}>
        {confirming ? (
          <TouchableOpacity
            style={styles.cancelBtn}
            onPress={() => setConfirming(false)}
            disabled={submitting}
            activeOpacity={0.8}
          >
            <Text style={styles.cancelBtnText}>Back</Text>
          </TouchableOpacity>
        ) : onCancel ? (
          <TouchableOpacity
            style={styles.cancelBtn}
            onPress={onCancel}
            disabled={submitting}
            activeOpacity={0.8}
          >
            <Text style={styles.cancelBtnText}>Cancel</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          style={[
            styles.submitBtn,
            (!isComplete || submitting) && styles.submitBtnDisabled
          ]}
          onPress={handlePrimaryPress}
          disabled={!isComplete || submitting}
          activeOpacity={0.85}
        >
          {submitting ? (
            <ActivityIndicator size="small" color={staffTheme.accentText} />
          ) : (
            <Text style={styles.submitBtnText}>
              {confirming
                ? 'Yes, Switch Shop'
                : hasCurrentShop
                ? 'Verify & Continue'
                : 'Join Shop'}
            </Text>
          )}
        </TouchableOpacity>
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
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <View style={styles.headerIcon}>
              <Ionicons
                name="key-outline"
                size={20}
                color={staffTheme.accent}
              />
            </View>
            <View style={styles.headerTextWrap}>
              <Text style={styles.title}>
                {hasCurrentShop
                  ? 'Change Shop With Code'
                  : 'Enter Owner Shop Code'}
              </Text>
              <Text style={styles.subtitle}>
                {hasCurrentShop
                  ? 'Enter the 8-character one-time code from your new shop owner.'
                  : 'Enter the 8-character one-time code from your shop owner to join.'}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              accessibilityLabel="Close modal"
            >
              <Ionicons
                name="close"
                size={20}
                color={staffTheme.textSecondary}
              />
            </TouchableOpacity>
          </View>

          <JoinShopCodeForm
            hasCurrentShop={hasCurrentShop}
            currentShopName={currentShopName}
            onSuccess={onSuccess}
            onCancel={onClose}
            resetTrigger={visible}
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: staffTheme.surface,
    borderRadius: staffTheme.radii.xl,
    borderWidth: 1,
    borderColor: staffTheme.borderStrong,
    padding: 20
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 18
  },
  headerIcon: {
    width: 40,
    height: 40,
    borderRadius: staffTheme.radii.md,
    backgroundColor: staffTheme.accentSoft,
    borderWidth: 1,
    borderColor: staffTheme.accentBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  headerTextWrap: {
    flex: 1
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: staffTheme.textPrimary
  },
  subtitle: {
    fontSize: 12,
    color: staffTheme.textSecondary,
    marginTop: 4,
    lineHeight: 17
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: staffTheme.radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: staffTheme.surface2
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: staffTheme.textMuted,
    letterSpacing: 0.7,
    marginBottom: 8
  },
  codeInput: {
    backgroundColor: staffTheme.background,
    borderWidth: 1,
    borderColor: staffTheme.borderStrong,
    borderRadius: staffTheme.radii.md,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 3,
    textAlign: 'center',
    color: staffTheme.textPrimary,
    fontVariant: ['tabular-nums']
  },
  codeInputError: {
    borderColor: staffTheme.dangerBorder
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 12,
    padding: 10,
    borderRadius: staffTheme.radii.md,
    backgroundColor: staffTheme.dangerBg,
    borderWidth: 1,
    borderColor: staffTheme.dangerBorder
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: staffTheme.danger,
    lineHeight: 17
  },
  confirmBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: staffTheme.radii.md,
    backgroundColor: staffTheme.warningBg,
    borderWidth: 1,
    borderColor: staffTheme.warningBorder
  },
  confirmHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4
  },
  confirmTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: staffTheme.warning
  },
  confirmBody: {
    fontSize: 12,
    color: staffTheme.textSecondary,
    lineHeight: 18
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18
  },
  cancelBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: staffTheme.radii.md,
    backgroundColor: staffTheme.surface2,
    borderWidth: 1,
    borderColor: staffTheme.border
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: staffTheme.textSecondary
  },
  submitBtn: {
    flex: 1.4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: staffTheme.radii.md,
    backgroundColor: staffTheme.accent
  },
  submitBtnDisabled: {
    opacity: 0.45
  },
  submitBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: staffTheme.accentText
  }
});
