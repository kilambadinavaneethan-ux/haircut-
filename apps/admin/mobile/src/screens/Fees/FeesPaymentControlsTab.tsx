import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import {
  calculateNetPlatformEconomics,
  DEFAULT_PLATFORM_PAYMENT_CONTROLS,
  formatCurrencyINR,
  getSupabaseClient,
  type PlatformPaymentControls,
  validatePlatformPaymentControlUpdate
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ChangeHighlight,
  ErrorBanner,
  ExpandableSection,
  StatusPill,
  useTheme
} from '@quickcut/ui';

interface FinancialOverviewPayload {
  gross_customer_collections_paise: number;
  total_service_value_paise: number;
  trimly_gross_fees_paise: number;
  gateway_charges_paise: number;
  taxes_on_gateway_paise: number;
  owner_pending_liabilities_paise: number;
  owner_available_liabilities_paise: number;
  settlement_processing_paise: number;
  completed_settlements_paise: number;
  salon_collections_info_paise: number;
  customer_wallet_liabilities_paise: number;
  promo_credit_liabilities_paise: number;
  refunds_paise: number;
  failed_payments_count: number;
  open_disputes_count: number;
}

const SWITCH_ITEMS: ReadonlyArray<{
  key: keyof Pick<
    PlatformPaymentControls,
    | 'onlinePaymentsEnabled'
    | 'payAtSalonEnabled'
    | 'fullOnlinePaymentEnabled'
    | 'convenienceFeeEnabled'
    | 'customerWalletPaymentsEnabled'
    | 'partialWalletPaymentsEnabled'
    | 'promoCreditUsageEnabled'
    | 'ownerEarningsWalletEnabled'
    | 'autoOwnerSettlementEnabled'
    | 'manualWithdrawalRequestsEnabled'
    | 'autoRefundsEnabled'
  >;
  label: string;
  desc: string;
}> = [
  {
    key: 'onlinePaymentsEnabled',
    label: 'Online Payment',
    desc: 'Master switch for online checkout'
  },
  {
    key: 'payAtSalonEnabled',
    label: 'Pay at Salon',
    desc: 'Collect convenience fee now, service at salon'
  },
  {
    key: 'fullOnlinePaymentEnabled',
    label: 'Full Online Payment',
    desc: 'Requires verified salon merchant account'
  },
  {
    key: 'convenienceFeeEnabled',
    label: 'Convenience Fee',
    desc: 'When OFF, booking fee displays as FREE'
  },
  {
    key: 'customerWalletPaymentsEnabled',
    label: 'Customer Wallet Payments',
    desc: 'Allow Trimmly Cash payments'
  },
  {
    key: 'partialWalletPaymentsEnabled',
    label: 'Partial Wallet Payments',
    desc: 'Allow wallet + Razorpay split payment'
  },
  {
    key: 'promoCreditUsageEnabled',
    label: 'Promotional Credit Usage',
    desc: 'Fee-only unless service funding enabled'
  },
  {
    key: 'ownerEarningsWalletEnabled',
    label: 'Owner Earnings Wallet',
    desc: 'Maintain isolated salon owner ledgers'
  },
  {
    key: 'autoOwnerSettlementEnabled',
    label: 'Automatic Owner Settlement',
    desc: 'Requires Razorpay Route activation'
  },
  {
    key: 'manualWithdrawalRequestsEnabled',
    label: 'Manual Withdrawal Requests',
    desc: 'Allow verified owners to request payouts'
  },
  {
    key: 'autoRefundsEnabled',
    label: 'Automatic Refunds',
    desc: 'Initiate refunds via gateway automatically'
  }
];

