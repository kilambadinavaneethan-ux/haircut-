import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatCompactRupees,
  formatCurrencyINR,
  type MerchantVerificationStatus
} from '@quickcut/shared';
import { AppText, Card, StatusPill, useTheme } from '@quickcut/ui';
import type { OwnerEarningsWalletRecord } from '../../services/ownerEarningsService';

interface OwnerEarningsWalletCardProps {
  wallet: OwnerEarningsWalletRecord | null;
  merchantStatus: MerchantVerificationStatus;
  salonCount?: number;
  combinedAvailablePaise?: number;
  combinedPendingPaise?: number;
}

const MERCHANT_STATUS_META: Record<
  MerchantVerificationStatus,
  { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }
> = {
  not_configured: { label: 'Not configured', tone: 'neutral' },
  onboarding_required: { label: 'Onboarding required', tone: 'warning' },
  verification_pending: { label: 'Verification pending', tone: 'warning' },
  verified: { label: 'Verified', tone: 'success' },
  active: { label: 'Active', tone: 'success' },
  restricted: { label: 'Restricted', tone: 'danger' },
  settlement_failed: { label: 'Settlement failed', tone: 'danger' }
};

export function OwnerEarningsWalletCard({
  wallet,
  merchantStatus,
  salonCount = 1,
  combinedAvailablePaise,
  combinedPendingPaise
}: OwnerEarningsWalletCardProps) {
  const theme = useTheme();
  const statusMeta = MERCHANT_STATUS_META[merchantStatus] ?? MERCHANT_STATUS_META.not_configured;

  const available = wallet?.available_paise ?? 0;
  const pending = wallet?.pending_paise ?? 0;
  const processing = wallet?.processing_paise ?? 0;
  const settled = wallet?.settled_total_paise ?? 0;
  const salonCollections = wallet?.salon_collections_paise ?? 0;
  const refundDeductions = wallet?.refund_deductions_paise ?? 0;
  const disputed = wallet?.disputed_paise ?? 0;

  return (
    <Card style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Ionicons name="wallet-outline" size={18} color={theme.colors.accent} />
          <AppText variant="subheading" weight="800">
            Online Earnings Wallet
          </AppText>
        </View>
        <StatusPill label={statusMeta.label} tone={statusMeta.tone} />
      </View>

      <View style={styles.metricsGrid}>
        <View style={[styles.metricCell, { backgroundColor: theme.colors.surfaceMuted }]}>
          <AppText variant="micro" color="secondary" weight="700">
            Available Earnings
          </AppText>
          <AppText variant="heading" weight="800" color="success">
            {formatCurrencyINR(available, 2)}
          </AppText>
        </View>

        <View style={[styles.metricCell, { backgroundColor: theme.colors.surfaceMuted }]}>
          <AppText variant="micro" color="secondary" weight="700">
            Pending Earnings
          </AppText>
          <AppText variant="heading" weight="800" color="warning">
            {formatCurrencyINR(pending, 2)}
          </AppText>
        </View>

        <View style={[styles.metricCell, { backgroundColor: theme.colors.surfaceMuted }]}>
          <AppText variant="micro" color="secondary" weight="700">
            Processing Settlement
          </AppText>
          <AppText variant="body" weight="800">
            {formatCurrencyINR(processing, 2)}
          </AppText>
        </View>

        <View style={[styles.metricCell, { backgroundColor: theme.colors.surfaceMuted }]}>
          <AppText variant="micro" color="secondary" weight="700">
            Completed Settlements
          </AppText>
          <AppText variant="body" weight="800">
            {formatCurrencyINR(settled, 2)}
          </AppText>
        </View>
      </View>

      <View style={[styles.infoStrip, { borderTopColor: theme.colors.borderSubtle }]}>
        <View style={styles.rowBetween}>
          <AppText variant="caption" color="secondary">
            Direct salon collections (non-withdrawable)
          </AppText>
          <AppText variant="caption" weight="700">
            {formatCompactRupees(salonCollections)}
          </AppText>
        </View>
        <View style={styles.rowBetween}>
          <AppText variant="caption" color="secondary">
            Refund deductions / Disputed
          </AppText>
          <AppText variant="caption" weight="700">
            {formatCompactRupees(refundDeductions)} / {formatCompactRupees(disputed)}
          </AppText>
        </View>
        {salonCount > 1 &&
        combinedAvailablePaise !== undefined &&
        combinedPendingPaise !== undefined ? (
          <View style={styles.rowBetween}>
            <AppText variant="caption" color="accent" weight="700">
              Combined ({salonCount} salons)
            </AppText>
            <AppText variant="caption" weight="800">
              Avail {formatCompactRupees(combinedAvailablePaise)} · Pend{' '}
              {formatCompactRupees(combinedPendingPaise)}
            </AppText>
          </View>
        ) : null}
      </View>

      <AppText variant="micro" color="muted">
        Internal wallet balance is an accounting record only; bank transfers settle after
        verification and configured hold periods.
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 12,
    marginBottom: 14
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap'
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  metricCell: {
    flexGrow: 1,
    flexBasis: '47%',
    borderRadius: 12,
    padding: 10,
    gap: 2
  },
  infoStrip: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    gap: 5
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  }
});
