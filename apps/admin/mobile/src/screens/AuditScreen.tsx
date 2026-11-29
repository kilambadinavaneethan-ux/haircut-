import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AuditLog } from '@quickcut/shared';
import { adminTheme } from '../theme';
import { FLOATING_TAB_BAR_HEIGHT } from '../components/FloatingTabBar';
import { AuditDateRange } from '../hooks/useAdminData';
import { formatShortDateTime } from '../utils/adminUtils';

const ACTION_FILTERS: { key: string; label: string }[] = [
  { key: 'all', label: 'All actions' },
  { key: 'PLATFORM_COMMISSION_CHANGED', label: 'Commission' },
  { key: 'SHOP_APPROVED', label: 'Shop approved' },
  { key: 'SHOP_SUSPENDED', label: 'Shop suspended' },
  { key: 'PROFILE_ROLE_UPDATED', label: 'Role changed' },
  { key: 'ACCOUNT_PROVISIONED_BY_ADMIN', label: 'Account created' },
  { key: 'FEE_STATEMENTS_GENERATED', label: 'Statements' },
  { key: 'ADMIN_FEE_ADJUSTMENT', label: 'Fee adjusted' }
];

const DATE_RANGES: { key: AuditDateRange; label: string }[] = [
  { key: 'all', label: 'All time' },
  { key: 'today', label: 'Today' },
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' }
];

export interface AuditScreenProps {
  auditLogs: AuditLog[];
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  dataError: string | null;
  bottomInset: number;
  onBack: () => void;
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
  const [actionFilter, setActionFilter] = useState('all');
  const [dateRange, setDateRange] = useState<AuditDateRange>('all');

