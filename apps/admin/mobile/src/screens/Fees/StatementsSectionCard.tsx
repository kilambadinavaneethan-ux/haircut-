import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { CommissionSummaryResult, FeeStatus } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  IconButton,
  SectionCard,
  StatusPill,
  useTheme
} from '@quickcut/ui';
import { FeeRecordWithShop } from '../../constants/admin';
import { formatMonthLabel, stepMonthYYYYMM } from '../../utils/adminUtils';

interface StatementsSectionCardProps {
  selectedMonth: string;
  onChangeMonth: (nextMonth: string) => void;
  feeStatements: FeeRecordWithShop[];
  statementSummary: CommissionSummaryResult | null;
  loading: boolean;
  onGenerateStatements: (
    month: string
  ) => Promise<{ success: boolean; generated_count?: number; message?: string }>;
  onUpdateStatus: (params: {
    feeRecordId: string;
    newStatus: FeeStatus;
  }) => Promise<{ success: boolean; message?: string }>;
  onOpenAdjustModal: (record: FeeRecordWithShop) => void;
  onRefresh: () => Promise<void>;
}

function getStatementBadge(status: FeeStatus): {
  label: string;
  tone: 'success' | 'info' | 'danger' | 'warning';
} {
  switch (status) {
    case 'paid':
      return { label: 'Paid', tone: 'success' };
    case 'waived':
      return { label: 'Waived', tone: 'info' };
    case 'disputed':
      return { label: 'Disputed', tone: 'danger' };
    default:
      return { label: 'Pending', tone: 'warning' };
  }
}

