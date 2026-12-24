import React, { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { SupportTicket, TicketStatus } from '@quickcut/shared';
import {
  AppText,
  Button,
  EmptyState,
  ErrorBanner,
  FilterChips,
  Screen,
  useTabBarHeight,
  useTheme
} from '@quickcut/ui';
import { TicketCard } from './TicketCard';

export interface TicketsScreenProps {
  tickets: SupportTicket[];
  loading: boolean;
  refreshing: boolean;
  dataError: string | null;
  bottomInset: number;
  onBack?: () => void;
  onRetry: () => void;
  onRefresh: () => void;
  onResolveTicket: (ticketId: string) => Promise<void>;
}

const STATUS_OPTIONS: readonly { key: 'all' | TicketStatus; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Open' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'resolved', label: 'Resolved' }
];

const PRIORITY_OPTIONS = [
  { key: 'all' as const, label: 'All' },
  { key: 'high' as const, label: 'High' },
  { key: 'medium' as const, label: 'Medium' },
  { key: 'low' as const, label: 'Low' }
];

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
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const [statusFilter, setStatusFilter] = useState<'all' | TicketStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'high' | 'medium' | 'low'>('all');

  const filtered = useMemo(() => {
    return tickets.filter(t => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && (t.priority || 'medium').toLowerCase() !== priorityFilter) {
        return false;
      }
      return true;
    });
  }, [priorityFilter, statusFilter, tickets]);

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={onRefresh}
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
        <ErrorBanner message={dataError} onRetry={onRetry} style={styles.errorBanner} />
      ) : null}

      <AppText variant="heading" weight="800" color="primary">
        Support Desk ({tickets.length})
      </AppText>
      <AppText variant="caption" color="secondary" style={styles.pageSub}>
        Review customer disputes, shop inquiries, and resolve requests.
      </AppText>

      <AppText variant="micro" weight="800" color="muted" style={styles.groupLabel}>
        STATUS
      </AppText>
      <FilterChips
        options={STATUS_OPTIONS}
        value={statusFilter}
        onChange={setStatusFilter}
        style={styles.filterGroup}
      />

      <AppText variant="micro" weight="800" color="muted" style={styles.groupLabel}>
        PRIORITY
      </AppText>
      <FilterChips
        options={PRIORITY_OPTIONS}
        value={priorityFilter}
        onChange={setPriorityFilter}
        style={styles.filterGroup}
      />

      {loading && !refreshing ? (
        <ActivityIndicator size="small" color={theme.colors.ink} style={styles.loader} />
      ) : null}

      {filtered.length === 0 ? (
        <EmptyState
          title="No Tickets Found"
          subtitle="No support tickets match the selected filters."
          icon="help-buoy-outline"
        />
      ) : (
        filtered.map(ticket => (
          <TicketCard key={ticket.id} ticket={ticket} onResolveTicket={onResolveTicket} />
        ))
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
    marginBottom: 12
  }
});
