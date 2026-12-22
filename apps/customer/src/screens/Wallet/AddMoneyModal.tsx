import React, { useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatCurrencyINR,
  type Language,
  translate,
  validateTopupAmountInput,
  type WalletSettings
} from '@quickcut/shared';
import { AppText, Button, ErrorBanner } from '@quickcut/ui';
import { TrimlyLoader } from '../../components/loading';
import { createWalletTopupOrder } from '../../services/walletService';

const QUICK_AMOUNTS_RUPEES = [50, 100, 200, 500, 1000] as const;

const PAYMENT_METHODS = [
  { key: 'upi', label: 'UPI', icon: 'phone-portrait-outline' as const },
  { key: 'debit_card', label: 'Debit Card', icon: 'card-outline' as const },
  { key: 'credit_card', label: 'Credit Card', icon: 'card' as const },
  { key: 'netbanking', label: 'Net Banking', icon: 'business-outline' as const }
] as const;

interface AddMoneyModalProps {
  visible: boolean;
  availableBalancePaise: number;
  settings: WalletSettings;
  language?: Language;
  onClose: () => void;
  onOrderCreated?: () => void;
}

export function AddMoneyModal({
  visible,
  availableBalancePaise,
  settings,
  language = 'en',
  onClose,
  onOrderCreated
}: AddMoneyModalProps) {
  const [amountInput, setAmountInput] = useState('100');
  const [selectedMethod, setSelectedMethod] = useState<string>('upi');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const validation = useMemo(
    () =>
      validateTopupAmountInput(
        amountInput,
        settings.min_topup_paise,
        settings.max_topup_paise
      ),
    [amountInput, settings.min_topup_paise, settings.max_topup_paise]
  );

  const rechargeUnavailable =
    settings.operating_mode === 'free' || !settings.recharge_enabled;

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
      setStatusMsg(
        `Order ${res?.topup?.razorpay_order_id || ''} created. Complete Razorpay verification to credit your wallet.`
      );
      onOrderCreated?.();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Wallet recharge is temporarily unavailable.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <TouchableOpacity style={styles.dismissArea} activeOpacity={1} onPress={onClose} />
        <View accessibilityViewIsModal style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <View>
              <AppText variant="heading" weight="800">
                Add Money to Trimly Wallet
              </AppText>
              <AppText variant="caption" color="secondary">
                Current Balance: {formatCurrencyINR(availableBalancePaise, 2)}
              </AppText>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={8}>
              <Ionicons name="close" size={20} color="#211C18" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
            {settings.operating_mode === 'sandbox' ? (
              <View style={styles.modeBadge}>
                <Ionicons name="flask-outline" size={14} color="#92400E" />
                <AppText variant="micro" weight="800" style={{ color: '#92400E' }}>
                  Test Mode — Isolated sandbox wallet transactions
                </AppText>
              </View>
            ) : null}

            {rechargeUnavailable ? (
              <View style={styles.unavailableBox}>
                <Ionicons name="information-circle-outline" size={18} color="#684127" />
                <AppText variant="caption" style={{ color: '#3B2115', flex: 1 }}>
                  Wallet recharge is temporarily unavailable.{' '}
                  {settings.operating_mode === 'free'
                    ? 'Trimly is currently in Free Mode (₹0 booking fee).'
                    : ''}
                </AppText>
              </View>
            ) : null}

            <View style={styles.section}>
              <AppText variant="caption" color="secondary" weight="700">
                ENTER AMOUNT
              </AppText>
              <View style={styles.amountBox}>
                <AppText variant="title" weight="800" style={{ color: '#3B2115' }}>
                  ₹
                </AppText>
                <TextInput
                  value={amountInput}
                  onChangeText={text => {
                    setAmountInput(text);
                    setErrorMsg(null);
                  }}
                  keyboardType="decimal-pad"
                  placeholder="100"
                  placeholderTextColor="#9CA3AF"
                  style={styles.amountInput}
                />
              </View>

              <View style={styles.chipsRow}>
                {QUICK_AMOUNTS_RUPEES.map(val => {
                  const active = amountInput.trim() === String(val);
                  return (
                    <TouchableOpacity
                      key={val}
                      style={[styles.quickChip, active ? styles.quickChipActive : null]}
                      onPress={() => {
                        setAmountInput(String(val));
                        setErrorMsg(null);
                      }}
                      activeOpacity={0.8}
                    >
                      <AppText
                        variant="caption"
                        weight="700"
                        style={{ color: active ? '#FFFFFF' : '#3B2115' }}
                      >
                        ₹{val}
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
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
                      style={[styles.methodCard, active ? styles.methodCardActive : null]}
                      onPress={() => setSelectedMethod(m.key)}
                      activeOpacity={0.8}
                    >
                      <Ionicons
                        name={m.icon}
                        size={18}
                        color={active ? '#C9A968' : '#3B2115'}
                      />
                      <AppText
                        variant="caption"
                        weight="700"
                        style={{ color: active ? '#FFFFFF' : '#211C18' }}
                      >
                        {m.label}
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {validation.valid ? (
              <View style={styles.summaryBox}>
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
                    Payment amount
                  </AppText>
                  <AppText variant="body" weight="800" style={{ color: '#3B2115' }}>
                    {formatCurrencyINR(validation.amountPaise, 2)}
                  </AppText>
                </View>
              </View>
            ) : null}

            {errorMsg ? <ErrorBanner message={errorMsg} /> : null}
            {statusMsg ? (
              <View style={styles.statusBox}>
                <AppText variant="caption" style={{ color: '#14532D' }}>
                  {statusMsg}
                </AppText>
              </View>
            ) : null}

            <Button
              label={
                submitting
                  ? 'Processing...'
                  : validation.valid
                    ? `${translate('wallet.add_money', language)} (${formatCurrencyINR(validation.amountPaise)})`
                    : translate('wallet.add_money', language)
              }
              onPress={() => void handleProceed()}
              disabled={submitting || rechargeUnavailable || !validation.valid}
              fullWidth
            />
            {submitting ? <TrimlyLoader type="inline" context="payment" size={28} showMessage={false} /> : null}
          </ScrollView>
        </View>
      </View>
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
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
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
    backgroundColor: '#FEF3C7',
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
    width: '48.5%',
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
