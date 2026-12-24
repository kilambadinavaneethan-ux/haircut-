import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { AuditLog } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  FilterChips,
  Screen,
  useTabBarHeight,
  useTheme
} from '@quickcut/ui';
import { AUDIT_ACTION_FILTERS, AUDIT_DATE_RANGES, AuditDateRange } from '../../constants/admin';
import { formatShortDateTime } from '../../utils/adminUtils';

export interface AuditScreenProps {
  auditLogs: AuditLog[];
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  dataError: string | null;
  bottomInset: number;
  onBack?: () => void;
  onLoadPage: (opts: {
    actionFilter: string;
    dateRange: AuditDateRange;
    reset: boolean;
  }) => Promise<void>;
}

export function AuditScreen({
  auditLogs,
  hasMore,
  loading,
  loadingMore,
  dataError,
  bottomInset,
  onBack,
  onLoadPage
}: AuditScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const [actionFilter, setActionFilter] = useState('all');
  const [dateRange, setDateRange] = useState<AuditDateRange>('all');

  useEffect(() => {
    void onLoadPage({ actionFilter, dateRange, reset: true });
  }, [actionFilter, dateRange, onLoadPage]);

  return (
    <Screen
      scroll
      refreshing={loading}
      onRefresh={() => void onLoadPage({ actionFilter, dateRange, reset: true })}
      bottomPadding={tabBarHeight + bottomInset}
      edges={['left', 'right']}
    >
      {onBack ? (
        <Button
          label="Back to More"
          icon="arrow-back"
          variant="outline"
          size="sm"
          onPress={onBack}
          style={styles.backBtn}
        />
      ) : null}

      {dataError ? (
        <ErrorBanner
          message={dataError}
          onRetry={() => void onLoadPage({ actionFilter, dateRange, reset: true })}
          style={styles.errorBanner}
        />
      ) : null}

      <AppText variant="heading" weight="800" color="primary">
        Audit Trail
      </AppText>
      <AppText variant="caption" color="secondary" style={styles.pageSub}>
        Review account and platform changes.
      </AppText>

      <AppText variant="micro" weight="800" color="muted" style={styles.groupLabel}>
        DATE RANGE
      </AppText>
      <FilterChips
        options={AUDIT_DATE_RANGES}
        value={dateRange}
        onChange={setDateRange}
        style={styles.filterGroup}
      />

      <AppText variant="micro" weight="800" color="muted" style={styles.groupLabel}>
        ACTION TYPE
      </AppText>
      <FilterChips
        options={AUDIT_ACTION_FILTERS}
        value={actionFilter}
        onChange={setActionFilter}
        scrollable
        style={styles.filterGroup}
      />

      {loading && auditLogs.length === 0 ? (
        <ActivityIndicator size="small" color={theme.colors.ink} style={styles.loader} />
      ) : auditLogs.length === 0 ? (
        <EmptyState
          title="No Audit Logs Found"
          subtitle="Try broadening the date range or action filter."
          icon="document-text-outline"
        />
      ) : (
        <>
          {auditLogs.map(log => (
            <Card key={log.id} padding={12} style={styles.logCard}>
              <View style={styles.logHeader}>
                <AppText variant="caption" weight="800" color="ink">
                  {log.action}
                </AppText>
                <AppText variant="micro" color="muted">
                  {formatShortDateTime(log.created_at)}
                </AppText>
              </View>
              <AppText variant="caption" color="secondary" style={styles.logEntity}>
                {log.entity_type}
                {log.entity_id ? ` • ${log.entity_id.slice(0, 12)}` : ''}
              </AppText>
              {log.payload ? (
                <AppText variant="micro" color="muted" numberOfLines={3} style={styles.logPayload}>
                  {JSON.stringify(log.payload)}
                </AppText>
              ) : null}
            </Card>
          ))}

          {hasMore ? (
            <Button
              label="Load more"
              variant="outline"
              loading={loadingMore}
              onPress={() => void onLoadPage({ actionFilter, dateRange, reset: false })}
              fullWidth
            />
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  backBtn: {
    alignSelf: 'flex-start',
    marginBottom: 12
  },
  errorBanner: {
    marginBottom: 12
  },
  pageSub: {
    marginTop: 2,
    marginBottom: 12
  },
  groupLabel: {
    letterSpacing: 0.6,
    marginBottom: 6
  },
  filterGroup: {
    marginBottom: 12
  },
  loader: {
    marginVertical: 20
  },
  logCard: {
    marginBottom: 10
  },
  logHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  logEntity: {
    marginTop: 4
  },
  logPayload: {
    marginTop: 5
  }
});
