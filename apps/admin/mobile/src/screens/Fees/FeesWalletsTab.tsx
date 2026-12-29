import { useResponsiveLayout } from '@quickcut/ui';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Switch, TextInput, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type AdminWalletSummary,
  computeWalletAnalytics,
  formatCurrencyINR,
  formatShopLocalDateTime,
  getAdminWalletCapabilities,
  getAvailableWalletBalancePaise,
  type Language,
  logSafeDiagnostic,
  sanitizeDiagnosticText,
  type WalletLedgerEntry,
  type WalletOperatingMode
} from '@quickcut/shared';
import {
  AppText,
  Button,
  ErrorBanner,
  LoadingSkeleton,
  SectionCard,
  showConfirmDialog,
  trimlyAlert
} from '@quickcut/ui';
import {
  type AdminWalletTransactionRow,
  searchAdminWalletTransactions
} from '../../services/adminFeesService';
import {
  type AdminWalletSubListsResult,
  type CustomerWalletDirectoryItem,
  decideWalletAdjustmentRpc,
  fetchAdminWalletSubLists,
  fetchAdminWalletSummaryRpc,
  fetchCustomerWalletsDirectory,
  fetchWalletAnalyticsEntries,
  updateWalletSettingsRpc,
  type WalletAdjustmentRow,
  type WalletAuditRow,
  type WalletDisputeRow,
  type WalletReconciliationRow,
  type WalletRefundRow
} from '../../services/adminWalletService';
import { WalletCustomerDetailModal } from './WalletCustomerDetailModal';

type WalletSectionKey =
  | 'overview'
  | 'directory'
  | 'transactions'
  | 'refunds'
  | 'adjustments'
  | 'disputes'
  | 'gift_cards'
  | 'settings';

interface FeesWalletsTabProps {
  lang: Language;
  adminScope?: string | null;
}