const WALLET_BOOKING_SWITCHES: ReadonlyArray<{
  key:
    | 'customerWalletPaymentsEnabled'
    | 'walletFeePaymentsEnabled'
    | 'walletServicePaymentsEnabled'
    | 'walletRazorpaySplitEnabled'
    | 'customWalletAmountEnabled'
    | 'promoCreditUsageEnabled'
    | 'promoCreditsAllowedForServices'
    | 'walletRefundsEnabled';
  label: string;
  desc: string;
}> = [
  {
    key: 'customerWalletPaymentsEnabled',
    label: 'Wallet Booking Payments',
    desc: 'Master switch for wallet booking checkout'
  },
  {
    key: 'walletFeePaymentsEnabled',
    label: 'Wallet Convenience Fee',
    desc: 'Allow paying platform fee via wallet'
  },
  {
    key: 'walletServicePaymentsEnabled',
    label: 'Wallet Full Service Payments',
    desc: 'Requires verified settlement funding arrangement'
  },
  {
    key: 'walletRazorpaySplitEnabled',
    label: 'Wallet + Razorpay Split',
    desc: 'Allow partial wallet + Razorpay checkout'
  },
  {
    key: 'customWalletAmountEnabled',
    label: 'Custom Wallet Amount',
    desc: 'Let customers choose exact rupee deduction'
  },
  {
    key: 'promoCreditUsageEnabled',
    label: 'Promotional Credit Payments',
    desc: 'Fee-only unless service funding enabled'
  },
  {
    key: 'promoCreditsAllowedForServices',
    label: 'Promo Credits for Services',
    desc: 'Funded strictly by Trimmly promo budget'
  },
  {
    key: 'walletRefundsEnabled',
    label: 'Wallet Refunds',
    desc: 'Restore eligible cash & credits on cancellation'
  }
];

