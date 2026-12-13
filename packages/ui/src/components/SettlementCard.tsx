import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { formatCurrencyINR } from '@quickcut/shared';
import { usePreferences, useTheme } from '../theme';
import { AppText } from './AppText';
import { Card } from './Card';
import { StatusPill, StatusTone } from './StatusPill';

export interface SettlementCardProps {
  title?: string;
  status: string;
  balancePaise: number;
  collectedPaise?: number;
  settledPaise?: number;
  uncollectedPaise?: number;
  nextDue?: string | null;
  eligibleCount?: number;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

function mapStatusTone(status: string): StatusTone {
  const s = status.toLowerCase();
  if (s === 'paid') return 'success';
  if (s === 'overdue' || s === 'disputed' || s === 'reversed') return 'danger';
  if (s === 'pending' || s === 'partially_paid' || s === 'adjusted') return 'warning';
  return 'neutral';
}

/**
 * Reusable card displaying owner walk-in convenience fee settlement balances,
 * collected vs uncollected breakdowns, and status pill.
 */
export function SettlementCard({
  title = 'Walk-in Settlements',
  status,
  balancePaise,
  collectedPaise = 0,
  settledPaise = 0,
  uncollectedPaise = 0,
  nextDue,
  eligibleCount,
  onPress,
  style,
  children
}: SettlementCardProps) {
  const theme = useTheme();
  const { t } = usePreferences();

  return (
    <Card onPress={onPress} padding={theme.spacing.md} style={[styles.card, style]}>
      <View style={styles.header}>
        <AppText variant="heading" weight="700">
          {t(title)}
        </AppText>
        <StatusPill label={status.replace(/_/g, ' ').toUpperCase()} tone={mapStatusTone(status)} />
      </View>

      <AppText variant="subheading" weight="700" style={{ color: theme.colors.ink }}>
        {balancePaise === 0 && collectedPaise === 0
          ? '₹0.00 due · No settlement obligations (100% service revenue kept)'
          : `${formatCurrencyINR(balancePaise)} pending${nextDue ? ` · Due ${nextDue}` : ''}`}
      </AppText>

      <AppText variant="caption" color="secondary">
        Collected {formatCurrencyINR(collectedPaise)} · Settled {formatCurrencyINR(settledPaise)} ·
        Uncollected {formatCurrencyINR(uncollectedPaise)}
        {eligibleCount != null ? ` · ${eligibleCount} eligible` : ''}
      </AppText>

      {children ? <View style={styles.body}>{children}</View> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 8
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  body: {
    marginTop: 6,
    gap: 8
  }
});
