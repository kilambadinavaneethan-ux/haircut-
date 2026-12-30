import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Vibration,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  DEFAULT_PLATFORM_PAYMENT_CONTROLS,
  formatCompactRupees,
  formatCurrencyINR,
  formatMaskedBankAccount,
  type MerchantVerificationStatus,
  type SettlementScheduleMode,
  type Shop,
  validateOwnerSettlementRequest
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ChangeHighlight,
  ErrorBanner,
  ExpandableSection,
  HoldToConfirmButton,
  Input,
  Screen,
  SegmentedControl,
  showConfirmDialog,
  StatusPill,
  TrimlyLogo,
  useTabBarHeight,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import {
  buildOwnerStatementCsv,
  buildOwnerWalletId,
  fetchOwnerEarningsBundle,
  filterOwnerLedgerByTab,
  type OwnerEarningsWalletRecord,
  type OwnerLedgerFilterTab,
  type OwnerLedgerRecord,
  type OwnerSettlementRequestRecord,
  type SalonMerchantAccountRecord,
  submitOwnerSettlementRequest,
  updateOwnerBankAccountDisplay
} from '../../services/ownerEarningsService';

type WalletViewTab = 'overview' | 'withdraw' | 'transactions' | 'bank' | 'analytics';

const LEDGER_TABS: ReadonlyArray<{ key: OwnerLedgerFilterTab; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'earnings', label: 'Earnings' },
  { key: 'pending', label: 'Pending' },
  { key: 'withdrawals', label: 'Withdrawals' },
  { key: 'refunds', label: 'Refunds' },
  { key: 'adjustments', label: 'Adjustments' },
  { key: 'direct_collections', label: 'Direct' }
];

const ENTRY_TONE_COLOR: Record<string, string> = {
  online_service_release_to_available: '#2E7D32',
  online_service_pending_credit: '#E4BA68',
  settlement_reserve: '#2563EB',
  settlement_completed: '#2E7D32',
  settlement_failed_release: '#D97706',
  refund_reversal_pending: '#DC2626',
  refund_reversal_available: '#DC2626',
  transfer_reversal_recovery: '#DC2626',
  salon_collection_info: '#6B7280'
};

interface OwnerWalletScreenProps {
  shops: Shop[];
  activeShop: Shop;
  onSelectShop: (shopId: string) => void;
  onBack: () => void;
}

