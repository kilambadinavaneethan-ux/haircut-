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
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  RedeemShopJoinCodeResult,
  formatShopJoinCode,
  normalizeShopJoinCode,
  redeemShopJoinCode
} from '@quickcut/shared';
import { staffTheme } from '../theme';

interface JoinShopCodeModalProps {
  visible: boolean;
  hasCurrentShop: boolean;
  currentShopName?: string | null;
  onClose: () => void;
  onSuccess: (result: RedeemShopJoinCodeResult) => Promise<void> | void;
}

function mapRedeemError(result: RedeemShopJoinCodeResult): string {
  switch (result.error) {
    case 'INVALID_CODE':
      return 'Invalid, expired, or already used code. Please double-check with your shop owner.';
    case 'LOCKED':
      return 'Too many incorrect attempts. Please wait 15 minutes before trying again.';
    case 'IN_SERVICE':
      return result.message || 'Finish your current customer first before switching shops.';
    case 'ALREADY_IN_SHOP':
      return 'You are already a staff member of that shop.';
    case 'SHOP_NOT_AVAILABLE':
      return 'This shop is not currently approved or available for switching.';
    case 'UNAUTHENTICATED':
      return 'Your session expired. Please sign in again.';
    case 'NETWORK_ERROR':
      return 'Network error while verifying code. Check your connection and try again.';
    default:
      return result.message || 'Could not redeem shop switch code.';
  }
}

export function JoinShopCodeModal({
  visible,
  hasCurrentShop,
  currentShopName,
  onClose,
  onSuccess
}: JoinShopCodeModalProps) {
  const [codeInput, setCodeInput] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setCodeInput('');
      setConfirming(false);
      setSubmitting(false);
      setErrorMsg(null);
    }
  }, [visible]);

  const normalized = normalizeShopJoinCode(codeInput);
  const isCodeComplete = normalized.length === 8;

  const handleCodeChange = (text: string) => {
    setCodeInput(formatShopJoinCode(text));
    if (errorMsg) setErrorMsg(null);
    if (confirming) setConfirming(false);
  };

  const executeRedeem = async () => {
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
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Network error while switching shops. Please try again.'
      );
      setConfirming(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrimaryPress = () => {
    if (!isCodeComplete) {
      setErrorMsg('Please enter the full 8-character owner code (XXXX-XXXX).');
      return;
    }

    if (hasCurrentShop && !confirming) {
      setConfirming(true);
      setErrorMsg(null);
      return;
    }

    executeRedeem();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={submitting ? undefined : onClose}
        />

        <View style={styles.sheet}>
          <View style={styles.dragHandle} />

          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.iconBadge}>
                <Ionicons name="key-outline" size={20} color={staffTheme.accent} />
              </View>
              <View style={styles.headerTextWrap}>
                <Text style={styles.title}>
                  {hasCurrentShop ? 'Switch Shop' : 'Join Your Shop'}
                </Text>
                <Text style={styles.subtitle}>
                  Enter the one-time owner code (XXXX-XXXX)
                </Text>
              </View>
            </View>

            <TouchableOpacity
              onPress={onClose}
              disabled={submitting}
              style={styles.closeBtn}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={20} color={staffTheme.textMuted} />
            </TouchableOpacity>
          </View>

          {errorMsg && (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle-outline" size={18} color={staffTheme.danger} />
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          )}

          <Text style={styles.fieldLabel}>OWNER ONE-TIME CODE</Text>
          <View style={styles.inputBox}>
            <Ionicons name="shield-checkmark-outline" size={18} color={staffTheme.accent} />
            <TextInput
              style={styles.codeInput}
              placeholder="XXXX-XXXX"
              placeholderTextColor={staffTheme.textMuted}
              value={codeInput}
              onChangeText={handleCodeChange}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={9}
              editable={!submitting}
              returnKeyType="done"
              onSubmitEditing={handlePrimaryPress}
            />
            {codeInput.length > 0 && !submitting && (
              <TouchableOpacity onPress={() => handleCodeChange('')} hitSlop={8}>
                <Ionicons name="close-circle" size={18} color={staffTheme.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          {confirming && hasCurrentShop && (
            <View style={styles.confirmBox}>
              <View style={styles.confirmHeader}>
                <Ionicons name="warning-outline" size={18} color={staffTheme.warning} />
                <Text style={styles.confirmTitle}>Confirm Shop Switch</Text>
              </View>
              <Text style={styles.confirmBody}>
                Switching shops will remove you from your current shop
                {currentShopName ? ` (${currentShopName})` : ''} immediately. Continue?
              </Text>
            </View>
          )}

          <View style={styles.actionsRow}>
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={confirming ? () => setConfirming(false) : onClose}
              disabled={submitting}
              activeOpacity={0.8}
            >
              <Text style={styles.cancelBtnText}>
                {confirming ? 'Back' : 'Cancel'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.submitBtn,
                (!isCodeComplete || submitting) && styles.submitBtnDisabled
              ]}
              onPress={handlePrimaryPress}
              disabled={!isCodeComplete || submitting}
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={staffTheme.accentText} />
              ) : (
                <Text style={styles.submitBtnText}>
                  {confirming
                    ? 'Confirm & Switch'
                    : hasCurrentShop
                    ? 'Continue'
                    : 'Join Shop'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.78)'
  },
  backdrop: {
    flex: 1
  },
  sheet: {
    backgroundColor: staffTheme.surface,
    borderTopLeftRadius: staffTheme.radii.xl,
    borderTopRightRadius: staffTheme.radii.xl,
    borderTopWidth: 1,
    borderColor: staffTheme.border,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24
  },
  dragHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: staffTheme.borderStrong,
    alignSelf: 'center',
    marginBottom: 16
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 12
  },
  headerTextWrap: {
    flex: 1
  },
  iconBadge: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: staffTheme.surface2,
    borderWidth: 1,
    borderColor: staffTheme.accentBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: staffTheme.textPrimary
  },
  subtitle: {
    fontSize: 12,
    color: staffTheme.textSecondary,
    marginTop: 2
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: staffTheme.surface2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: staffTheme.dangerBg,
    borderWidth: 1,
    borderColor: staffTheme.dangerBorder,
    borderRadius: staffTheme.radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
    gap: 8
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: staffTheme.danger,
    fontWeight: '500',
    lineHeight: 18
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: staffTheme.textMuted,
    letterSpacing: 1,
    marginBottom: 8
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: staffTheme.background,
    borderRadius: staffTheme.radii.md,
    borderWidth: 1,
    borderColor: staffTheme.border,
    paddingHorizontal: 14,
    gap: 10
  },
  codeInput: {
    flex: 1,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 2.5,
    color: staffTheme.textPrimary,
    paddingVertical: 13,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace'
  },
  confirmBox: {
    marginTop: 14,
    backgroundColor: staffTheme.warningBg,
    borderWidth: 1,
    borderColor: staffTheme.warningBorder,
    borderRadius: staffTheme.radii.md,
    padding: 12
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
    fontSize: 13,
    color: staffTheme.textPrimary,
    lineHeight: 18
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 18
  },
  cancelBtn: {
    paddingVertical: 13,
    paddingHorizontal: 18,
    borderRadius: staffTheme.radii.md,
    backgroundColor: staffTheme.surface2,
    borderWidth: 1,
    borderColor: staffTheme.border
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: staffTheme.textSecondary
  },
  submitBtn: {
    flex: 1,
    backgroundColor: staffTheme.accent,
    borderRadius: staffTheme.radii.md,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center'
  },
  submitBtnDisabled: {
    opacity: 0.5
  },
  submitBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: staffTheme.accentText
  }
});