  useEffect(() => {
    void onLoadPage({ actionFilter, dateRange, reset: true });
  }, [actionFilter, dateRange, onLoadPage]);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: FLOATING_TAB_BAR_HEIGHT + bottomInset + 24 }
      ]}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={() =>
            void onLoadPage({ actionFilter, dateRange, reset: true })
          }
          tintColor={adminTheme.accent}
          colors={[adminTheme.accent]}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      <TouchableOpacity style={styles.backBar} onPress={onBack}>
        <Ionicons name="arrow-back" size={16} color={adminTheme.accent} />
        <Text style={styles.backText}>Back to More</Text>
      </TouchableOpacity>

      {dataError ? (
        <View style={styles.errorBanner}>
          <Ionicons
            name="alert-circle-outline"
            size={16}
            color={adminTheme.danger}
          />
          <Text style={styles.errorBannerText}>{dataError}</Text>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() =>
              void onLoadPage({ actionFilter, dateRange, reset: true })
            }
          >
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <Text style={styles.pageTitle}>Audit Trail</Text>
      <Text style={styles.pageSub}>
        Tamper-evident record of platform actions and commission changes.
      </Text>

      <Text style={styles.filterGroupLabel}>DATE RANGE</Text>
      <View style={styles.filterRow}>
        {DATE_RANGES.map((opt) => {
          const active = dateRange === opt.key;
          return (
            <TouchableOpacity
              key={opt.key}
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => setDateRange(opt.key)}
            >
              <Text
                style={[
                  styles.filterText,
                  active && styles.filterTextActive
                ]}
              >
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={styles.filterGroupLabel}>ACTION TYPE</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.actionScroll}
      >
        {ACTION_FILTERS.map((opt) => {
          const active = actionFilter === opt.key;
          return (
            <TouchableOpacity
              key={opt.key}
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => setActionFilter(opt.key)}
            >
              <Text
                style={[
                  styles.filterText,
                  active && styles.filterTextActive
                ]}
              >
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {loading && auditLogs.length === 0 ? (
        <ActivityIndicator
          size="small"
          color={adminTheme.accent}
          style={styles.loader}
        />
      ) : auditLogs.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No Audit Logs Found</Text>
          <Text style={styles.emptySub}>
            Try broadening the date range or action filter.
          </Text>
        </View>
      ) : (
        <>
          {auditLogs.map((log) => (
            <View key={log.id} style={styles.logCard}>
              <View style={styles.logHeader}>
                <Text style={styles.logAction}>{log.action}</Text>
                <Text style={styles.logTime}>
                  {formatShortDateTime(log.created_at)}
                </Text>
              </View>
              <Text style={styles.logEntity}>
                {log.entity_type}
                {log.entity_id ? ` • ${log.entity_id.slice(0, 12)}` : ''}
              </Text>
              {log.payload ? (
                <Text style={styles.logPayload} numberOfLines={3}>
                  {JSON.stringify(log.payload)}
                </Text>
              ) : null}
            </View>
          ))}

          {hasMore ? (
            <TouchableOpacity
              style={styles.loadMoreBtn}
              onPress={() =>
                void onLoadPage({ actionFilter, dateRange, reset: false })
              }
              disabled={loadingMore}
            >
              {loadingMore ? (
                <ActivityIndicator size="small" color={adminTheme.accent} />
              ) : (
                <Text style={styles.loadMoreText}>Load more</Text>
              )}
            </TouchableOpacity>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: adminTheme.background
  },
  content: {
    paddingHorizontal: 14,
    paddingTop: 12
  },
  backBar: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.accentSoft,
    borderWidth: 1,
    borderColor: adminTheme.accentBorder,
    marginBottom: 12
  },
  backText: {
    fontSize: 12,
    fontWeight: '700',
    color: adminTheme.accent
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: adminTheme.radii.md,
    backgroundColor: adminTheme.dangerBg,
    borderWidth: 1,
    borderColor: adminTheme.dangerBorder,
    marginBottom: 12
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: adminTheme.danger
  },
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.accent
  },
  retryBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: adminTheme.accentText
  },
  pageTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  pageSub: {
    fontSize: 12,
    color: adminTheme.textSecondary,
    marginTop: 2,
    marginBottom: 12
  },
  filterGroupLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: adminTheme.textMuted,
    letterSpacing: 0.6,
    marginBottom: 6
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12
  },
  actionScroll: {
    gap: 6,
    paddingBottom: 12
  },
  filterChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: adminTheme.radii.pill,
    backgroundColor: adminTheme.surface,
    borderWidth: 1,
    borderColor: adminTheme.border
  },
  filterChipActive: {
    backgroundColor: adminTheme.accent,
    borderColor: adminTheme.accent
  },
  filterText: {
    fontSize: 11,
    fontWeight: '700',
    color: adminTheme.textSecondary
  },
  filterTextActive: {
    color: adminTheme.accentText,
    fontWeight: '800'
  },
  loader: {
    marginVertical: 20
  },
  emptyCard: {
    backgroundColor: adminTheme.surface,
    borderRadius: adminTheme.radii.lg,
    borderWidth: 1,
    borderColor: adminTheme.border,
    padding: 28,
    alignItems: 'center',
    gap: 4
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: adminTheme.textPrimary
  },
  emptySub: {
    fontSize: 12,
    color: adminTheme.textSecondary
  },
  logCard: {
    backgroundColor: adminTheme.surface,
    borderRadius: adminTheme.radii.md,
    borderWidth: 1,
    borderColor: adminTheme.border,
    padding: 12,
    marginBottom: 10
  },
  logHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  logAction: {
    fontSize: 12,
    fontWeight: '800',
    color: adminTheme.accent
  },
  logTime: {
    fontSize: 10,
    color: adminTheme.textMuted
  },
  logEntity: {
    fontSize: 12,
    color: adminTheme.textSecondary,
    marginTop: 4
  },
  logPayload: {
    fontSize: 11,
    color: adminTheme.textMuted,
    marginTop: 5
  },
  loadMoreBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: adminTheme.radii.md,
    backgroundColor: adminTheme.surface,
    borderWidth: 1,
    borderColor: adminTheme.accentBorder,
    marginTop: 4
  },
  loadMoreText: {
    fontSize: 13,
    fontWeight: '700',
    color: adminTheme.accent
  }
});