export function OwnerWalletScreen({
  shops,
  activeShop,
  onSelectShop,
  onBack
}: OwnerWalletScreenProps) {
  const theme = useTheme();
  const tabBarHeight = useTabBarHeight();
  const [viewTab, setViewTab] = useState<WalletViewTab>('overview');
  const [hideBalance, setHideBalance] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [wallet, setWallet] = useState<OwnerEarningsWalletRecord | null>(null);
  const [ledger, setLedger] = useState<OwnerLedgerRecord[]>([]);
  const [merchant, setMerchant] = useState<SalonMerchantAccountRecord | null>(null);
  const [settlements, setSettlements] = useState<OwnerSettlementRequestRecord[]>([]);
  const [combined, setCombined] = useState<{
    salonCount: number;
    availablePaise: number;
    pendingPaise: number;
    settledTotalPaise: number;
  } | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  // Withdraw state
  const [withdrawRupees, setWithdrawRupees] = useState('');
  const [submittingWithdraw, setSubmittingWithdraw] = useState(false);

  // Transactions filter state
  const [ledgerFilter, setLedgerFilter] = useState<OwnerLedgerFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Bank form state
  const [holderName, setHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [last4, setLast4] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [schedule, setSchedule] = useState<SettlementScheduleMode>('manual_request');
  const [savingBank, setSavingBank] = useState(false);

  const loadWallet = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const bundle = await fetchOwnerEarningsBundle(activeShop.id);
      setWallet(bundle.wallet);
      setLedger(bundle.ledger);
      setMerchant(bundle.merchantAccount);
      setSettlements(bundle.settlements);
      setCombined({
        salonCount: bundle.combinedSummary.salonCount,
        availablePaise: bundle.combinedSummary.availablePaise,
        pendingPaise: bundle.combinedSummary.pendingPaise,
        settledTotalPaise: bundle.combinedSummary.settledTotalPaise
      });
      setHolderName(bundle.merchantAccount?.account_holder_name ?? '');
      setBankName(bundle.merchantAccount?.bank_name ?? '');
      setLast4(bundle.merchantAccount?.bank_last4 ?? '');
      setIfsc(bundle.merchantAccount?.ifsc_masked ?? '');
      setSchedule(bundle.merchantAccount?.settlement_schedule ?? 'manual_request');
      setLastUpdated(
        new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load Trimmly Business Wallet.');
    } finally {
      setLoading(false);
    }
  }, [activeShop.id]);

  useEffect(() => {
    void loadWallet();
  }, [loadWallet]);

  const available = wallet?.available_paise ?? 0;
  const pending = wallet?.pending_paise ?? 0;
  const processing = wallet?.processing_paise ?? 0;
  const onHold = wallet?.on_hold_paise ?? 0;
  const settled = wallet?.settled_total_paise ?? 0;
  const refunds = wallet?.refund_deductions_paise ?? 0;
  const salonCollections = wallet?.salon_collections_paise ?? 0;
  const merchantStatus: MerchantVerificationStatus =
    merchant?.verification_status ?? 'not_configured';
  const walletId = buildOwnerWalletId(activeShop.id);
  const isVerifiedBank = merchantStatus === 'verified' || merchantStatus === 'active';
  const isRestricted = Boolean(wallet?.withdrawal_restricted);

  const todayEarnings = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    return ledger
      .filter(
        e =>
          e.created_at.slice(0, 10) === todayIso &&
          (e.entry_type === 'online_service_pending_credit' ||
            e.entry_type === 'online_service_release_to_available')
      )
      .reduce((sum, e) => sum + e.amount_paise, 0);
  }, [ledger]);

  const monthEarnings = useMemo(() => {
    const monthPrefix = new Date().toISOString().slice(0, 7);
    return ledger
      .filter(
        e =>
          e.created_at.slice(0, 7) === monthPrefix &&
          e.entry_type === 'online_service_release_to_available'
      )
      .reduce((sum, e) => sum + e.amount_paise, 0);
  }, [ledger]);

  const filteredLedger = useMemo(
    () => filterOwnerLedgerByTab(ledger, ledgerFilter, searchQuery),
    [ledger, ledgerFilter, searchQuery]
  );

  const displayMoney = (paise: number) => (hideBalance ? '₹ ••••••' : formatCurrencyINR(paise, 2));

  const handleTogglePrivacy = () => {
    if (Platform.OS !== 'web') {
      try {
        Vibration.vibrate(8);
      } catch {
        // Ignore unsupported haptics
      }
    }
    setHideBalance(prev => !prev);
  };

  const handleWithdrawSubmit = () => {
    if (isRestricted) {
      trimlyAlert(
        'Withdrawals Restricted',
        wallet?.withdrawal_restriction_reason || 'Contact Trimmly Support for assistance.'
      );
      return;
    }
    const parsedRupees = Number(withdrawRupees.trim());
    const amountPaise = Number.isFinite(parsedRupees) ? Math.round(parsedRupees * 100) : 0;
    const todayIso = new Date().toISOString().slice(0, 10);
    const todayCount = settlements.filter(s => s.created_at.slice(0, 10) === todayIso).length;

    const check = validateOwnerSettlementRequest({
      availablePaise: available,
      requestedPaise: amountPaise,
      minSettlementPaise: DEFAULT_PLATFORM_PAYMENT_CONTROLS.minSettlementPaise,
      maxWithdrawalPaise: DEFAULT_PLATFORM_PAYMENT_CONTROLS.maxWithdrawalPaise,
      withdrawalsToday: todayCount,
      maxWithdrawalsPerDay: DEFAULT_PLATFORM_PAYMENT_CONTROLS.maxWithdrawalsPerDay,
      merchantStatus,
      manualRequestsEnabled: DEFAULT_PLATFORM_PAYMENT_CONTROLS.manualWithdrawalRequestsEnabled
    });

    if (!check.allowed) {
      trimlyAlert('Withdrawal Unavailable', check.error || 'Check amount and bank status.');
      return;
    }

    showConfirmDialog({
      title: 'Confirm Withdrawal',
      message: `Withdraw ${formatCurrencyINR(amountPaise, 2)} to bank account ending in •••• ${merchant?.bank_last4 || 'XXXX'}? Expected settlement: T+1 to T+3 business days after verification.`,
      confirmLabel: 'Confirm Withdrawal',
      cancelLabel: 'Cancel',
      onConfirm: async () => {
        setSubmittingWithdraw(true);
        try {
          const idem = `wd-${activeShop.id}-${Date.now()}`;
          await submitOwnerSettlementRequest(activeShop.id, amountPaise, idem);
          setWithdrawRupees('');
          trimlyAlert('Withdrawal Submitted', 'Your request is now processing.');
          await loadWallet();
          setViewTab('transactions');
        } catch (err) {
          trimlyAlert(
            'Withdrawal Failed',
            err instanceof Error ? err.message : 'Please try again.'
          );
        } finally {
          setSubmittingWithdraw(false);
        }
      }
    });
  };

  const handleExportCsv = async () => {
    try {
      const csv = buildOwnerStatementCsv(filteredLedger);
      await Share.share({
        title: `${activeShop.name} Wallet Statement`,
        message: csv
      });
    } catch {
      // User dismissed share
    }
  };

  const handleSaveBank = () => {
    showConfirmDialog({
      title: 'Update Settlement Bank?',
      message:
        'Updating settlement details sets your bank status to Verification Pending until Razorpay Route KYC confirms the account.',
      confirmLabel: 'Save & Request Verification',
      cancelLabel: 'Cancel',
      onConfirm: async () => {
        setSavingBank(true);
        try {
          await updateOwnerBankAccountDisplay({
            shopId: activeShop.id,
            accountHolderName: holderName,
            bankName,
            bankLast4: last4,
            ifscMasked: ifsc,
            settlementSchedule: schedule
          });
          trimlyAlert('Saved', 'Bank account updated. Status is now Verification Pending.');
          await loadWallet();
        } catch (err) {
          trimlyAlert('Could Not Save', err instanceof Error ? err.message : 'Check bank fields.');
        } finally {
          setSavingBank(false);
        }
      }
    });
  };

  return (
    <Screen
      scroll
      refreshing={loading}
      onRefresh={() => void loadWallet()}
      bottomPadding={tabBarHeight + 28}
      edges={['left', 'right']}
    >
      {/* Top Header */}
      <View style={styles.topHeader}>
        <Pressable onPress={onBack} hitSlop={8} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <AppText variant="heading" weight="800">
            Trimmly Business Wallet
          </AppText>
          <AppText variant="micro" color="secondary">
            {activeShop.name} · {walletId}
          </AppText>
        </View>
      </View>

      {/* Multi-Salon Switcher */}
      {shops.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.salonSwitchRow}
        >
          {shops.map(s => {
            const selected = s.id === activeShop.id;
            return (
              <TouchableOpacity
                key={s.id}
                onPress={() => onSelectShop(s.id)}
                style={[
                  styles.salonChip,
                  {
                    backgroundColor: selected ? theme.colors.accent : theme.colors.surface,
                    borderColor: selected ? theme.colors.accent : theme.colors.border
                  }
                ]}
              >
                <AppText
                  variant="micro"
                  weight="700"
                  style={{ color: selected ? '#21130D' : theme.colors.text }}
                >
                  {s.name}
                </AppText>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadWallet()} /> : null}

      {/* Hero Chocolate & Gold Wallet Card */}
      <View style={styles.heroCard}>
        <TrimlyLogo variant="watermark" size={140} opacity={0.1} style={styles.watermark} />
        <View style={styles.heroTopRow}>
          <View style={styles.brandRow}>
            <TrimlyLogo
              variant="transparent"
              size={26}
              accessibilityLabel="Trimmly Business Wallet"
            />
            <View>
              <AppText variant="subheading" weight="800" style={{ color: '#FFF8EF' }}>
                Trimmly Business Wallet
              </AppText>
              <AppText variant="micro" style={{ color: '#D8C8BD' }}>
                {activeShop.name} · {walletId}
              </AppText>
            </View>
          </View>
          <TouchableOpacity
            onPress={handleTogglePrivacy}
            hitSlop={8}
            accessibilityLabel="Toggle balance visibility"
          >
            <Ionicons
              name={hideBalance ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color="#E4BA68"
            />
          </TouchableOpacity>
        </View>

        <View style={styles.heroBalanceBlock}>
          <AppText variant="micro" weight="700" style={{ color: '#E4BA68', letterSpacing: 0.8 }}>
            AVAILABLE BALANCE
          </AppText>
          <ChangeHighlight changeKey={available}>
            <AppText
              variant="display"
              weight="800"
              style={{ color: '#FFF8EF', fontSize: 32, lineHeight: 38 }}
            >
              {displayMoney(available)}
            </AppText>
          </ChangeHighlight>
          <View style={styles.heroMetaRow}>
            <View style={styles.bankBadge}>
              <Ionicons
                name={isVerifiedBank ? 'shield-checkmark-outline' : 'time-outline'}
                size={12}
                color={isVerifiedBank ? '#70CF91' : '#FFD180'}
              />
              <AppText
                variant="micro"
                weight="700"
                style={{ color: isVerifiedBank ? '#70CF91' : '#FFD180' }}
              >
                {merchantStatus.replace(/_/g, ' ').toUpperCase()}
              </AppText>
            </View>
            {lastUpdated ? (
              <AppText variant="micro" style={{ color: '#D8C8BD' }}>
                Updated {lastUpdated}
              </AppText>
            ) : null}
          </View>
        </View>

        <View style={styles.heroActionsRow}>
          <TouchableOpacity
            style={styles.heroPrimaryBtn}
            onPress={() => setViewTab('withdraw')}
            activeOpacity={0.85}
          >
            <Ionicons name="arrow-up-circle-outline" size={16} color="#21130D" />
            <AppText variant="caption" weight="800" style={{ color: '#21130D' }}>
              Withdraw Money
            </AppText>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.heroSecondaryBtn}
            onPress={() => setViewTab('transactions')}
            activeOpacity={0.85}
          >
            <Ionicons name="receipt-outline" size={16} color="#E4BA68" />
            <AppText variant="caption" weight="800" style={{ color: '#E4BA68' }}>
              Transaction History
            </AppText>
          </TouchableOpacity>
        </View>
      </View>

      {isRestricted ? (
        <Card
          style={{
            borderColor: theme.colors.status.danger.border,
            backgroundColor: theme.colors.status.danger.bg,
            marginBottom: 12
          }}
        >
          <AppText variant="caption" weight="700" color="danger">
            Withdrawals restricted:{' '}
            {wallet?.withdrawal_restriction_reason || 'Contact Trimmly Admin.'}
          </AppText>
        </Card>
      ) : null}

      {/* Navigation Tabs */}
      <View style={styles.tabWrap}>
        <SegmentedControl
          options={[
            { key: 'overview', label: 'Overview' },
            { key: 'withdraw', label: 'Withdraw' },
            { key: 'transactions', label: 'History' },
            { key: 'bank', label: 'Bank' },
            { key: 'analytics', label: 'Analytics' }
          ]}
          value={viewTab}
          onChange={setViewTab}
        />
      </View>

      {viewTab === 'overview' ? (
        <View style={styles.sectionGap}>
          <View style={styles.grid}>
            {[
              { label: 'Pending Earnings', val: pending, tone: 'warning' as const },
              { label: "Today's Earnings", val: todayEarnings, tone: 'success' as const },
              { label: "This Month's Earnings", val: monthEarnings, tone: 'success' as const },
              { label: 'Processing Withdrawals', val: processing, tone: 'primary' as const },
              { label: 'Total Withdrawn', val: settled, tone: 'primary' as const },
              { label: 'Refund Deductions', val: refunds, tone: 'danger' as const }
            ].map(tile => (
              <View
                key={tile.label}
                style={[
                  styles.tile,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
                ]}
              >
                <AppText variant="micro" color="secondary" weight="700">
                  {tile.label}
                </AppText>
                <AppText variant="subheading" weight="800" color={tile.tone}>
                  {displayMoney(tile.val)}
                </AppText>
              </View>
            ))}
          </View>

          <Card>
            <View style={styles.rowBetween}>
              <AppText variant="caption" color="secondary">
                On-Hold (Disputes / Verification)
              </AppText>
              <AppText variant="caption" weight="800">
                {displayMoney(onHold)}
              </AppText>
            </View>
            <View style={[styles.rowBetween, { marginTop: 6 }]}>
              <AppText variant="caption" color="secondary">
                Direct Salon Collections (info only)
              </AppText>
              <AppText variant="caption" weight="800">
                {displayMoney(salonCollections)}
              </AppText>
            </View>
            {combined && combined.salonCount > 1 ? (
              <View
                style={[
                  styles.rowBetween,
                  {
                    marginTop: 8,
                    paddingTop: 8,
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: theme.colors.border
                  }
                ]}
              >
                <AppText variant="caption" weight="700" color="accent">
                  Combined ({combined.salonCount} salons)
                </AppText>
                <AppText variant="caption" weight="800">
                  Avail {formatCompactRupees(combined.availablePaise)} · Pend{' '}
                  {formatCompactRupees(combined.pendingPaise)}
                </AppText>
              </View>
            ) : null}
          </Card>
        </View>
      ) : null}

      {viewTab === 'withdraw' ? (
        <Card style={styles.sectionGap}>
          <AppText variant="subheading" weight="800">
            Withdraw Money
          </AppText>
          <AppText variant="caption" color="secondary">
            Available: {formatCurrencyINR(available, 2)} · Min{' '}
            {formatCompactRupees(DEFAULT_PLATFORM_PAYMENT_CONTROLS.minSettlementPaise)} · Max{' '}
            {formatCompactRupees(DEFAULT_PLATFORM_PAYMENT_CONTROLS.maxWithdrawalPaise)}
          </AppText>
          <AppText variant="caption" color="secondary">
            Destination: {merchant?.bank_name || 'Bank account'}{' '}
            {formatMaskedBankAccount(merchant?.bank_last4)}
          </AppText>
          <Input
            label="Withdrawal Amount (₹)"
            value={withdrawRupees}
            onChangeText={setWithdrawRupees}
            keyboardType="decimal-pad"
            placeholder="500"
          />
          <Button
            label={`Withdraw Full Balance (${formatCompactRupees(available)})`}
            variant="outline"
            size="sm"
            disabled={available <= 0}
            onPress={() => setWithdrawRupees((available / 100).toFixed(2))}
          />
          <AppText variant="micro" color="muted">
            Estimated settlement: T+1 to T+3 business days after verification. Pending earnings and
            direct salon cash cannot be withdrawn.
          </AppText>
          <HoldToConfirmButton
            label={submittingWithdraw ? 'Submitting...' : 'Hold to Confirm Withdrawal'}
            holdingLabel="Keep holding to submit..."
            disabled={submittingWithdraw || !isVerifiedBank || isRestricted || available <= 0}
            onConfirm={handleWithdrawSubmit}
          />
          <ExpandableSection
            title="Bank Security & Settlement Rules"
            subtitle="Tap to view payout timelines and verification details"
          >
            <AppText variant="caption" color="secondary">
              • Full account numbers are never stored in Trimmly.{'\n'}• Withdrawals require a
              verified bank account (Razorpay Route KYC).{'\n'}• Direct salon collections are
              excluded from withdrawable online balance.
            </AppText>
          </ExpandableSection>
        </Card>
      ) : null}

      {viewTab === 'transactions' ? (
        <View style={styles.sectionGap}>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search reference, booking, or description..."
            placeholderTextColor={theme.colors.textMuted}
            style={[
              styles.searchInput,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                color: theme.colors.text
              }
            ]}
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {LEDGER_TABS.map(t => {
              const active = ledgerFilter === t.key;
              return (
                <TouchableOpacity
                  key={t.key}
                  onPress={() => setLedgerFilter(t.key)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active ? theme.colors.accent : theme.colors.surface,
                      borderColor: active ? theme.colors.accent : theme.colors.border
                    }
                  ]}
                >
                  <AppText
                    variant="micro"
                    weight="700"
                    style={{ color: active ? '#21130D' : theme.colors.text }}
                  >
                    {t.label}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <Button
            label="Download CSV Statement"
            variant="outline"
            size="sm"
            icon="download-outline"
            onPress={() => void handleExportCsv()}
          />

          {filteredLedger.length === 0 ? (
            <Card>
              <AppText variant="caption" color="secondary">
                No wallet transactions match this filter yet.
              </AppText>
            </Card>
          ) : (
            filteredLedger.map(e => (
              <Card key={e.id} padding={12} style={{ gap: 4 }}>
                <View style={styles.rowBetween}>
                  <AppText variant="caption" weight="800" style={{ flex: 1 }}>
                    {e.description}
                  </AppText>
                  <AppText
                    variant="caption"
                    weight="800"
                    style={{ color: ENTRY_TONE_COLOR[e.entry_type] ?? theme.colors.text }}
                  >
                    {formatCurrencyINR(e.amount_paise, 2)}
                  </AppText>
                </View>
                <AppText variant="micro" color="secondary">
                  {e.entry_type.replace(/_/g, ' ')} ·{' '}
                  {new Date(e.created_at).toLocaleString('en-IN')}
                </AppText>
                {e.provider_reference ? (
                  <AppText variant="micro" color="muted">
                    Ref: {e.provider_reference}
                  </AppText>
                ) : null}
              </Card>
            ))
          )}
        </View>
      ) : null}

      {viewTab === 'bank' ? (
        <Card style={styles.sectionGap}>
          <View style={styles.rowBetween}>
            <AppText variant="subheading" weight="800">
              Bank Account & Onboarding
            </AppText>
            <StatusPill
              label={merchantStatus.replace(/_/g, ' ').toUpperCase()}
              tone={isVerifiedBank ? 'success' : 'warning'}
            />
          </View>
          <Input
            label="Account Holder Name"
            value={holderName}
            onChangeText={setHolderName}
            placeholder="Salon Legal Name"
          />
          <Input
            label="Bank Name"
            value={bankName}
            onChangeText={setBankName}
            placeholder="e.g. HDFC Bank"
          />
          <Input
            label="Last 4 Digits Only"
            value={last4}
            onChangeText={setLast4}
            maxLength={4}
            keyboardType="number-pad"
            placeholder="1234"
          />
          <Input
            label="IFSC (Masked OK)"
            value={ifsc}
            onChangeText={setIfsc}
            autoCapitalize="characters"
            placeholder="HDFC0XXXXXX"
          />
          <AppText variant="micro" color="muted">
            Full sensitive bank account numbers are never stored in Trimmly. Verified onboarding is
            handled through Razorpay Route once enabled.
          </AppText>
          <Button
            label={savingBank ? 'Saving...' : 'Update Bank Account'}
            loading={savingBank}
            disabled={savingBank}
            onPress={handleSaveBank}
            fullWidth
          />
        </Card>
      ) : null}

      {viewTab === 'analytics' ? (
        <Card style={styles.sectionGap}>
          <AppText variant="subheading" weight="800">
            Owner Earnings Analytics
          </AppText>
          <AppText variant="micro" color="secondary">
            Trimmly customer convenience fees are strictly excluded from salon service revenue.
          </AppText>
          {[
            {
              label: 'Online Service Earnings (Settled + Available)',
              val: settled + available + processing,
              color: '#2E7D32'
            },
            { label: 'Pending Online Earnings', val: pending, color: '#E4BA68' },
            {
              label: 'Direct Salon Collections (Cash/UPI)',
              val: salonCollections,
              color: '#6B7280'
            },
            { label: 'Refund Deductions', val: refunds, color: '#DC2626' }
          ].map(row => {
            const max = Math.max(
              1,
              settled + available + processing,
              pending,
              salonCollections,
              refunds
            );
            const pct = Math.round((row.val / max) * 100);
            return (
              <View key={row.label} style={{ gap: 4 }}>
                <View style={styles.rowBetween}>
                  <AppText variant="caption" color="secondary">
                    {row.label}
                  </AppText>
                  <AppText variant="caption" weight="800">
                    {formatCompactRupees(row.val)}
                  </AppText>
                </View>
                <View style={[styles.barTrack, { backgroundColor: theme.colors.surfaceMuted }]}>
                  <View
                    style={[styles.barFill, { width: `${pct}%`, backgroundColor: row.color }]}
                  />
                </View>
              </View>
            );
          })}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  backBtn: { padding: 4 },
  salonSwitchRow: { gap: 8, paddingBottom: 12 },
  salonChip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  heroCard: {
    backgroundColor: '#3B2118',
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: '#E4BA68',
    padding: 18,
    marginBottom: 14,
    overflow: 'hidden',
    gap: 14
  },
  watermark: { position: 'absolute', right: -18, bottom: -18 },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  heroBalanceBlock: { gap: 4 },
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4
  },
  bankBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3
  },
  heroActionsRow: { flexDirection: 'row', gap: 10 },
  heroPrimaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#E4BA68',
    borderRadius: 12,
    paddingVertical: 10
  },
  heroSecondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#241914',
    borderWidth: 1,
    borderColor: '#E4BA68',
    borderRadius: 12,
    paddingVertical: 10
  },
  tabWrap: { marginBottom: 14 },
  sectionGap: { gap: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, flexBasis: '47%', borderRadius: 14, borderWidth: 1, padding: 12, gap: 4 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  searchInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 13
  },
  filterRow: { gap: 8, paddingVertical: 2 },
  filterChip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  barTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 4 }
});