export function StatementsSectionCard({
  selectedMonth,
  onChangeMonth,
  feeStatements,
  statementSummary,
  loading,
  onGenerateStatements,
  onUpdateStatus,
  onOpenAdjustModal,
  onRefresh
}: StatementsSectionCardProps) {
  const theme = useTheme();
  const [generating, setGenerating] = useState(false);

  const statementTotals = useMemo(() => {
    const total = feeStatements.reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const collected = feeStatements
      .filter(r => r.status === 'paid')
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const pending = feeStatements
      .filter(r => r.status === 'pending')
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);
    return {
      total: statementSummary?.total_commission ?? total,
      collected: statementSummary?.collected_amount ?? collected,
      pending: statementSummary?.pending_amount ?? pending
    };
  }, [feeStatements, statementSummary]);

  const handleGeneratePress = () => {
    Alert.alert(
      'Generate Monthly Statements?',
      `Calculate pending statements for ${formatMonthLabel(
        selectedMonth
      )} from completed billable services?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Generate',
          onPress: async () => {
            setGenerating(true);
            const res = await onGenerateStatements(selectedMonth);
            setGenerating(false);
            if (!res.success) {
              Alert.alert('Generation Failed', res.message || 'Could not generate fee statements.');
              return;
            }
            Alert.alert(
              'Statements Ready',
              `Processed ${res.generated_count ?? 0} shop statement(s) for ${selectedMonth}.`
            );
            await onRefresh();
          }
        }
      ]
    );
  };

  const confirmMarkStatus = (record: FeeRecordWithShop, nextStatus: 'paid' | 'waived') => {
    const label = nextStatus === 'paid' ? 'Mark Paid' : 'Waive Fee';
    Alert.alert(
      `${label}?`,
      `${label} for ${record.shop?.name || 'this shop'} (Rs ${Number(record.amount).toFixed(2)})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: label,
          onPress: async () => {
            const res = await onUpdateStatus({
              feeRecordId: record.id,
              newStatus: nextStatus
            });
            if (!res.success) {
              Alert.alert('Error', res.message || 'Could not update statement.');
              return;
            }
            await onRefresh();
          }
        }
      ]
    );
  };

  return (
    <SectionCard title="Monthly statements">
      <Card muted padding={8} style={styles.monthBar}>
        <IconButton
          icon="chevron-back"
          variant="surface"
          onPress={() => onChangeMonth(stepMonthYYYYMM(selectedMonth, -1))}
          accessibilityLabel="Previous month"
        />

        <View style={styles.monthCenter}>
          <AppText variant="body" weight="800" color="primary">
            {formatMonthLabel(selectedMonth)}
          </AppText>
          <AppText variant="micro" color="muted">
            {selectedMonth}
          </AppText>
        </View>

        <IconButton
          icon="chevron-forward"
          variant="surface"
          onPress={() => onChangeMonth(stepMonthYYYYMM(selectedMonth, 1))}
          accessibilityLabel="Next month"
        />
      </Card>

      <Button
        label="Generate statements"
        icon="document-text-outline"
        variant="primary"
        size="md"
        fullWidth
        loading={generating}
        onPress={handleGeneratePress}
        style={styles.generateBtn}
      />

      <Card muted padding={12} style={styles.totalsRow}>
        <View style={styles.totalCell}>
          <AppText variant="micro" weight="700" color="muted">
            Commission
          </AppText>
          <AppText variant="caption" weight="800" color="ink" style={styles.totalVal}>
            Rs {Number(statementTotals.total).toFixed(2)}
          </AppText>
        </View>
        <View style={styles.totalCell}>
          <AppText variant="micro" weight="700" color="muted">
            Collected
          </AppText>
          <AppText variant="caption" weight="800" color="success" style={styles.totalVal}>
            Rs {Number(statementTotals.collected).toFixed(2)}
          </AppText>
        </View>
        <View style={styles.totalCell}>
          <AppText variant="micro" weight="700" color="muted">
            Pending
          </AppText>
          <AppText variant="caption" weight="800" color="warning" style={styles.totalVal}>
            Rs {Number(statementTotals.pending).toFixed(2)}
          </AppText>
        </View>
      </Card>

      {loading ? (
        <ActivityIndicator size="small" color={theme.colors.ink} style={styles.loader} />
      ) : feeStatements.length === 0 ? (
        <EmptyState
          title={`No statements for ${formatMonthLabel(selectedMonth)}`}
          subtitle='Tap "Generate statements" to aggregate billable services for this month.'
          icon="receipt-outline"
        />
      ) : (
        feeStatements.map(rec => {
          const badge = getStatementBadge(rec.status);
          return (
            <Card key={rec.id} padding={12} style={styles.statementCard}>
              <View style={styles.statementTop}>
                <View style={styles.statementInfo}>
                  <AppText variant="body" weight="800" color="primary" numberOfLines={1}>
                    {rec.shop?.name || `Shop ${rec.shop_id.slice(0, 8)}`}
                  </AppText>
                  <AppText variant="micro" color="secondary" style={styles.statementMeta}>
                    {rec.billable_count} billable service
                    {rec.billable_count === 1 ? '' : 's'}
                  </AppText>
                  {rec.admin_note ? (
                    <AppText variant="micro" color="muted" style={styles.statementNote}>
                      Note: {rec.admin_note}
                    </AppText>
                  ) : null}
                </View>

                <View style={styles.statementRight}>
                  <AppText variant="subheading" weight="800" color="primary">
                    Rs {Number(rec.amount).toFixed(2)}
                  </AppText>
                  <StatusPill label={badge.label} tone={badge.tone} />
                </View>
              </View>

              <View style={styles.statementActions}>
                {rec.status !== 'paid' ? (
                  <Button
                    label="Mark paid"
                    variant="primary"
                    size="sm"
                    onPress={() => confirmMarkStatus(rec, 'paid')}
                  />
                ) : null}

                {rec.status !== 'waived' ? (
                  <Button
                    label="Waive"
                    variant="outline"
                    size="sm"
                    onPress={() => confirmMarkStatus(rec, 'waived')}
                  />
                ) : null}

                <Button
                  label="Adjust amount"
                  variant="accent"
                  size="sm"
                  onPress={() => onOpenAdjustModal(rec)}
                />
              </View>
            </Card>
          );
        })
      )}
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10
  },
  monthCenter: {
    alignItems: 'center'
  },
  generateBtn: {
    marginBottom: 12
  },
  totalsRow: {
    flexDirection: 'row',
    marginBottom: 12
  },
  totalCell: {
    flex: 1,
    alignItems: 'center'
  },
  totalVal: {
    marginTop: 2
  },
  loader: {
    marginVertical: 14
  },
  statementCard: {
    marginBottom: 10
  },
  statementTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10
  },
  statementInfo: {
    flex: 1,
    minWidth: 0
  },
  statementMeta: {
    marginTop: 2
  },
  statementNote: {
    marginTop: 4
  },
  statementRight: {
    alignItems: 'flex-end',
    gap: 5
  },
  statementActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10
  }
});
