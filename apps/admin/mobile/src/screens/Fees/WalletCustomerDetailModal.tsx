import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
  type AdminWalletCapabilities,
  formatCurrencyINR,
  formatShopLocalDateTime,
  getAvailableWalletBalancePaise,
  type Language,
  type WalletLedgerEntry
} from '@quickcut/shared';
import {
  AppText,
  Button,
  ErrorBanner,
  showConfirmDialog,
  trimlyAlert,
  useTheme
} from '@quickcut/ui';
import {
  type CustomerWalletDirectoryItem,
  fetchWalletRecentLedgerForCustomer,
  freezeUnfreezeWalletRpc,
  issuePromoCreditsRpc,
  requestWalletAdjustmentRpc
} from '../../services/adminWalletService';

interface WalletCustomerDetailModalProps {
  visible: boolean;
  walletItem: CustomerWalletDirectoryItem | null;
  capabilities: AdminWalletCapabilities;
  lang: Language;
  onClose: () => void;
  onUpdated: () => void;
}

export function WalletCustomerDetailModal({
  visible,
  walletItem,
  capabilities,
  lang,
  onClose,
  onUpdated
}: WalletCustomerDetailModalProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [ledger, setLedger] = useState<WalletLedgerEntry[]>([]);
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [activeAction, setActiveAction] = useState<'none' | 'freeze' | 'credits' | 'adjustment'>(
    'none'
  );

  const [freezeReason, setFreezeReason] = useState('Suspicious transaction');
  const [freezeType, setFreezeType] = useState<'block_spend' | 'block_recharge' | 'block_both'>(
    'block_both'
  );
  const [freezeNotes, setFreezeNotes] = useState('');

  const [creditRupees, setCreditRupees] = useState('10');
  const [creditCampaign, setCreditCampaign] = useState('Customer goodwill');
  const [creditExpiryDays, setCreditExpiryDays] = useState('30');

  const [adjDirection, setAdjDirection] = useState<'credit' | 'debit'>('credit');
  const [adjRupees, setAdjRupees] = useState('5');
  const [adjReason, setAdjReason] = useState('');
  const [adjRef, setAdjRef] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !walletItem) {
      setLedger([]);
      setActiveAction('none');
      setErrorMsg(null);
      return;
    }
    setLoadingLedger(true);
    void fetchWalletRecentLedgerForCustomer(walletItem.customer_id)
      .then(setLedger)
      .catch(() => setLedger([]))
      .finally(() => setLoadingLedger(false));
  }, [visible, walletItem]);

  if (!walletItem) return null;

  const isFrozen = walletItem.status === 'frozen';
  const availablePaise = getAvailableWalletBalancePaise(walletItem);
  const maskedPhone = walletItem.customer_phone
    ? `${walletItem.customer_phone.slice(0, 4)}••••${walletItem.customer_phone.slice(-2)}`
    : '—';

  const handleFreezeToggle = () => {
    if (!freezeReason.trim()) {
      setErrorMsg('Reason is required.');
      return;
    }
    showConfirmDialog({
      title: isFrozen ? 'Unfreeze Wallet' : 'Freeze Wallet',
      message: isFrozen
        ? `Restore normal wallet access for ${walletItem.customer_name}?`
        : `Restrict wallet (${freezeType.replace('_', ' ')}) for ${walletItem.customer_name}?`,
      confirmLabel: isFrozen ? 'Unfreeze' : 'Freeze Wallet',
      destructive: !isFrozen,
      onConfirm: async () => {
        setSubmitting(true);
        setErrorMsg(null);
        try {
          await freezeUnfreezeWalletRpc({
            customerId: walletItem.customer_id,
            action: isFrozen ? 'unfreeze' : 'freeze',
            restrictionType: isFrozen ? 'none' : freezeType,
            reason: freezeReason.trim(),
            notes: freezeNotes.trim()
          });
          setActiveAction('none');
          onUpdated();
          onClose();
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Action failed.');
        } finally {
          setSubmitting(false);
        }
      }
    });
  };

  const handleIssueCredits = async () => {
    const amt = Math.round(Number(creditRupees) * 100);
    if (!Number.isFinite(amt) || amt <= 0) {
      setErrorMsg('Enter a valid credit amount.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await issuePromoCreditsRpc({
        customerId: walletItem.customer_id,
        amountPaise: amt,
        campaignName: creditCampaign.trim() || 'Promotional Credit',
        reason: creditCampaign.trim() || 'Goodwill credit',
        expiryDays: Math.max(1, parseInt(creditExpiryDays, 10) || 30)
      });
      trimlyAlert('Credits Issued', `Issued ₹${(amt / 100).toFixed(2)} promotional credits.`);
      setActiveAction('none');
      onUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to issue credits.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestAdjustment = async () => {
    const amt = Math.round(Number(adjRupees) * 100);
    if (!Number.isFinite(amt) || amt <= 0 || !adjReason.trim()) {
      setErrorMsg('Enter a valid amount and reason.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await requestWalletAdjustmentRpc({
        customerId: walletItem.customer_id,
        direction: adjDirection,
        amountPaise: amt,
        reason: adjReason.trim(),
        reference: adjRef.trim()
      });
      trimlyAlert(
        'Adjustment Requested',
        'Adjustment submitted for independent Super Admin approval.'
      );
      setActiveAction('none');
      onUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Adjustment request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={[
          styles.backdrop,
          {
            paddingTop: insets.top,
            paddingLeft: insets.left,
            paddingRight: insets.right
          }
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <TouchableOpacity style={styles.dismiss} activeOpacity={1} onPress={onClose} />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.background,
              paddingBottom: Math.max(insets.bottom, 20)
            }
          ]}
        >
          <View style={[styles.handle, { backgroundColor: theme.colors.borderStrong }]} />
          <View style={styles.headerRow}>
            <View style={styles.headerText}>
              <AppText variant="heading" weight="800">
                {walletItem.customer_name}
              </AppText>
              <AppText variant="caption" color="secondary">
                {walletItem.customer_code || walletItem.customer_id.slice(0, 8)} • {maskedPhone}
              </AppText>
            </View>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Close wallet details"
              style={[
                styles.closeBtn,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border
                }
              ]}
            >
              <Ionicons name="close" size={20} color={theme.colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}
          >
            {errorMsg ? <ErrorBanner message={errorMsg} /> : null}

            {/* Wallet Summary Card */}
            <View style={styles.summaryCard}>
              <View style={styles.summaryTop}>
                <AppText
                  variant="caption"
                  style={{ color: '#C9A968', flex: 1, minWidth: 0 }}
                  weight="800"
                >
                  AVAILABLE BALANCE
                </AppText>
                <View style={styles.statusPill}>
                  <AppText variant="micro" weight="800" style={{ color: '#3B2115' }}>
                    {walletItem.status.toUpperCase()}
                  </AppText>
                </View>
              </View>
              <AppText variant="display" weight="800" style={{ color: '#FFFFFF' }}>
                {formatCurrencyINR(availablePaise, 2)}
              </AppText>
              <View style={styles.splitMetrics}>
                <AppText variant="caption" style={{ color: '#E7DAC6' }}>
                  Cash: {formatCurrencyINR(walletItem.cash_paise, 2)}
                </AppText>
                <AppText variant="caption" style={{ color: '#E7DAC6' }}>
                  Credits: {formatCurrencyINR(walletItem.credits_paise, 2)}
                </AppText>
                <AppText variant="caption" style={{ color: '#E7DAC6' }}>
                  Frozen: {formatCurrencyINR(walletItem.frozen_paise, 2)}
                </AppText>
              </View>
            </View>

            {/* Compact RBAC-Gated Actions */}
            <View style={styles.actionsRow}>
              {capabilities.canFreezeUnfreeze ? (
                <TouchableOpacity
                  style={[
                    styles.actionChip,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.accent }
                  ]}
                  onPress={() => setActiveAction(activeAction === 'freeze' ? 'none' : 'freeze')}
                >
                  <Ionicons
                    name={isFrozen ? 'lock-open-outline' : 'lock-closed-outline'}
                    size={15}
                    color={theme.colors.text}
                  />
                  <AppText variant="micro" weight="700">
                    {isFrozen ? 'Unfreeze' : 'Freeze'}
                  </AppText>
                </TouchableOpacity>
              ) : null}

              {capabilities.canIssuePromoCredits ? (
                <TouchableOpacity
                  style={[
                    styles.actionChip,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.accent }
                  ]}
                  onPress={() => setActiveAction(activeAction === 'credits' ? 'none' : 'credits')}
                >
                  <Ionicons name="sparkles-outline" size={15} color={theme.colors.text} />
                  <AppText variant="micro" weight="700">
                    Issue Credits
                  </AppText>
                </TouchableOpacity>
              ) : null}

              {capabilities.canRequestAdjustment ? (
                <TouchableOpacity
                  style={[
                    styles.actionChip,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.accent }
                  ]}
                  onPress={() =>
                    setActiveAction(activeAction === 'adjustment' ? 'none' : 'adjustment')
                  }
                >
                  <Ionicons name="swap-vertical-outline" size={15} color={theme.colors.text} />
                  <AppText variant="micro" weight="700">
                    Adjustment
                  </AppText>
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Freeze / Unfreeze Form */}
            {activeAction === 'freeze' ? (
              <View
                style={[
                  styles.formBox,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
                ]}
              >
                <AppText variant="subheading" weight="700">
                  {isFrozen ? 'Unfreeze Wallet' : 'Freeze Wallet'}
                </AppText>
                {!isFrozen ? (
                  <View style={styles.pillRow}>
                    {(['block_spend', 'block_recharge', 'block_both'] as const).map(rt => (
                      <TouchableOpacity
                        key={rt}
                        style={[
                          styles.choicePill,
                          {
                            backgroundColor:
                              freezeType === rt ? theme.colors.ink : theme.colors.background,
                            borderColor:
                              freezeType === rt ? theme.colors.ink : theme.colors.borderStrong
                          }
                        ]}
                        onPress={() => setFreezeType(rt)}
                      >
                        <AppText
                          variant="micro"
                          weight="700"
                          style={{
                            color: freezeType === rt ? theme.colors.onInk : theme.colors.text
                          }}
                        >
                          {rt.replace('_', ' ')}
                        </AppText>
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : null}
                <TextInput
                  value={freezeReason}
                  onChangeText={setFreezeReason}
                  placeholder="Reason (required)"
                  placeholderTextColor={theme.colors.textMuted}
                  style={[
                    styles.input,
                    {
                      borderColor: theme.colors.borderStrong,
                      color: theme.colors.text,
                      backgroundColor: theme.colors.background
                    }
                  ]}
                />
                <TextInput
                  value={freezeNotes}
                  onChangeText={setFreezeNotes}
                  placeholder="Administrator notes (optional)"
                  placeholderTextColor={theme.colors.textMuted}
                  style={[
                    styles.input,
                    {
                      borderColor: theme.colors.borderStrong,
                      color: theme.colors.text,
                      backgroundColor: theme.colors.background
                    }
                  ]}
                />
                <Button
                  label={
                    submitting ? 'Saving...' : isFrozen ? 'Confirm Unfreeze' : 'Confirm Freeze'
                  }
                  onPress={handleFreezeToggle}
                  disabled={submitting}
                  fullWidth
                />
              </View>
            ) : null}

            {/* Issue Promotional Credits Form */}
            {activeAction === 'credits' ? (
              <View
                style={[
                  styles.formBox,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
                ]}
              >
                <AppText variant="subheading" weight="700">
                  Issue Promotional Credits
                </AppText>
                <TextInput
                  value={creditRupees}
                  onChangeText={setCreditRupees}
                  keyboardType="decimal-pad"
                  placeholder="Amount (₹)"
                  placeholderTextColor={theme.colors.textMuted}
                  style={[
                    styles.input,
                    {
                      borderColor: theme.colors.borderStrong,
                      color: theme.colors.text,
                      backgroundColor: theme.colors.background
                    }
                  ]}
                />
                <TextInput
                  value={creditCampaign}
                  onChangeText={setCreditCampaign}
                  placeholder="Campaign / Reason"
                  placeholderTextColor={theme.colors.textMuted}
                  style={[
                    styles.input,
                    {
                      borderColor: theme.colors.borderStrong,
                      color: theme.colors.text,
                      backgroundColor: theme.colors.background
                    }
                  ]}
                />
                <TextInput
                  value={creditExpiryDays}
                  onChangeText={setCreditExpiryDays}
                  keyboardType="number-pad"
                  placeholder="Expiry days (e.g. 30)"
                  placeholderTextColor={theme.colors.textMuted}
                  style={[
                    styles.input,
                    {
                      borderColor: theme.colors.borderStrong,
                      color: theme.colors.text,
                      backgroundColor: theme.colors.background
                    }
                  ]}
                />
                <Button
                  label={submitting ? 'Issuing...' : `Issue ₹${creditRupees || '0'} Credits`}
                  onPress={() => void handleIssueCredits()}
                  disabled={submitting}
                  fullWidth
                />
              </View>
            ) : null}

            {/* Request Adjustment Form (Dual-control) */}
            {activeAction === 'adjustment' ? (
              <View
                style={[
                  styles.formBox,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
                ]}
              >
                <AppText variant="subheading" weight="700">
                  Request Financial Adjustment
                </AppText>
                <View style={styles.pillRow}>
                  {(['credit', 'debit'] as const).map(dir => (
                    <TouchableOpacity
                      key={dir}
                      style={[
                        styles.choicePill,
                        {
                          backgroundColor:
                            adjDirection === dir ? theme.colors.ink : theme.colors.background,
                          borderColor:
                            adjDirection === dir ? theme.colors.ink : theme.colors.borderStrong
                        }
                      ]}
                      onPress={() => setAdjDirection(dir)}
                    >
                      <AppText
                        variant="micro"
                        weight="700"
                        style={{
                          color: adjDirection === dir ? theme.colors.onInk : theme.colors.text
                        }}
                      >
                        {dir.toUpperCase()}
                      </AppText>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput
                  value={adjRupees}
                  onChangeText={setAdjRupees}
                  keyboardType="decimal-pad"
                  placeholder="Amount (₹)"
                  placeholderTextColor={theme.colors.textMuted}
                  style={[
                    styles.input,
                    {
                      borderColor: theme.colors.borderStrong,
                      color: theme.colors.text,
                      backgroundColor: theme.colors.background
                    }
                  ]}
                />
                <TextInput
                  value={adjReason}
                  onChangeText={setAdjReason}
                  placeholder="Reason (required)"
                  placeholderTextColor={theme.colors.textMuted}
                  style={[
                    styles.input,
                    {
                      borderColor: theme.colors.borderStrong,
                      color: theme.colors.text,
                      backgroundColor: theme.colors.background
                    }
                  ]}
                />
                <TextInput
                  value={adjRef}
                  onChangeText={setAdjRef}
                  placeholder="Supporting reference (optional)"
                  placeholderTextColor={theme.colors.textMuted}
                  style={[
                    styles.input,
                    {
                      borderColor: theme.colors.borderStrong,
                      color: theme.colors.text,
                      backgroundColor: theme.colors.background
                    }
                  ]}
                />
                <Button
                  label={submitting ? 'Submitting...' : 'Submit for Approval'}
                  onPress={() => void handleRequestAdjustment()}
                  disabled={submitting}
                  fullWidth
                />
              </View>
            ) : null}

            {/* Recent Wallet Transactions */}
            {capabilities.canViewTransactions ? (
              <View style={styles.section}>
                <AppText variant="caption" color="secondary" weight="700">
                  RECENT WALLET TRANSACTIONS
                </AppText>
                {loadingLedger ? (
                  <ActivityIndicator size="small" color={theme.colors.accent} />
                ) : ledger.length === 0 ? (
                  <AppText variant="caption" color="secondary">
                    No transactions recorded yet.
                  </AppText>
                ) : (
                  ledger.map(entry => (
                    <View
                      key={entry.id}
                      style={[
                        styles.txnRow,
                        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
                      ]}
                    >
                      <View style={styles.txnText}>
                        <AppText variant="caption" weight="700">
                          {entry.description}
                        </AppText>
                        <AppText variant="micro" color="secondary">
                          {formatShopLocalDateTime(entry.created_at, lang)} •{' '}
                          {entry.status.toUpperCase()}
                        </AppText>
                      </View>
                      <AppText variant="caption" weight="800" style={styles.txnAmount}>
                        {entry.direction === 'credit' ? '+' : '-'}
                        {formatCurrencyINR(entry.amount_paise, 2)}
                      </AppText>
                    </View>
                  ))
                )}
              </View>
            ) : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(33, 28, 24, 0.56)',
    justifyContent: 'flex-end'
  },
  dismiss: { flex: 1 },
  sheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 10,
    maxHeight: '90%'
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    marginBottom: 12
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12
  },
  headerText: {
    flex: 1,
    minWidth: 0
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    flexShrink: 0
  },
  content: { gap: 14, paddingBottom: 12 },
  summaryCard: {
    backgroundColor: '#3B2115',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#C9A968',
    padding: 16,
    gap: 8
  },
  summaryTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8
  },
  statusPill: {
    backgroundColor: '#C9A968',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexShrink: 0
  },
  splitMetrics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 6
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  formBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6
  },
  choicePill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 42,
    fontSize: 13
  },
  section: { gap: 8 },
  txnRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12
  },
  txnText: {
    flex: 1,
    minWidth: 0
  },
  txnAmount: {
    flexShrink: 0,
    paddingLeft: 8,
    paddingRight: 2,
    textAlign: 'right'
  }
});
