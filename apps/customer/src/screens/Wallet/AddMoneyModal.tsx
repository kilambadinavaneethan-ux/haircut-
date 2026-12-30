import React, { type ComponentRef, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatCurrencyINR,
  isStaging,
  type Language,
  TEST_PAYMENT_BANNER,
  translate,
  validateTopupAmountInput,
  type WalletSettings
} from '@quickcut/shared';
import { AppText, Button, ErrorBanner, useTheme } from '@quickcut/ui';
import { TrimlyLoader } from '../../components/loading';
import { useTrimlyAnimationsOptional } from '../../components/animations';
import {
  RazorpayCheckoutModal,
  type RazorpaySuccessPayload
} from '../../components/RazorpayCheckoutModal';
import { createWalletTopupOrder, verifyWalletTopupPayment } from '../../services/walletService';

const QUICK_AMOUNTS_RUPEES = [50, 100, 200, 500, 1000] as const;

const PAYMENT_METHODS = [
  { key: 'upi', label: 'UPI', icon: 'phone-portrait-outline' as const },
  { key: 'debit_card', label: 'Debit Card', icon: 'card-outline' as const },
  { key: 'credit_card', label: 'Credit Card', icon: 'card' as const },
  { key: 'netbanking', label: 'Net Banking', icon: 'business-outline' as const },
  { key: 'wallet', label: 'Wallets', icon: 'wallet-outline' as const }
] as const;

interface ActiveCheckoutSession {
  topupId: string;
  orderId: string;
  keyId: string;
  amountPaise: number;
}

interface AddMoneyModalProps {
  visible: boolean;
  hideBalance?: boolean;
  availableBalancePaise: number;
  settings: WalletSettings;
  language?: Language;
  onClose: () => void;
  onOrderCreated?: () => void;
}