export function FeesPaymentControlsTab({ adminScope }: { adminScope?: string | null }) {
  const theme = useTheme();
  const canConfigure = adminScope === 'super_admin';

  const [controls, setControls] = useState<PlatformPaymentControls>(
    DEFAULT_PLATFORM_PAYMENT_CONTROLS
  );
  const [walletBookingCfg, setWalletBookingCfg] = useState({
    customerWalletPaymentsEnabled: true,
    walletFeePaymentsEnabled: true,
    walletServicePaymentsEnabled: false,
    walletRazorpaySplitEnabled: true,
    customWalletAmountEnabled: true,
    promoCreditUsageEnabled: true,
    promoCreditsAllowedForServices: false,
    walletRefundsEnabled: true
  });
  const [savingWalletCfg, setSavingWalletCfg] = useState(false);
  const [refundCfg, setRefundCfg] = useState({
    autoWalletRefundsEnabled: true,
    partialRefundsEnabled: true,
    alternativeWalletRefundEnabled: false,
    feeRefundPolicy: 'salon_fault_only' as 'always_refund' | 'salon_fault_only' | 'never_refund',
    cancellationRefundPolicy: 'full_before_service' as
      'full_before_service' | 'service_only' | 'strict'
  });
  const [savingRefundCfg, setSavingRefundCfg] = useState(false);
  const [overview, setOverview] = useState<FinancialOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const supabase = getSupabaseClient() as unknown as {
        from: (t: string) => {
          select: (c: string) => {
            eq: (
              k: string,
              v: number
            ) => {
              maybeSingle: () => Promise<{ data: Record<string, unknown> | null }>;
            };
          };
        };
        rpc: (
          fn: string,
          args?: Record<string, unknown>
        ) => Promise<{ data: unknown; error: { message: string } | null }>;
      };
      const [ctrlRes, ovRes] = await Promise.all([
        supabase.from('platform_payment_controls').select('*').eq('id', 1).maybeSingle(),
        supabase.rpc('get_admin_financial_overview')
      ]);

      if (ctrlRes.data) {
        const d = ctrlRes.data;
        setControls({
          ...DEFAULT_PLATFORM_PAYMENT_CONTROLS,
          onlinePaymentsEnabled: Boolean(d.online_payments_enabled),
          payAtSalonEnabled: Boolean(d.pay_at_salon_enabled),
          fullOnlinePaymentEnabled: Boolean(d.full_online_payment_enabled),
          convenienceFeeEnabled: Boolean(d.convenience_fee_enabled),
          customerWalletPaymentsEnabled: Boolean(d.customer_wallet_payments_enabled),
          partialWalletPaymentsEnabled: Boolean(d.partial_wallet_payments_enabled),
          promoCreditUsageEnabled: Boolean(d.promo_credit_usage_enabled),
          promoCreditsAllowedForServices: Boolean(d.promo_credits_allowed_for_services),
          ownerEarningsWalletEnabled: Boolean(d.owner_earnings_wallet_enabled),
          autoOwnerSettlementEnabled: Boolean(d.auto_owner_settlement_enabled),
          manualWithdrawalRequestsEnabled: Boolean(d.manual_withdrawal_requests_enabled),
          autoRefundsEnabled: Boolean(d.auto_refunds_enabled),
          razorpayRouteEnabled: Boolean(d.razorpay_route_enabled),
          settlementSchedule:
            (d.settlement_schedule as PlatformPaymentControls['settlementSchedule']) ??
            'manual_request',
          minSettlementPaise: Number(d.min_settlement_paise ?? 50000),
          maxWithdrawalPaise: Number(d.max_withdrawal_paise ?? 5000000),
          settlementHoldHours: Number(d.settlement_hold_hours ?? 24),
          maxWithdrawalsPerDay: Number(d.max_withdrawals_per_day ?? 3),
          requireMerchantVerification: Boolean(d.require_merchant_verification)
        });
      }
      if (ovRes.data && typeof ovRes.data === 'object') {
        setOverview(ovRes.data as FinancialOverviewPayload);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load payment controls.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSave = async () => {
    const check = validatePlatformPaymentControlUpdate(controls);
    if (!check.valid) {
      setErrorMsg(check.error);
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    setSavedMsg(null);
    try {
      const supabase = getSupabaseClient() as unknown as {
        rpc: (
          fn: string,
          args: Record<string, unknown>
        ) => Promise<{ error: { message: string } | null }>;
      };
      const { error } = await supabase.rpc('update_platform_payment_controls', {
        p_patch: {
          online_payments_enabled: controls.onlinePaymentsEnabled,
          pay_at_salon_enabled: controls.payAtSalonEnabled,
          full_online_payment_enabled: controls.fullOnlinePaymentEnabled,
          convenience_fee_enabled: controls.convenienceFeeEnabled,
          customer_wallet_payments_enabled: controls.customerWalletPaymentsEnabled,
          partial_wallet_payments_enabled: controls.partialWalletPaymentsEnabled,
          promo_credit_usage_enabled: controls.promoCreditUsageEnabled,
          owner_earnings_wallet_enabled: controls.ownerEarningsWalletEnabled,
          auto_owner_settlement_enabled: controls.autoOwnerSettlementEnabled,
          manual_withdrawal_requests_enabled: controls.manualWithdrawalRequestsEnabled,
          auto_refunds_enabled: controls.autoRefundsEnabled
        },
        p_reason: 'Admin Payment Settings update'
      });
      if (error) throw new Error(error.message);
      setSavedMsg('Payment settings saved & recorded in audit log.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save payment settings.');
    } finally {
      setSaving(false);
    }
  };

  const economics = overview
    ? calculateNetPlatformEconomics({
        grossCustomerCollectionsPaise: overview.gross_customer_collections_paise,
        salonOwnerEarningsPaise: overview.total_service_value_paise,
        trimlyGrossConvenienceFeesPaise: overview.trimly_gross_fees_paise,
        gatewayChargesPaise: overview.gateway_charges_paise,
        taxesOnGatewayPaise: overview.taxes_on_gateway_paise,
        refundsPaise: overview.refunds_paise
      })
    : null;

  return (
    <View style={styles.wrap}>
      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadData()} /> : null}
      {savedMsg ? (
        <ChangeHighlight changeKey={savedMsg}>
          <StatusPill label={savedMsg} tone="success" icon="checkmark-circle-outline" />
        </ChangeHighlight>
      ) : null}

      <ExpandableSection
        title="Platform Financial Separation"
        subtitle="Gross collections vs owner earnings vs net Trimmly revenue"
        badgeText={controls.razorpayRouteEnabled ? 'Route Active' : 'Route Off'}
        defaultExpanded
      >
        {loading && !overview ? (
          <AppText variant="caption" color="secondary">
            Loading financial metrics...
          </AppText>
        ) : overview && economics ? (
          <View style={styles.metricsList}>
            {[
              {
                label: 'Gross Customer Collections',
                val: overview.gross_customer_collections_paise
              },
              { label: 'Salon Owner Earnings (Service)', val: overview.total_service_value_paise },
              { label: 'Trimmly Gross Convenience Fees', val: overview.trimly_gross_fees_paise },
              { label: 'Gateway Charges', val: overview.gateway_charges_paise },
              { label: 'Taxes on Gateway Fees', val: overview.taxes_on_gateway_paise },
              { label: 'Refunds Processed', val: overview.refunds_paise },
              { label: 'Net Platform Earnings', val: economics.netPlatformEarningsPaise },
              { label: 'Pending Owner Liabilities', val: overview.owner_pending_liabilities_paise },
              {
                label: 'Available Owner Liabilities',
                val: overview.owner_available_liabilities_paise
              },
              { label: 'Settlement Processing', val: overview.settlement_processing_paise },
              { label: 'Completed Settlements', val: overview.completed_settlements_paise },
              {
                label: 'Customer Wallet Cash Liability',
                val: overview.customer_wallet_liabilities_paise
              },
              { label: 'Promo Credit Liability', val: overview.promo_credit_liabilities_paise }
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
            <AppText
              variant="micro"
              color={economics.feeCoversProcessingCost ? 'success' : 'warning'}
            >
              {economics.feeCoversProcessingCost
                ? 'Current convenience fees cover recorded gateway + tax charges.'
                : 'Notice: recorded gateway + tax charges exceed gross convenience fees.'}
            </AppText>
          </View>
        ) : (
          <AppText variant="caption" color="secondary">
            Apply migration 20261227000001 to activate live financial separation metrics.
          </AppText>
        )}
      </ExpandableSection>

      <ExpandableSection
        title="Master Payment Settings"
        subtitle="11 platform-level payment and settlement switches"
        defaultExpanded
      >
        {!canConfigure ? (
          <AppText variant="caption" color="warning">
            Read-only: Only Super Admin can modify master payment switches.
          </AppText>
        ) : null}

        {SWITCH_ITEMS.map(item => (
          <View
            key={item.key}
            style={[styles.switchRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="caption" weight="700">
                {item.label}
              </AppText>
              <AppText variant="micro" color="secondary">
                {item.desc}
              </AppText>
            </View>
            <Switch
              value={Boolean(controls[item.key])}
              disabled={!canConfigure || saving}
              onValueChange={val => {
                setSavedMsg(null);
                setControls(prev => ({ ...prev, [item.key]: val }));
              }}
              trackColor={{ false: theme.colors.borderStrong, true: theme.colors.accent }}
              thumbColor={theme.colors.surface}
            />
          </View>
        ))}

        {canConfigure ? (
          <Button
            label={saving ? 'Saving...' : 'Save Payment Settings'}
            onPress={() => void handleSave()}
            loading={saving}
            disabled={saving}
            fullWidth
          />
        ) : null}
      </ExpandableSection>

      <ExpandableSection
        title="Wallet Booking Settings"
        subtitle="Control customer wallet fees, full service payments, split checkout & promo rules"
      >
        {WALLET_BOOKING_SWITCHES.map(item => (
          <View key={item.key} style={styles.switchRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="caption" weight="700">
                {item.label}
              </AppText>
              <AppText variant="micro" color="secondary">
                {item.desc}
              </AppText>
            </View>
            <Switch
              value={walletBookingCfg[item.key]}
              disabled={!canConfigure || savingWalletCfg}
              onValueChange={val => setWalletBookingCfg(prev => ({ ...prev, [item.key]: val }))}
            />
          </View>
        ))}
        {canConfigure ? (
          <Button
            label={savingWalletCfg ? 'Saving...' : 'Save Wallet Booking Settings'}
            variant="primary"
            loading={savingWalletCfg}
            disabled={savingWalletCfg}
            fullWidth
            onPress={async () => {
              setSavingWalletCfg(true);
              setErrorMsg(null);
              try {
                const sb = getSupabaseClient() as unknown as {
                  rpc: (
                    fn: string,
                    args: Record<string, unknown>
                  ) => Promise<{ error: { message: string } | null }>;
                };
                const { error } = await sb.rpc('admin_update_wallet_booking_controls', {
                  p_patch: walletBookingCfg
                });
                if (error) throw new Error(error.message);
                setSavedMsg('Wallet booking settings saved.');
              } catch (err) {
                setErrorMsg(
                  err instanceof Error
                    ? err.message
                    : 'Apply migration 20261227000003 to enable wallet booking controls.'
                );
              } finally {
                setSavingWalletCfg(false);
              }
            }}
          />
        ) : null}
      </ExpandableSection>

      <ExpandableSection
        title="Refund Settings"
        subtitle="Automatic wallet refunds, fee refund rules & Razorpay source protection"
      >
        <View style={styles.switchRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="caption" weight="700">
              Automatic Wallet Refunds
            </AppText>
            <AppText variant="micro" color="secondary">
              Restore eligible wallet-funded bookings back to Trimmly Wallet
            </AppText>
          </View>
          <Switch
            value={refundCfg.autoWalletRefundsEnabled}
            disabled={!canConfigure || savingRefundCfg}
            onValueChange={val =>
              setRefundCfg(prev => ({ ...prev, autoWalletRefundsEnabled: val }))
            }
          />
        </View>
        <View style={styles.switchRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="caption" weight="700">
              Partial Refunds
            </AppText>
            <AppText variant="micro" color="secondary">
              Allow partial refunds for cancelled individual services
            </AppText>
          </View>
          <Switch
            value={refundCfg.partialRefundsEnabled}
            disabled={!canConfigure || savingRefundCfg}
            onValueChange={val => setRefundCfg(prev => ({ ...prev, partialRefundsEnabled: val }))}
          />
        </View>
        <View style={styles.switchRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="caption" weight="700">
              Alternative Wallet Refund (Consent Required)
            </AppText>
            <AppText variant="micro" color="secondary">
              Off by default; never forces wallet credits for Razorpay payments
            </AppText>
          </View>
          <Switch
            value={refundCfg.alternativeWalletRefundEnabled}
            disabled={!canConfigure || savingRefundCfg}
            onValueChange={val =>
              setRefundCfg(prev => ({ ...prev, alternativeWalletRefundEnabled: val }))
            }
          />
        </View>
        {canConfigure ? (
          <Button
            label={savingRefundCfg ? 'Saving...' : 'Save Refund Settings'}
            variant="primary"
            loading={savingRefundCfg}
            disabled={savingRefundCfg}
            fullWidth
            onPress={async () => {
              setSavingRefundCfg(true);
              setErrorMsg(null);
              try {
                const sb = getSupabaseClient() as unknown as {
                  rpc: (
                    fn: string,
                    args: Record<string, unknown>
                  ) => Promise<{ error: { message: string } | null }>;
                };
                const { error } = await sb.rpc('admin_update_refund_settings', {
                  p_patch: refundCfg
                });
                if (error) throw new Error(error.message);
                setSavedMsg('Refund settings saved.');
              } catch (err) {
                setErrorMsg(
                  err instanceof Error
                    ? err.message
                    : 'Apply migration 20261227000004 to enable refund settings.'
                );
              } finally {
                setSavingRefundCfg(false);
              }
            }}
          />
        ) : null}
      </ExpandableSection>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  card: { gap: 10 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  metricsList: { gap: 6 },
  metricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 5,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  metricLabel: { flex: 1, minWidth: 0 },
  metricValue: { flexShrink: 0, paddingLeft: 8, paddingRight: 2, textAlign: 'right' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth
  }
});
