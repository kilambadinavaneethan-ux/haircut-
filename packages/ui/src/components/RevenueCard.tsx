import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { formatCurrencyINR } from '@quickcut/shared';
import { usePreferences, useTheme } from '../theme';
import { AppText } from './AppText';
import { Card } from './Card';
import { StatusPill } from './StatusPill';

export interface RevenueCardProps {
  title?: string;
  grossServicePaise: number;
  convenienceFeePaise?: number;
  expensesPaise?: number;
  completedCount?: number;
  missingPriceCount?: number;
  periodLabel?: string;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * Displays shop haircut revenue separately from QuickCut convenience fees
 * so 100% owner service earnings remain clearly distinguished.
 */
export function RevenueCard({
  title = 'Service Revenue',
  grossServicePaise,
  convenienceFeePaise = 0,
  expensesPaise,
  completedCount,
  missingPriceCount = 0,
  periodLabel,
  onPress,
  style
}: RevenueCardProps) {
  const theme = useTheme();
  const { t } = usePreferences();
  const netProfitPaise =
    expensesPaise != null ? grossServicePaise - expensesPaise : grossServicePaise;

  return (
    <Card onPress={onPress} padding={theme.spacing.md} style={[styles.card, style]}>
      <View style={styles.header}>
        <View style={styles.titleBlock}>
          <AppText variant="micro" weight="700" color="muted">
            {t(title).toUpperCase()}
          </AppText>
          {periodLabel ? (
            <AppText variant="micro" color="secondary">
              {periodLabel}
            </AppText>
          ) : null}
        </View>
        {completedCount != null ? (
          <StatusPill label={`${completedCount} ${t('Completed')}`} tone="success" />
        ) : null}
      </View>

      <AppText variant="title" weight="800" style={{ color: theme.colors.ink }}>
        {formatCurrencyINR(grossServicePaise)}
      </AppText>

      <View style={[styles.metaRow, { borderTopColor: theme.colors.border }]}>
        {convenienceFeePaise > 0 ? (
          <AppText variant="caption" color="secondary">
            {t('Convenience Fee')}: {formatCurrencyINR(convenienceFeePaise)}
          </AppText>
        ) : null}
        {expensesPaise != null ? (
          <AppText variant="caption" color="secondary">
            {t('Expenses')}: {formatCurrencyINR(expensesPaise)} · Net:{' '}
            {formatCurrencyINR(netProfitPaise)}
          </AppText>
        ) : null}
        {missingPriceCount > 0 ? (
          <AppText variant="caption" color="warning">
            {missingPriceCount} transaction(s) missing price snapshot
          </AppText>
        ) : null}
      </View>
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
  titleBlock: {
    gap: 2
  },
  metaRow: {
    borderTopWidth: 1,
    paddingTop: 8,
    gap: 4
  }
});