export function FeesWalletsTab({ lang, adminScope = 'super_admin' }: FeesWalletsTabProps) {
  const layout = useResponsiveLayout();
  const tileSize = layout.tileStyle(3);
  const capabilities = useMemo(() => getAdminWalletCapabilities(adminScope), [adminScope]);

  const [section, setSection] = useState<WalletSectionKey>('overview');
  const [dateRangeDays, setDateRangeDays] = useState<1 | 7 | 30 | 90>(30);

  const [summary, setSummary] = useState<AdminWalletSummary | null>(null);
  const [analyticsEntries, setAnalyticsEntries] = useState<WalletLedgerEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [reconError, setReconError] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Directory state
  const [dirQuery, setDirQuery] = useState('');
  const [dirFilter, setDirFilter] = useState<'all' | 'active' | 'frozen' | 'zero' | 'positive'>(
    'all'
  );
  const [dirSort, setDirSort] = useState<'highest' | 'lowest' | 'recent'>('recent');
  const [wallets, setWallets] = useState<CustomerWalletDirectoryItem[]>([]);
  const [selectedWallet, setSelectedWallet] = useState<CustomerWalletDirectoryItem | null>(null);

  // Transactions & Sub-lists
  const [txnQuery, setTxnQuery] = useState('');
  const [transactions, setTransactions] = useState<AdminWalletTransactionRow[]>([]);
  const [refunds, setRefunds] = useState<WalletRefundRow[]>([]);
  const [adjustments, setAdjustments] = useState<WalletAdjustmentRow[]>([]);
  const [disputes, setDisputes] = useState<WalletDisputeRow[]>([]);
  const [audits, setAudits] = useState<WalletAuditRow[]>([]);
  const [reconciliations, setReconciliations] = useState<WalletReconciliationRow[]>([]);

  // Settings draft (Super Admin)
  const [draftMode, setDraftMode] = useState<WalletOperatingMode>('free');
  const [draftRechargeEnabled, setDraftRechargeEnabled] = useState(false);
  const [draftGiftCardsEnabled, setDraftGiftCardsEnabled] = useState(false);
  const [draftReferralEnabled, setDraftReferralEnabled] = useState(false);
  const [draftMinTopupRupees, setDraftMinTopupRupees] = useState('50');
  const [draftMaxTopupRupees, setDraftMaxTopupRupees] = useState('1000');
  const [savingSettings, setSavingSettings] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    setSummaryError(null);
    setAnalyticsError(null);
    setReconError(null);

    const safeFail = (operation: string, reason: unknown): string => {
      const sanitized = sanitizeDiagnosticText(reason);
      logSafeDiagnostic({ operation, sanitizedMessage: sanitized });
      return 'Unable to load wallet information. Please try again.';
    };

    try {
      const [sumRes, entriesRes, dirRes, txnsRes, subsRes] = await Promise.allSettled([
        fetchAdminWalletSummaryRpc(),
        fetchWalletAnalyticsEntries(dateRangeDays),
        capabilities.canViewDirectory
          ? fetchCustomerWalletsDirectory({
              query: dirQuery,
              filter: dirFilter,
              sort: dirSort,
              limit: 25
            })
          : Promise.resolve([]),
        capabilities.canViewTransactions
          ? searchAdminWalletTransactions(txnQuery, 30)
          : Promise.resolve([]),
        capabilities.canViewTransactions || capabilities.canViewAudit
          ? fetchAdminWalletSubLists()
          : Promise.resolve<AdminWalletSubListsResult>({
              refunds: [],
              adjustments: [],
              disputes: [],
              audits: [],
              reconciliations: [],
              errors: {}
            })
      ]);

      let topError: string | null = null;

      if (sumRes.status === 'fulfilled') {
        const sum = sumRes.value;
        setSummary(sum);
        if (sum.settings) {
          setDraftMode(sum.settings.operating_mode);
          setDraftRechargeEnabled(sum.settings.recharge_enabled);
          setDraftGiftCardsEnabled(sum.settings.gift_cards_enabled);
          setDraftReferralEnabled(sum.settings.referral_rewards_enabled);
          setDraftMinTopupRupees(String(Math.round(sum.settings.min_topup_paise / 100)));
          setDraftMaxTopupRupees(String(Math.round(sum.settings.max_topup_paise / 100)));
        }
      } else {
        setSummary(null);
        const msg = safeFail('admin_wallet.summary', sumRes.reason);
        setSummaryError(msg);
        topError = msg;
      }

      if (entriesRes.status === 'fulfilled') {
        setAnalyticsEntries(entriesRes.value);
      } else {
        setAnalyticsEntries([]);
        setAnalyticsError(safeFail('admin_wallet.analytics', entriesRes.reason));
      }

      if (dirRes.status === 'fulfilled') {
        setWallets(dirRes.value);
      } else {
        setWallets([]);
        const msg = safeFail('admin_wallet.directory', dirRes.reason);
        if (!topError) topError = msg;
      }

      if (txnsRes.status === 'fulfilled') {
        setTransactions(txnsRes.value);
      } else {
        setTransactions([]);
        const msg = safeFail('admin_wallet.transactions', txnsRes.reason);
        if (!topError) topError = msg;
      }

      if (subsRes.status === 'fulfilled') {
        const subs = subsRes.value;
        setRefunds(subs.refunds);
        setAdjustments(subs.adjustments);
        setDisputes(subs.disputes);
        setAudits(subs.audits);
        setReconciliations(subs.reconciliations);
        if (subs.errors.reconciliations) {
          setReconError(safeFail('admin_wallet.reconciliation', subs.errors.reconciliations));
        }
      } else {
        const msg = safeFail('admin_wallet.sublists', subsRes.reason);
        setReconError(msg);
        if (!topError) topError = msg;
      }

      setErrorMsg(topError);
    } finally {
      setLoading(false);
    }
  }, [
    capabilities.canViewAudit,
    capabilities.canViewDirectory,
    capabilities.canViewTransactions,
    dateRangeDays,
    dirFilter,
    dirQuery,
    dirSort,
    txnQuery
  ]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const analytics = useMemo(() => computeWalletAnalytics(analyticsEntries), [analyticsEntries]);

  const availableSections = useMemo(() => {
    const list: Array<{ key: WalletSectionKey; label: string }> = [
      { key: 'overview', label: 'Overview' }
    ];
    if (capabilities.canViewDirectory) list.push({ key: 'directory', label: 'Wallets' });
    if (capabilities.canViewTransactions) list.push({ key: 'transactions', label: 'Transactions' });
    if (capabilities.canReviewRefunds) list.push({ key: 'refunds', label: 'Refunds' });
    if (capabilities.canRequestAdjustment || capabilities.canApproveAdjustment) {
      list.push({ key: 'adjustments', label: 'Adjustments' });
    }
    if (capabilities.canRaiseDispute) list.push({ key: 'disputes', label: 'Disputes' });
    if (capabilities.canManageGiftCards) list.push({ key: 'gift_cards', label: 'Gift Cards' });
    if (capabilities.canManageSettings) list.push({ key: 'settings', label: 'Settings' });
    return list;
  }, [capabilities]);

  if (!capabilities.canViewOverview && !capabilities.canViewTransactions) {
    return (
      <SectionCard
        title="Wallet Access Restricted"
        subtitle="Your admin role does not include customer wallet financial permissions."
      >
        <AppText variant="caption" color="secondary">
          Contact a Super Admin if you require Finance or Support wallet access.
        </AppText>
      </SectionCard>
    );
  }

  const handleSaveSettings = () => {
    showConfirmDialog({
      title: 'Update Wallet Settings',
      message: `Apply Operating Mode (${draftMode.toUpperCase()}) and wallet configuration? Historical transactions remain unchanged.`,
      confirmLabel: 'Apply Settings',
      onConfirm: async () => {
        setSavingSettings(true);
        try {
          await updateWalletSettingsRpc({
            operating_mode: draftMode,
            recharge_enabled: draftMode === 'free' ? false : draftRechargeEnabled,
            gift_cards_enabled: draftGiftCardsEnabled,
            referral_rewards_enabled: draftReferralEnabled,
            min_topup_paise: Math.max(1000, Math.round((Number(draftMinTopupRupees) || 50) * 100)),
            max_topup_paise: Math.max(5000, Math.round((Number(draftMaxTopupRupees) || 1000) * 100))
          });
          trimlyAlert('Saved', 'Wallet settings updated and logged.');
          void loadAll();
        } catch (err) {
          trimlyAlert('Error', err instanceof Error ? err.message : 'Could not update settings.');
        } finally {
          setSavingSettings(false);
        }
      }
    });
  };

  const handleAdjustmentDecision = (
    adj: WalletAdjustmentRow,
    decision: 'approved' | 'rejected'
  ) => {
    showConfirmDialog({
      title: decision === 'approved' ? 'Approve Adjustment' : 'Reject Adjustment',
      message: `${decision === 'approved' ? 'Approve' : 'Reject'} ${adj.direction.toUpperCase()} adjustment of ${formatCurrencyINR(adj.amount_paise, 2)}?`,
      confirmLabel: decision === 'approved' ? 'Approve' : 'Reject',
      destructive: decision === 'rejected',
      onConfirm: async () => {
        try {
          await decideWalletAdjustmentRpc(adj.id, decision);
          void loadAll();
        } catch (err) {
          trimlyAlert(
            'Blocked',
            err instanceof Error ? err.message : 'Could not process decision.'
          );
        }
      }
    });
  };

  const totalCustomerFundsPaise = summary
    ? summary.total_cash_outstanding_paise + summary.total_credits_outstanding_paise
    : 0;

  return (
    <View style={styles.container}>
      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadAll()} /> : null}

      {/* Compact Horizontal Sub-Section Pills */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.subNavRow}
      >
        {availableSections.map(item => {
          const active = section === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              style={[styles.subNavPill, active ? styles.subNavPillActive : null]}
              onPress={() => setSection(item.key)}
            >
              <AppText
                variant="caption"
                weight="700"
                style={{ color: active ? '#FFFFFF' : '#3B2115' }}
              >
                {item.label}
              </AppText>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* SECTION 1: WALLET OVERVIEW & ANALYTICS */}
      {section === 'overview' ? (
        <View style={styles.sectionStack}>
          {/* Date Filter */}
          <View style={styles.dateRow}>
            {([1, 7, 30, 90] as const).map(d => (
              <TouchableOpacity
                key={d}
                style={[styles.dateChip, dateRangeDays === d ? styles.dateChipActive : null]}
                onPress={() => setDateRangeDays(d)}
              >
                <AppText
                  variant="micro"
                  weight="700"
                  style={{ color: dateRangeDays === d ? '#FFFFFF' : '#3B2115' }}
                >
                  {d === 1 ? 'Today' : `${d}d`}
                </AppText>
              </TouchableOpacity>
            ))}
          </View>

          {/* Primary Dark Brown & Gold Card */}
          <View style={styles.heroCard}>
            <View style={styles.heroTop}>
              <AppText variant="caption" weight="800" style={styles.heroTitle}>
                TOTAL CUSTOMER WALLET FUNDS
              </AppText>
              {summary?.settings ? (
                <View style={styles.modeTag}>
                  <AppText variant="micro" weight="800" style={{ color: '#3B2115' }}>
                    {summary.settings.operating_mode.toUpperCase()} MODE
                  </AppText>
                </View>
              ) : null}
            </View>

            {loading && !summary ? (
              <LoadingSkeleton lines={2} height={22} />
            ) : summaryError || !summary ? (
              <View style={{ gap: 8, paddingVertical: 8 }}>
                <AppText variant="body" weight="700" style={{ color: '#FFFFFF' }}>
                  Unable to load wallet information. Please try again.
                </AppText>
                <Button
                  label="Retry"
                  variant="outline"
                  size="sm"
                  onPress={() => void loadAll()}
                  style={{ alignSelf: 'flex-start' }}
                />
              </View>
            ) : (
              <>
                <AppText variant="display" weight="800" style={{ color: '#FFFFFF' }}>
                  {formatCurrencyINR(totalCustomerFundsPaise, 2)}
                </AppText>
                <View style={styles.heroBreakdown}>
                  <View>
                    <AppText variant="micro" style={{ color: '#DCCCB8' }}>
                      Cash Outstanding
                    </AppText>
                    <AppText variant="body" weight="800" style={{ color: '#FFFFFF' }}>
                      {formatCurrencyINR(summary.total_cash_outstanding_paise, 2)}
                    </AppText>
                  </View>
                  <View>
                    <AppText variant="micro" style={{ color: '#DCCCB8' }}>
                      Promo Credits
                    </AppText>
                    <AppText variant="body" weight="800" style={{ color: '#C9A968' }}>
                      {formatCurrencyINR(summary.total_credits_outstanding_paise, 2)}
                    </AppText>
                  </View>
                  <View>
                    <AppText variant="micro" style={{ color: '#DCCCB8' }}>
                      Gift Card Liability
                    </AppText>
                    <AppText variant="body" weight="800" style={{ color: '#FFFFFF' }}>
                      {formatCurrencyINR(summary.total_gift_card_liability_paise, 2)}
                    </AppText>
                  </View>
                </View>
              </>
            )}
          </View>

          {/* 2-Column Tappable Secondary Metric Cards */}
          {summary ? (
            <View style={styles.metricsGrid}>
              <TouchableOpacity
                style={[styles.metricTile, tileSize]}
                onPress={() => capabilities.canViewDirectory && setSection('directory')}
              >
                <AppText variant="micro" color="secondary">
                  Total Wallets
                </AppText>
                <AppText variant="subheading" weight="800">
                  {summary.total_wallets}
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.metricTile, tileSize]}
                onPress={() => capabilities.canViewTransactions && setSection('transactions')}
              >
                <AppText variant="micro" color="secondary">
                  Wallet Recharges
                </AppText>
                <AppText variant="subheading" weight="800">
                  {formatCurrencyINR(summary.verified_recharges_paise, 2)}
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.metricTile, tileSize]}
                onPress={() => capabilities.canViewTransactions && setSection('transactions')}
              >
                <AppText variant="micro" color="secondary">
                  Wallet Fee Payments
                </AppText>
                <AppText variant="subheading" weight="800">
                  {formatCurrencyINR(summary.wallet_fee_deductions_paise, 2)}
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.metricTile, tileSize]}
                onPress={() => capabilities.canReviewRefunds && setSection('refunds')}
              >
                <AppText variant="micro" color="secondary">
                  Completed Refunds
                </AppText>
                <AppText variant="subheading" weight="800">
                  {formatCurrencyINR(summary.wallet_refunds_paise, 2)}
                </AppText>
              </TouchableOpacity>
              <View style={[styles.metricTile, tileSize]}>
                <AppText variant="micro" color="secondary">
                  Pending Top-ups
                </AppText>
                <AppText variant="subheading" weight="800">
                  {summary.pending_topups_count}
                </AppText>
              </View>
              <View style={[styles.metricTile, tileSize]}>
                <AppText variant="micro" color="secondary">
                  Failed Top-ups
                </AppText>
                <AppText variant="subheading" weight="800">
                  {summary.failed_topups_count}
                </AppText>
              </View>
            </View>
          ) : null}

          {/* Compact Wallet Analytics */}
          <SectionCard
            title="Wallet Analytics"
            subtitle="Customer deposits kept strictly separate from earned convenience fees"
          >
            {loading && analyticsEntries.length === 0 && !analyticsError ? (
              <LoadingSkeleton lines={2} />
            ) : analyticsError ? (
              <ErrorBanner message={analyticsError} onRetry={() => void loadAll()} />
            ) : (
              <View style={styles.analyticsGrid}>
                <View style={styles.analyticsRow}>
                  <AppText variant="caption" color="secondary" style={styles.analyticsLabel}>
                    Daily / Weekly / Monthly Recharges
                  </AppText>
                  <AppText variant="caption" weight="700" style={styles.analyticsValue}>
                    {formatCurrencyINR(analytics.dailyRechargePaise)} /{' '}
                    {formatCurrencyINR(analytics.weeklyRechargePaise)} /{' '}
                    {formatCurrencyINR(analytics.monthlyRechargePaise)}
                  </AppText>
                </View>
                <View style={styles.analyticsRow}>
                  <AppText variant="caption" color="secondary" style={styles.analyticsLabel}>
                    Wallet Fee Usage / Promo Credit Usage
                  </AppText>
                  <AppText variant="caption" weight="700" style={styles.analyticsValue}>
                    {formatCurrencyINR(analytics.walletFeeUsagePaise)} /{' '}
                    {formatCurrencyINR(analytics.promoCreditUsagePaise)}
                  </AppText>
                </View>
                <View style={styles.analyticsRow}>
                  <AppText variant="caption" color="secondary" style={styles.analyticsLabel}>
                    Success / Failure Rate
                  </AppText>
                  <AppText variant="caption" weight="700" style={styles.analyticsValue}>
                    {analytics.successRatePct}% / {analytics.failureRatePct}%
                  </AppText>
                </View>
              </View>
            )}
          </SectionCard>

          {/* Reconciliation Summary */}
          {capabilities.canRunReconciliation ? (
            <SectionCard
              title="Reconciliation Watch"
              subtitle="Verified payments, duplicate refs & ledger mismatches"
            >
              {loading && reconciliations.length === 0 && !reconError ? (
                <LoadingSkeleton lines={1} />
              ) : reconError ? (
                <ErrorBanner message={reconError} onRetry={() => void loadAll()} />
              ) : reconciliations.length === 0 ? (
                <AppText variant="caption" color="secondary">
                  No open reconciliation discrepancies detected.
                </AppText>
              ) : (
                reconciliations.slice(0, 5).map(rec => (
                  <View key={rec.id} style={styles.listRow}>
                    <AppText variant="caption" weight="700">
                      {rec.issue_type.replace(/_/g, ' ')}
                    </AppText>
                    <AppText variant="micro" color="secondary">
                      Expected {formatCurrencyINR(rec.expected_paise, 2)} vs Actual{' '}
                      {formatCurrencyINR(rec.actual_paise, 2)} • {rec.status.toUpperCase()}
                    </AppText>
                  </View>
                ))
              )}
            </SectionCard>
          ) : null}
        </View>
      ) : null}

      {/* SECTION 2: CUSTOMER WALLET DIRECTORY */}
      {section === 'directory' ? (
        <SectionCard
          title="Customer Wallet Directory"
          subtitle="Search by Customer name, QC ID, Wallet ID, or phone"
        >
          <View style={styles.searchRow}>
            <TextInput
              value={dirQuery}
              onChangeText={setDirQuery}
              placeholder="Search name, QC-..., wallet ID, phone"
              style={styles.searchInput}
              onSubmitEditing={() => void loadAll()}
            />
            <TouchableOpacity style={styles.searchBtn} onPress={() => void loadAll()}>
              <Ionicons name="search" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {(['all', 'active', 'frozen', 'zero', 'positive'] as const).map(f => (
              <TouchableOpacity
                key={f}
                style={[styles.filterPill, dirFilter === f ? styles.filterPillActive : null]}
                onPress={() => setDirFilter(f)}
              >
                <AppText
                  variant="micro"
                  weight="700"
                  style={{ color: dirFilter === f ? '#FFFFFF' : '#3B2115' }}
                >
                  {f.toUpperCase()}
                </AppText>
              </TouchableOpacity>
            ))}
            {(['recent', 'highest', 'lowest'] as const).map(s => (
              <TouchableOpacity
                key={s}
                style={[styles.filterPill, dirSort === s ? styles.filterPillActive : null]}
                onPress={() => setDirSort(s)}
              >
                <AppText
                  variant="micro"
                  weight="700"
                  style={{ color: dirSort === s ? '#FFFFFF' : '#684127' }}
                >
                  Sort: {s}
                </AppText>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {wallets.length === 0 ? (
            <AppText variant="caption" color="secondary">
              No matching customer wallets found.
            </AppText>
          ) : (
            wallets.map(item => (
              <TouchableOpacity
                key={item.id}
                style={styles.walletDirCard}
                onPress={() => setSelectedWallet(item)}
                activeOpacity={0.82}
              >
                <View style={styles.walletDirTop}>
                  <View style={styles.walletDirIdentity}>
                    <AppText variant="body" weight="800">
                      {item.customer_name}
                    </AppText>
                    <AppText variant="micro" color="secondary">
                      {item.customer_code || item.customer_id.slice(0, 8)}
                    </AppText>
                  </View>
                  <View
                    style={[
                      styles.statusBadge,
                      item.status === 'frozen' ? styles.statusFrozen : styles.statusActive
                    ]}
                  >
                    <AppText variant="micro" weight="800">
                      {item.status.toUpperCase()}
                    </AppText>
                  </View>
                </View>

                <View style={styles.walletDirBottom}>
                  <AppText variant="caption" color="secondary" style={styles.walletDirMeta}>
                    Cash {formatCurrencyINR(item.cash_paise)} • Credits{' '}
                    {formatCurrencyINR(item.credits_paise)}
                  </AppText>
                  <View style={styles.availRow}>
                    <AppText variant="caption" weight="800" style={styles.availAmount}>
                      {formatCurrencyINR(getAvailableWalletBalancePaise(item), 2)}
                    </AppText>
                    <Ionicons name="chevron-forward" size={16} color="#684127" />
                  </View>
                </View>
              </TouchableOpacity>
            ))
          )}
        </SectionCard>
      ) : null}

      {/* SECTION 3: TRANSACTIONS */}
      {section === 'transactions' ? (
        <SectionCard
          title="Wallet Transaction Directory"
          subtitle="Search by Customer ID, Transaction ID, Booking ID, or Payment Ref"
        >
          <View style={styles.searchRow}>
            <TextInput
              value={txnQuery}
              onChangeText={setTxnQuery}
              placeholder="Customer ID, Txn ID, Booking or Payment Ref"
              style={styles.searchInput}
              onSubmitEditing={() => void loadAll()}
            />
            <TouchableOpacity style={styles.searchBtn} onPress={() => void loadAll()}>
              <Ionicons name="search" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
          {transactions.length === 0 ? (
            <AppText variant="caption" color="secondary">
              No matching wallet transactions found.
            </AppText>
          ) : (
            transactions.map(t => (
              <View key={t.id} style={styles.listRow}>
                <View style={styles.rowHeader}>
                  <AppText variant="caption" weight="700" style={styles.rowTitle}>
                    {t.description} • {t.customer_code || t.full_name || t.customer_id.slice(0, 8)}
                  </AppText>
                  <AppText variant="caption" weight="800" style={styles.rowAmount}>
                    {t.direction === 'credit' ? '+' : '-'}
                    {formatCurrencyINR(t.amount_paise, 2)}
                  </AppText>
                </View>
                <AppText variant="micro" color="secondary">
                  {formatShopLocalDateTime(t.created_at, lang)} • {t.status.toUpperCase()} • Cash{' '}
                  {formatCurrencyINR(t.cash_component_paise)} / Credits{' '}
                  {formatCurrencyINR(t.credits_component_paise)}
                </AppText>
              </View>
            ))
          )}
        </SectionCard>
      ) : null}

      {/* SECTION 4: REFUNDS */}
      {section === 'refunds' ? (
        <SectionCard title="Refund Management" subtitle="Wallet-funded booking fee restorations">
          {refunds.length === 0 ? (
            <AppText variant="caption" color="secondary">
              No wallet refunds recorded yet.
            </AppText>
          ) : (
            refunds.map(r => (
              <View key={r.id} style={styles.listRow}>
                <View style={styles.rowHeader}>
                  <AppText variant="caption" weight="700" style={styles.rowTitle}>
                    {r.booking_type} • {r.reason}
                  </AppText>
                  <AppText variant="caption" weight="800" style={styles.rowAmount}>
                    {formatCurrencyINR(r.amount_paise, 2)}
                  </AppText>
                </View>
                <AppText variant="micro" color="secondary">
                  Cash {formatCurrencyINR(r.cash_restored_paise)} • Credits{' '}
                  {formatCurrencyINR(r.credits_restored_paise)} • {r.status.toUpperCase()}
                </AppText>
              </View>
            ))
          )}
        </SectionCard>
      ) : null}

      {/* SECTION 5: CONTROLLED ADJUSTMENTS (DUAL-CONTROL) */}
      {section === 'adjustments' ? (
        <SectionCard
          title="Financial Adjustments & Approvals"
          subtitle="Dual-control workflow: self-approval is strictly prohibited"
        >
          {adjustments.length === 0 ? (
            <AppText variant="caption" color="secondary">
              No adjustment requests found.
            </AppText>
          ) : (
            adjustments.map(adj => (
              <View key={adj.id} style={styles.listRow}>
                <View style={styles.rowHeader}>
                  <AppText variant="caption" weight="700" style={styles.rowTitle}>
                    {adj.direction.toUpperCase()} {formatCurrencyINR(adj.amount_paise, 2)}
                  </AppText>
                  <AppText variant="micro" weight="800" style={styles.rowAmount}>
                    {adj.status.toUpperCase()}
                  </AppText>
                </View>
                <AppText variant="micro" color="secondary">
                  Reason: {adj.reason} • Requested by {adj.requested_role}
                </AppText>
                {adj.status === 'pending' && capabilities.canApproveAdjustment ? (
                  <View style={styles.adjBtnRow}>
                    <Button
                      label="Approve"
                      size="sm"
                      onPress={() => handleAdjustmentDecision(adj, 'approved')}
                    />
                    <Button
                      label="Reject"
                      size="sm"
                      variant="outline"
                      onPress={() => handleAdjustmentDecision(adj, 'rejected')}
                    />
                  </View>
                ) : null}
              </View>
            ))
          )}
        </SectionCard>
      ) : null}

      {/* SECTION 6: DISPUTES */}
      {section === 'disputes' ? (
        <SectionCard title="Wallet Disputes" subtitle="Support & Finance escalated wallet disputes">
          {disputes.length === 0 ? (
            <AppText variant="caption" color="secondary">
              No wallet disputes open.
            </AppText>
          ) : (
            disputes.map(d => (
              <View key={d.id} style={styles.listRow}>
                <AppText variant="caption" weight="700">
                  {d.reason}
                </AppText>
                <AppText variant="micro" color="secondary">
                  Status: {d.status.toUpperCase()} • {formatShopLocalDateTime(d.created_at, lang)}
                </AppText>
              </View>
            ))
          )}
        </SectionCard>
      ) : null}

      {/* SECTION 7: GIFT CARDS */}
      {section === 'gift_cards' ? (
        <SectionCard
          title="Gift Card Administration"
          subtitle="Paid gift card liability kept separate from promotional credits"
        >
          <AppText variant="caption" color="secondary">
            Outstanding Gift Card Liability:{' '}
            {formatCurrencyINR(summary?.total_gift_card_liability_paise ?? 0, 2)}
          </AppText>
          <AppText variant="micro" color="secondary">
            Real-money gift card sales remain{' '}
            {summary?.settings?.gift_cards_enabled ? 'ENABLED' : 'DISABLED'} (configured in Wallet
            Settings).
          </AppText>
        </SectionCard>
      ) : null}

      {/* SECTION 8: WALLET SETTINGS & AUDIT (SUPER ADMIN ONLY) */}
      {section === 'settings' && capabilities.canManageSettings ? (
        <View style={styles.sectionStack}>
          <SectionCard
            title="Wallet Settings"
            subtitle="Changes are logged in audit history and never alter historical records"
          >
            <AppText variant="caption" weight="700">
              Operating Mode
            </AppText>
            <View style={styles.filterRow}>
              {(['free', 'sandbox', 'live'] as const).map(m => (
                <TouchableOpacity
                  key={m}
                  style={[styles.filterPill, draftMode === m ? styles.filterPillActive : null]}
                  onPress={() => setDraftMode(m)}
                >
                  <AppText
                    variant="micro"
                    weight="800"
                    style={{ color: draftMode === m ? '#FFFFFF' : '#3B2115' }}
                  >
                    {m.toUpperCase()}
                  </AppText>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.switchRow}>
              <AppText variant="caption">Wallet Recharge Enabled</AppText>
              <Switch
                value={draftRechargeEnabled}
                onValueChange={setDraftRechargeEnabled}
                disabled={draftMode === 'free'}
              />
            </View>
            <View style={styles.switchRow}>
              <AppText variant="caption">Gift Cards Enabled</AppText>
              <Switch value={draftGiftCardsEnabled} onValueChange={setDraftGiftCardsEnabled} />
            </View>
            <View style={styles.switchRow}>
              <AppText variant="caption">Referral Rewards Enabled</AppText>
              <Switch value={draftReferralEnabled} onValueChange={setDraftReferralEnabled} />
            </View>

            <View style={styles.inputPair}>
              <View style={{ flex: 1 }}>
                <AppText variant="micro" color="secondary">
                  Min Recharge (₹)
                </AppText>
                <TextInput
                  value={draftMinTopupRupees}
                  onChangeText={setDraftMinTopupRupees}
                  keyboardType="number-pad"
                  style={styles.searchInput}
                />
              </View>
              <View style={{ flex: 1 }}>
                <AppText variant="micro" color="secondary">
                  Max Recharge (₹)
                </AppText>
                <TextInput
                  value={draftMaxTopupRupees}
                  onChangeText={setDraftMaxTopupRupees}
                  keyboardType="number-pad"
                  style={styles.searchInput}
                />
              </View>
            </View>

            <Button
              label={savingSettings ? 'Saving...' : 'Save Wallet Settings'}
              onPress={handleSaveSettings}
              disabled={savingSettings}
              fullWidth
            />
          </SectionCard>

          {capabilities.canViewAudit ? (
            <SectionCard
              title="Recent Financial Audit Logs"
              subtitle="Immutable admin wallet actions"
            >
              {audits.length === 0 ? (
                <AppText variant="caption" color="secondary">
                  No wallet audit entries recorded yet.
                </AppText>
              ) : (
                audits.slice(0, 10).map(a => (
                  <View key={a.id} style={styles.listRow}>
                    <AppText variant="caption" weight="700">
                      {a.action}
                    </AppText>
                    <AppText variant="micro" color="secondary">
                      {formatShopLocalDateTime(a.created_at, lang)}
                    </AppText>
                  </View>
                ))
              )}
            </SectionCard>
          ) : null}
        </View>
      ) : null}

      <WalletCustomerDetailModal
        visible={Boolean(selectedWallet)}
        walletItem={selectedWallet}
        capabilities={capabilities}
        lang={lang}
        onClose={() => setSelectedWallet(null)}
        onUpdated={() => void loadAll()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  subNavRow: { gap: 8, paddingVertical: 2 },
  subNavPill: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D6CBBF',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7
  },
  subNavPillActive: {
    backgroundColor: '#3B2115',
    borderColor: '#3B2115'
  },
  sectionStack: { gap: 12 },
  dateRow: { flexDirection: 'row', gap: 8 },
  dateChip: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D6CBBF',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6
  },
  dateChipActive: {
    backgroundColor: '#3B2115',
    borderColor: '#3B2115'
  },
  heroCard: {
    backgroundColor: '#3B2115',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: '#C9A968',
    padding: 16,
    gap: 10
  },
  heroTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8
  },
  heroTitle: {
    color: '#C9A968',
    flex: 1,
    minWidth: 0
  },
  modeTag: {
    backgroundColor: '#C9A968',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexShrink: 0
  },
  heroBreakdown: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(201, 169, 104, 0.35)'
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  metricTile: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EAE2D6',
    padding: 12,
    gap: 4
  },
  analyticsGrid: { gap: 8 },
  analyticsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8
  },
  analyticsLabel: {
    flex: 1,
    minWidth: 140
  },
  analyticsValue: {
    flexShrink: 0,
    paddingLeft: 8,
    paddingRight: 2,
    textAlign: 'right'
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10
  },
  searchInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#D6CBBF',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 42,
    fontSize: 13,
    color: '#211C18',
    backgroundColor: '#FAF8F3'
  },
  searchBtn: {
    width: 44,
    height: 42,
    borderRadius: 10,
    backgroundColor: '#3B2115',
    alignItems: 'center',
    justifyContent: 'center'
  },
  filterRow: { flexDirection: 'row', gap: 6, marginBottom: 10 },
  filterPill: {
    backgroundColor: '#FAF8F3',
    borderWidth: 1,
    borderColor: '#D6CBBF',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  filterPillActive: {
    backgroundColor: '#3B2115',
    borderColor: '#3B2115'
  },
  walletDirCard: {
    backgroundColor: '#FAF8F3',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EAE2D6',
    padding: 12,
    gap: 6,
    marginBottom: 8
  },
  walletDirTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8
  },
  walletDirIdentity: {
    flex: 1,
    minWidth: 0
  },
  statusBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexShrink: 0
  },
  statusActive: { backgroundColor: '#DCFCE7' },
  statusFrozen: { backgroundColor: '#FEE2E2' },
  walletDirBottom: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8
  },
  walletDirMeta: {
    flex: 1,
    minWidth: 0
  },
  availRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
    paddingLeft: 8,
    paddingRight: 2
  },
  availAmount: {
    color: '#3B2115',
    flexShrink: 0
  },
  listRow: {
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E7EB',
    gap: 4
  },
  rowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10
  },
  rowTitle: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0
  },
  rowAmount: {
    flexShrink: 0,
    paddingLeft: 8,
    paddingRight: 2,
    textAlign: 'right'
  },
  adjBtnRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6
  },
  inputPair: { flexDirection: 'row', gap: 10, marginVertical: 8 }
});
