import React, { useMemo, useState } from 'react';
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
import { SupportTicket, TicketStatus } from '@quickcut/shared';
import { adminTheme } from '../theme';
import { FLOATING_TAB_BAR_HEIGHT } from '../components/FloatingTabBar';
import { formatShortDateTime } from '../utils/adminUtils';

export interface TicketsScreenProps {
  tickets: SupportTicket[];
  loading: boolean;
  refreshing: boolean;
  dataError: string | null;
  bottomInset: number;
  onBack: () => void;
  onRetry: () => void;
  onRefresh: () => void;
  onResolveTicket: (ticketId: string) => Promise<void>;
}

export function TicketsScreen({
  tickets,
  loading,
  refreshing,
  dataError,
  bottomInset,
  onBack,
  onRetry,
  onRefresh,
  onResolveTicket
}: TicketsScreenProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | TicketStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<
    'all' | 'high' | 'medium' | 'low'
  >('all');

  const filtered = useMemo(() => {
    return tickets.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (
        priorityFilter !== 'all' &&
        (t.priority || 'medium').toLowerCase() !== priorityFilter
      ) {
        return false;
      }
      return true;
    });
  }, [priorityFilter, statusFilter, tickets]);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: FLOATING_TAB_BAR_HEIGHT + bottomInset + 24 }
      ]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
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
          <TouchableOpacity style={styles.retryBtn} onPress={onRetry}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <Text style={styles.pageTitle}>Support Desk ({tickets.length})</Text>
      <Text style={styles.pageSub}>
        Review customer disputes, shop inquiries, and resolve requests.
      </Text>

      <Text style={styles.filterGroupLabel}>STATUS</Text>
      <View style={styles.filterRow}>
        {(
          [
            { key: 'all', label: 'All' },
            { key: 'open', label: 'Open' },
            { key: 'in_progress', label: 'In Progress' },
            { key: 'resolved', label: 'Resolved' }
          ] as const
        ).map((item) => {
          const active = statusFilter === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => setStatusFilter(item.key)}
            >
              <Text
                style={[
                  styles.filterText,
                  active && styles.filterTextActive
                ]}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={styles.filterGroupLabel}>PRIORITY</Text>
      <View style={styles.filterRow}>
        {(['all', 'high', 'medium', 'low'] as const).map((p) => {
          const active = priorityFilter === p;
          return (
            <TouchableOpacity
              key={p}
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => setPriorityFilter(p)}
            >
              <Text
                style={[
                  styles.filterText,
                  active && styles.filterTextActive
                ]}
              >
                {p.charAt(0).toUpperCase() + p.slice(1)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading && !refreshing ? (
        <ActivityIndicator
          size="small"
          color={adminTheme.accent}
          style={styles.loader}
        />
      ) : null}

      {filtered.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No Tickets Found</Text>
          <Text style={styles.emptySub}>
            No support tickets match the selected filters.
          </Text>
        </View>
      ) : (
        filtered.map((t) => {
          const isResolved = t.status === 'resolved' || t.status === 'closed';
          return (
            <View key={t.id} style={styles.ticketCard}>
              <View style={styles.ticketTop}>
                <Text style={styles.ticketSubject}>{t.subject}</Text>
                <View
                  style={[
                    styles.statusPill,
                    isResolved ? styles.statusDone : styles.statusOpen
                  ]}
                >
                  <Text
                    style={[
                      styles.statusText,
                      {
                        color: isResolved
                          ? adminTheme.success
                          : adminTheme.warning
                      }
                    ]}
                  >
                    {t.status.replace('_', ' ').toUpperCase()}
                  </Text>
                </View>
              </View>

              <Text style={styles.ticketMessage}>{t.message}</Text>

              <View style={styles.ticketFooter}>
                <Text style={styles.ticketMeta}>
                  Priority: {(t.priority || 'medium').toUpperCase()} •{' '}
                  {formatShortDateTime(t.created_at)}
                </Text>

                {!isResolved ? (
                  <TouchableOpacity
                    style={styles.resolveBtn}
                    onPress={() => void onResolveTicket(t.id)}
                  >
                    <Text style={styles.resolveBtnText}>Mark Resolved</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          );
        })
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
    marginBottom: 5
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12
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
    marginBottom: 12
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
  ticketCard: {
    backgroundColor: adminTheme.surface,
    borderRadius: adminTheme.radii.lg,
    borderWidth: 1,
    borderColor: adminTheme.border,
    padding: 13,
    marginBottom: 10
  },
  ticketTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8
  },
  ticketSubject: {
    flex: 1,
    fontSize: 14,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: adminTheme.radii.pill,
    borderWidth: 1
  },
  statusDone: {
    backgroundColor: adminTheme.successBg,
    borderColor: adminTheme.successBorder
  },
  statusOpen: {
    backgroundColor: adminTheme.warningBg,
    borderColor: adminTheme.warningBorder
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800'
  },
  ticketMessage: {
    fontSize: 12,
    color: adminTheme.textSecondary,
    marginTop: 6,
    lineHeight: 18
  },
  ticketFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 10,
    paddingTop: 9,
    borderTopWidth: 1,
    borderTopColor: adminTheme.borderSubtle
  },
  ticketMeta: {
    flex: 1,
    fontSize: 11,
    color: adminTheme.textMuted
  },
  resolveBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.success
  },
  resolveBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: adminTheme.accentText
  }
});