export function AddMoneyModal({
  visible,
  hideBalance = false,
  availableBalancePaise,
  settings,
  language = 'en',
  onClose,
  onOrderCreated
}: AddMoneyModalProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const staging = isStaging();
  const anim = useTrimlyAnimationsOptional();

  const [amountInput, setAmountInput] = useState('100');
  const [customSelected, setCustomSelected] = useState(false);
  const [selectedMethod, setSelectedMethod] = useState<string>('upi');
  const [submitting, setSubmitting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [checkoutSession, setCheckoutSession] = useState<ActiveCheckoutSession | null>(null);

  const validation = useMemo(
    () => validateTopupAmountInput(amountInput, settings.min_topup_paise, settings.max_topup_paise),
    [amountInput, settings.min_topup_paise, settings.max_topup_paise]
  );

  const rechargeUnavailable = settings.operating_mode === 'free' || !settings.recharge_enabled;

  const handleProceed = async () => {
    setErrorMsg(null);
    setStatusMsg(null);

    if (rechargeUnavailable) {
      setErrorMsg('Wallet recharge is temporarily unavailable.');
      return;
    }

    if (!validation.valid) {
      setErrorMsg(validation.error);
      return;
    }

    setSubmitting(true);
    try {
      const idempotencyKey = `topup-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await createWalletTopupOrder(
        validation.amountPaise,
        selectedMethod,
        idempotencyKey
      );
      const topup = res?.topup as
        { id?: string; razorpay_order_id?: string; amount_paise?: number } | undefined;
      const keyId = typeof res?.razorpay_key_id === 'string' ? res.razorpay_key_id.trim() : '';

      if (topup?.id && topup?.razorpay_order_id && keyId) {
        setCheckoutSession({
          topupId: topup.id,
          orderId: topup.razorpay_order_id,
          keyId,
          amountPaise: Number(topup.amount_paise || validation.amountPaise)
        });
        onOrderCreated?.();
      } else {
        setStatusMsg(
          `Order ${topup?.razorpay_order_id || ''} created. Confirming payment status...`
        );
        onOrderCreated?.();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Wallet recharge is temporarily unavailable.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckoutSuccess = async (payload: RazorpaySuccessPayload) => {
    const active = checkoutSession;
    setCheckoutSession(null);
    if (!active) return;

    setVerifying(true);
    setErrorMsg(null);
    setStatusMsg('Confirming your payment. You can safely close this screen.');
    try {
      const verifyRes = await verifyWalletTopupPayment(
        active.topupId,
        payload.razorpay_payment_id,
        payload.razorpay_signature
      );
      const { balance_after_paise: roundedNewBalance, already_captured: alreadyCaptured } =
        verifyRes;
      const serverPrevBalance = Math.max(0, roundedNewBalance - active.amountPaise);
      setStatusMsg(
        alreadyCaptured
          ? `Payment already confirmed. ${formatCurrencyINR(active.amountPaise, 2)} is in your Trimmly Wallet.`
          : `Payment successful! ${formatCurrencyINR(active.amountPaise, 2)} added to your Trimmly Wallet.`
      );
      onOrderCreated?.();

      // Queue Wallet Coin drop followed by Verified Thermal Receipt strictly on explicit valid confirmation
      if (anim && !alreadyCaptured) {
        if (anim.preferences.premiumAnimations) onClose();
        void anim.enqueueWalletCoin({
          eventId: `topup:${active.topupId}`,
          kind: 'recharge',
          previousBalancePaise: serverPrevBalance,
          addedPaise: active.amountPaise,
          newBalancePaise: roundedNewBalance,
          componentLabel: 'Trimmly Cash'
        });
        void anim.enqueueReceiptPrint({
          eventId: `topup_receipt:${payload.razorpay_payment_id}`,
          salonName: 'Trimmly Wallet Recharge',
          transactionRef: payload.razorpay_payment_id,
          dateTimeLabel: new Date().toLocaleString('en-IN'),
          serviceDetails: 'Deposited Trimmly Cash (Not platform revenue)',
          serviceAmountPaise: active.amountPaise,
          convenienceFeePaise: 0,
          totalAmountPaise: active.amountPaise,
          amountPaidPaise: active.amountPaise,
          paymentMethod: 'Razorpay',
          status: 'verified'
        });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `${err.message} Your payment may still confirm automatically via webhook.`
          : 'Verification delayed. Check your wallet activity before retrying.'
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleCheckoutFailure = (message: string) => {
    setCheckoutSession(null);
    setErrorMsg(
      `${message || 'Payment could not be completed.'} Please check your wallet activity before retrying.`
    );
  };

  const handleCheckoutDismiss = () => {
    setCheckoutSession(null);
    setStatusMsg(
      'Checkout closed. If you completed payment, your balance will update automatically once confirmed.'
    );
  };

  return (
    <Modal
      visible={visible}
      animationType={anim?.animationsActive ? 'slide' : 'none'}
      transparent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[
          styles.backdrop,
          {
            paddingTop: insets.top,
            paddingLeft: insets.left,
            paddingRight: insets.right
          }
        ]}
      >
        <TouchableOpacity style={styles.dismissArea} activeOpacity={1} onPress={onClose} />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.background,
              paddingBottom: Math.max(insets.bottom, 24)
            }
          ]}
        >
          <View style={[styles.handle, { backgroundColor: theme.colors.borderStrong }]} />
          <View style={styles.headerRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={styles.titleRow}>
                <AppText variant="heading" weight="800">
                  Add Money to Trimmly Wallet
                </AppText>
                {staging ? (
                  <View style={styles.betaBadge}>
                    <AppText variant="micro" weight="800" style={{ color: '#FFFFFF' }}>
                      BETA
                    </AppText>
                  </View>
                ) : null}
              </View>
              <AppText variant="caption" color="secondary">
                {language === 'ta' ? 'இருப்பு' : 'Current balance'} ·{' '}
                {hideBalance ? '••••••' : formatCurrencyINR(availableBalancePaise, 2)}
              </AppText>
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={language === 'ta' ? 'மூடு' : 'Close'}
              onPress={onClose}
              style={[
                styles.closeBtn,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
              ]}
              hitSlop={8}
            >
              <Ionicons name="close" size={20} color={theme.colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView
            automaticallyAdjustKeyboardInsets
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
          >
            {staging || settings.operating_mode === 'sandbox' ? (
              <View
                style={[
                  styles.modeBadge,
                  {
                    backgroundColor: theme.colors.status.info.bg,
                    borderColor: theme.colors.status.info.border,
                    borderWidth: 1
                  }
                ]}
              >
                <Ionicons name="flask-outline" size={14} color={theme.colors.status.info.text} />
                <AppText
                  variant="micro"
                  weight="800"
                  style={{ color: theme.colors.status.info.text, flex: 1 }}
                >
                  {TEST_PAYMENT_BANNER}
                </AppText>
              </View>
            ) : null}

            {rechargeUnavailable ? (
              <View
                style={[
                  styles.unavailableBox,
                  {
                    backgroundColor: theme.colors.surfaceMuted,
                    borderColor: theme.colors.border,
                    borderWidth: 1
                  }
                ]}
              >
                <Ionicons name="information-circle-outline" size={18} color={theme.colors.ink} />
                <AppText variant="caption" style={{ color: theme.colors.text, flex: 1 }}>
                  Wallet recharge is temporarily unavailable.{' '}
                  {settings.operating_mode === 'free'
                    ? 'Trimmly is currently in Free Mode (₹0 booking fee).'
                    : ''}
                </AppText>
              </View>
            ) : null}

            <View style={styles.section}>
              <AppText variant="caption" color="secondary" weight="700">
                ENTER AMOUNT ({formatCurrencyINR(settings.min_topup_paise, 2)} –{' '}
                {formatCurrencyINR(settings.max_topup_paise, 2)})
              </AppText>
              <View
                style={[
                  styles.amountBox,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.accent
                  }
                ]}
              >
                <AppText variant="title" weight="800" style={{ color: theme.colors.ink }}>
                  ₹
                </AppText>
                <TextInput
                  ref={inputRef}
                  value={amountInput}
                  onChangeText={text => {
                    setAmountInput(text);
                    setErrorMsg(null);
                  }}
                  keyboardType="decimal-pad"
                  placeholder="100"
                  placeholderTextColor={theme.colors.textMuted}
                  style={[styles.amountInput, { color: theme.colors.text }]}
                />
              </View>

              <View style={styles.chipsRow}>
                {QUICK_AMOUNTS_RUPEES.map(val => {
                  const active = !customSelected && amountInput.trim() === String(val);
                  return (
                    <TouchableOpacity
                      key={val}
                      style={[
                        styles.quickChip,
                        {
                          backgroundColor: active
                            ? theme.mode === 'dark'
                              ? '#332721'
                              : '#3B2115'
                            : theme.colors.surface,
                          borderColor: active ? theme.colors.accent : theme.colors.border
                        }
                      ]}
                      onPress={() => {
                        setCustomSelected(false);
                        setAmountInput(String(val));
                        setErrorMsg(null);
                      }}
                      activeOpacity={0.8}
                    >
                      <AppText
                        variant="caption"
                        weight="700"
                        style={{ color: active ? '#FFF8EF' : theme.colors.text }}
                      >
                        {formatCurrencyINR(val * 100, 2)}
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
                <TouchableOpacity
                  style={[
                    styles.quickChip,
                    {
                      backgroundColor: customSelected
                        ? theme.mode === 'dark'
                          ? '#332721'
                          : '#3B2115'
                        : theme.colors.surface,
                      borderColor: customSelected ? theme.colors.accent : theme.colors.border
                    }
                  ]}
                  onPress={() => {
                    setCustomSelected(true);
                    inputRef.current?.focus();
                  }}
                  activeOpacity={0.8}
                >
                  <AppText
                    variant="caption"
                    weight="700"
                    style={{ color: customSelected ? '#FFF8EF' : theme.colors.text }}
                  >
                    Custom
                  </AppText>
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.section}>
              <AppText variant="caption" color="secondary" weight="700">
                PAYMENT METHOD
              </AppText>
              <View style={styles.methodsGrid}>
                {PAYMENT_METHODS.map(m => {
                  const active = selectedMethod === m.key;
                  return (
                    <TouchableOpacity
                      key={m.key}
                      style={[
                        styles.methodCard,
                        {
                          backgroundColor: active
                            ? theme.mode === 'dark'
                              ? '#332721'
                              : '#3B2115'
                            : theme.colors.surface,
                          borderColor: active ? theme.colors.accent : theme.colors.border
                        }
                      ]}
                      onPress={() => setSelectedMethod(m.key)}
                      activeOpacity={0.8}
                    >
                      <Ionicons
                        name={m.icon}
                        size={18}
                        color={active ? theme.colors.accent : theme.colors.ink}
                      />
                      <AppText
                        variant="caption"
                        weight="700"
                        style={{ color: active ? '#FFF8EF' : theme.colors.text }}
                      >
                        {m.label}
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {validation.valid ? (
              <View
                style={[
                  styles.summaryBox,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
                ]}
              >
                <View style={styles.summaryRow}>
                  <AppText variant="caption" color="secondary">
                    Amount to add
                  </AppText>
                  <AppText variant="body" weight="700">
                    {formatCurrencyINR(validation.amountPaise, 2)}
                  </AppText>
                </View>
                <View style={styles.summaryRow}>
                  <AppText variant="caption" color="secondary">
                    Deposited cash (not platform revenue)
                  </AppText>
                  <AppText variant="body" weight="800" style={{ color: theme.colors.ink }}>
                    {formatCurrencyINR(validation.amountPaise, 2)}
                  </AppText>
                </View>
              </View>
            ) : null}

            {errorMsg ? <ErrorBanner message={errorMsg} /> : null}
            {statusMsg ? (
              <View
                style={[
                  styles.statusBox,
                  {
                    backgroundColor: theme.colors.status.success.bg,
                    borderColor: theme.colors.status.success.border,
                    borderWidth: 1
                  }
                ]}
              >
                <AppText variant="caption" style={{ color: theme.colors.status.success.text }}>
                  {statusMsg}
                </AppText>
              </View>
            ) : null}

            <Button
              label={
                submitting
                  ? 'Preparing Checkout...'
                  : verifying
                    ? 'Verifying Payment...'
                    : validation.valid
                      ? `${translate('wallet.add_money', language)} (${formatCurrencyINR(validation.amountPaise, 2)})`
                      : translate('wallet.add_money', language)
              }
              onPress={() => void handleProceed()}
              disabled={submitting || verifying || rechargeUnavailable || !validation.valid}
              fullWidth
            />
            {submitting || verifying ? (
              <TrimlyLoader type="inline" context="payment" size={28} showMessage={false} />
            ) : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>

      {checkoutSession ? (
        <RazorpayCheckoutModal
          visible={Boolean(checkoutSession)}
          keyId={checkoutSession.keyId}
          orderId={checkoutSession.orderId}
          amountPaise={checkoutSession.amountPaise}
          description="Trimmly Wallet Recharge"
          preferredMethod={selectedMethod}
          onSuccess={payload => void handleCheckoutSuccess(payload)}
          onFailure={handleCheckoutFailure}
          onDismiss={handleCheckoutDismiss}
        />
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(33, 28, 24, 0.56)',
    justifyContent: 'flex-end'
  },
  dismissArea: {
    flex: 1
  },
  sheet: {
    backgroundColor: '#FAF8F3',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 24,
    maxHeight: '88%'
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D6CBBF',
    marginBottom: 12
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  betaBadge: {
    backgroundColor: '#2563EB',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#EAE2D6'
  },
  content: {
    gap: 14,
    paddingBottom: 12
  },
  modeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#DBEAFE',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  unavailableBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EFE9DF',
    borderRadius: 12,
    padding: 12
  },
  section: {
    gap: 8
  },
  amountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#C9A968',
    paddingHorizontal: 14,
    height: 54
  },
  amountInput: {
    flex: 1,
    fontSize: 22,
    fontWeight: '800',
    color: '#211C18'
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  quickChip: {
    minHeight: 48,
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D6CBBF',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8
  },
  quickChipActive: {
    backgroundColor: '#3B2115',
    borderColor: '#3B2115'
  },
  methodsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  methodCard: {
    flexGrow: 1,
    flexBasis: '46%',
    minWidth: 130,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EAE2D6',
    paddingHorizontal: 12,
    paddingVertical: 11
  },
  methodCardActive: {
    backgroundColor: '#3B2115',
    borderColor: '#C9A968'
  },
  summaryBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EAE2D6',
    padding: 12,
    gap: 6
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  statusBox: {
    backgroundColor: '#DCFCE7',
    borderRadius: 12,
    padding: 12
  }
});
