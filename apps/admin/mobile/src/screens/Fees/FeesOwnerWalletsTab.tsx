import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { formatCurrencyINR, getSupabaseClient } from '@quickcut/shared';
import {
  AnimatedEmptyState,
  AppText,
  Button,
  Card,
  ErrorBanner,
  ExpandableSection,
  FormattedIdentifier,
  showConfirmDialog,
  SkeletonCard,
  StatusPill,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';

interface OwnerWalletOverviewTotals {
  total_wallets: number;
  total_liabilities_paise: number;
  total_available_paise: number;
  total_pending_paise: number;
  total_processing_paise: number;
  total_on_hold_paise: number;
  total_settled_paise: number;
  total_refund_deductions_paise: number;
  total_disputed_paise: number;
  total_salon_collections_paise: number;
  total_settlement_requests: number;
  failed_settlements_count: number;
  successful_settlements_count: number;
}

interface AdminOwnerWalletItem {
  shop_id: string;
  shop_name: string;
  owner_name: string | null;
  pending_paise: number;
  available_paise: number;
  processing_paise: number;
  settled_total_paise: number;
  withdrawal_restricted: boolean;
  withdrawal_restriction_reason: string | null;
  merchant_status: string;
  bank_last4: string | null;
}

interface AdminSettlementReqItem {
  id: string;
  shop_name: string;
  amount_paise: number;
  status: string;
  settlement_mode: string;
  created_at: string;
}

export function FeesOwnerWalletsTab({ adminScope }: { adminScope?: string | null }) {
  const theme = useTheme();
  const canApprove = adminScope === 'super_admin' || adminScope === 'finance_admin';
  const [totals, setTotals] = useState<OwnerWalletOverviewTotals | null>(null);
  const [wallets, setWallets] = useState<AdminOwnerWalletItem[]>([]);
  const [requests, setRequests] = useState<AdminSettlementReqItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErrorMsg(null);
    try {
      const sb = getSupabaseClient() as unknown as {
        rpc: (
          fn: string,
          args?: Record<string, unknown>
        ) => Promise<{ data: unknown; error: { message: string } | null }>;
      };
      const { data, error } = await sb.rpc('admin_get_owner_wallets_overview');
      if (error) throw new Error(error.message);
      const parsed = data as {
        totals?: OwnerWalletOverviewTotals;
        wallets?: AdminOwnerWalletItem[];
        requests?: AdminSettlementReqItem[];
      };
      setTotals(parsed?.totals ?? null);
      setWallets(parsed?.wallets ?? []);
      setRequests(parsed?.requests ?? []);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Apply migration 20261227000002 to enable Owner Wallets administration.'
      );
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleToggleRestriction = (w: AdminOwnerWalletItem) => {
    const nextRestricted = !w.withdrawal_restricted;
    showConfirmDialog({
      title: nextRestricted ? 'Restrict Salon Withdrawals?' : 'Remove Withdrawal Restriction?',
      message: `${w.shop_name}: ${nextRestricted ? 'Withdrawals will be paused while preserving all existing owner earnings.' : 'Verified withdrawals will resume.'}`,
      confirmLabel: nextRestricted ? 'Restrict' : 'Unrestrict',
      cancelLabel: 'Cancel',
      onConfirm: async () => {
        setBusyId(w.shop_id);
        try {
          const sb = getSupabaseClient() as unknown as {
            rpc: (
              fn: string,
              args: Record<string, unknown>
            ) => Promise<{ error: { message: string } | null }>;
          };
          const { error } = await sb.rpc('admin_set_salon_withdrawal_restriction', {
            p_shop_id: w.shop_id,
            p_restricted: nextRestricted,
            p_reason: nextRestricted
              ? 'Admin compliance/risk hold'
              : 'Admin cleared withdrawal hold'
          });
          if (error) throw new Error(error.message);
          await load();
        } catch (err) {
          trimlyAlert('Action Failed', err instanceof Error ? err.message : 'Try again.');
        } finally {
          setBusyId(null);
        }
      }
    });
  };

  const handleDecide = (req: AdminSettlementReqItem, approve: boolean) => {
    showConfirmDialog({
      title: approve ? 'Approve Settlement?' : 'Reject & Release Funds?',
      message: `${req.shop_name} · ${formatCurrencyINR(req.amount_paise, 2)}`,
      confirmLabel: approve ? 'Approve' : 'Reject & Release',
      cancelLabel: 'Cancel',
      onConfirm: async () => {
        setBusyId(req.id);
        try {
          const sb = getSupabaseClient() as unknown as {
            rpc: (
              fn: string,
              args: Record<string, unknown>
            ) => Promise<{ error: { message: string } | null }>;
          };
          const { error } = await sb.rpc('admin_decide_owner_settlement', {
            p_settlement_id: req.id,
            p_approve: approve,
            p_reason: approve
              ? 'Approved by authorized admin'
              : 'Rejected by admin; returned to available'
          });
          if (error) throw new Error(error.message);
          await load();
        } catch (err) {
          trimlyAlert('Action Failed', err instanceof Error ? err.message : 'Try again.');
        } finally {
          setBusyId(null);
        }
      }
    });
  };

  return (
    <View style={styles.wrap}>
      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void load()} /> : null}

      <Card style={styles.card}>
        <AppText variant="subheading" weight="800">
          Owner Wallets Overview (Separate from Customer Wallets)
        </AppText>
        {totals ? (
          <View style={styles.grid}>
            {[
              { label: 'Total Owner Liabilities', val: totals.total_liabilities_paise },
              { label: 'Available Earnings', val: totals.total_available_paise },
              { label: 'Pending Earnings', val: totals.total_pending_paise },
              { label: 'Processing', val: totals.total_processing_paise },
              { label: 'Total Settled', val: totals.total_settled_paise },
              { label: 'Refund Adjustments', val: totals.total_refund_deductions_paise },
              { label: 'Disputed Amounts', val: totals.total_disputed_paise },
              { label: 'Direct Collections (info)', val: totals.total_salon_collections_paise }
            ].map(item => (
              <View
                key={item.label}
                style={[styles.metricRow, { borderBottomColor: theme.colors.borderSubtle }]}
              >
                <AppText variant="caption" color="secondary" style={styles.metricLabel}>
                  {item.label}
                </AppText>
                <AppText variant="caption" weight="800" style={styles.metricValue}>
                  {formatCurrencyINR(item.val, 2)}
                </AppText>
              </View>
            ))}
          </View>
        ) : !errorMsg ? (
          <SkeletonCard lines={4} showAvatar={false} />
        ) : (
          <AppText variant="caption" color="secondary">
            No owner wallet data available yet.
          </AppText>
        )}
      </Card>

      <ExpandableSection
        title="Withdrawal Requests"
        subtitle="Approve or reject pending owner payout requests"
        badgeText={String(requests.length)}
        defaultExpanded
      >
        {requests.length === 0 ? (
          <AnimatedEmptyState
            kind="empty"
            title="No pending approvals."
            subtitle="You're all caught up."
          />
        ) : (
          requests.map(r => (
            <View key={r.id} style={[styles.itemBox, { borderColor: theme.colors.border }]}>
              <View style={styles.rowBetween}>
                <AppText variant="caption" weight="800" style={styles.flexLabel}>
                  {r.shop_name}
                </AppText>
                <View style={styles.statusWrap}>
                  <StatusPill
                    label={r.status.toUpperCase()}
                    tone={
                      r.status === 'completed'
                        ? 'success'
                        : r.status === 'failed'
                          ? 'danger'
                          : 'warning'
                    }
                  />
                </View>
              </View>
              <AppText variant="caption">
                {formatCurrencyINR(r.amount_paise, 2)} · {r.settlement_mode}
              </AppText>
              {canApprove && ['requested', 'pending_approval', 'processing'].includes(r.status) ? (
                <View style={styles.btnRow}>
                  <Button
                    label="Approve"
                    size="sm"
                    variant="primary"
                    disabled={busyId === r.id}
                    onPress={() => handleDecide(r, true)}
                    style={{ flex: 1 }}
                  />
                  <Button
                    label="Reject"
                    size="sm"
                    variant="outline"
                    disabled={busyId === r.id}
                    onPress={() => handleDecide(r, false)}
                    style={{ flex: 1 }}
                  />
                </View>
              ) : null}
            </View>
          ))
        )}
      </ExpandableSection>

      <ExpandableSection
        title="Salon Owner Wallets"
        subtitle="Per-salon earnings and withdrawal holds"
        badgeText={String(wallets.length)}
        defaultExpanded
      >
        {wallets.length === 0 ? (
          <AppText variant="caption" color="secondary">
            No salon wallets created yet.
          </AppText>
        ) : (
          wallets.map(w => (
            <View key={w.shop_id} style={[styles.itemBox, { borderColor: theme.colors.border }]}>
              <View style={styles.rowBetween}>
                <AppText variant="caption" weight="800" style={styles.flexLabel}>
                  {w.shop_name}
                </AppText>
                <View style={styles.statusWrap}>
                  <StatusPill
                    label={w.withdrawal_restricted ? 'RESTRICTED' : w.merchant_status.toUpperCase()}
                    tone={
                      w.withdrawal_restricted
                        ? 'danger'
                        : w.merchant_status === 'verified' || w.merchant_status === 'active'
                          ? 'success'
                          : 'warning'
                    }
                  />
                </View>
              </View>
              <FormattedIdentifier kind="wallet" label="Wallet" value={w.shop_id} />
              <AppText variant="micro" color="secondary">
                Avail: {formatCurrencyINR(w.available_paise, 2)} · Pend:{' '}
                {formatCurrencyINR(w.pending_paise, 2)} · Settled:{' '}
                {formatCurrencyINR(w.settled_total_paise, 2)}
              </AppText>
              {canApprove ? (
                <Button
                  label={w.withdrawal_restricted ? 'Remove Restriction' : 'Restrict Withdrawals'}
                  size="sm"
                  variant="outline"
                  disabled={busyId === w.shop_id}
                  onPress={() => handleToggleRestriction(w)}
                />
              ) : null}
            </View>
          ))
        )}
      </ExpandableSection>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  card: { gap: 10 },
  grid: { gap: 4 },
  metricRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 5,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  metricLabel: { flex: 1, minWidth: 0 },
  metricValue: { flexShrink: 0, paddingLeft: 8, paddingRight: 2, textAlign: 'right' },
  itemBox: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 6 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  flexLabel: { flex: 1, minWidth: 0 },
  statusWrap: { flexShrink: 0 },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }
});
