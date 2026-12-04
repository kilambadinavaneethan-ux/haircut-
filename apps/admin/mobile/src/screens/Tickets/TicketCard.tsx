import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SupportTicket } from '@quickcut/shared';
import { AppText, Button, Card, StatusPill, useTheme } from '@quickcut/ui';
import { formatShortDateTime } from '../../utils/adminUtils';

interface TicketCardProps {
  ticket: SupportTicket;
  onResolveTicket: (ticketId: string) => Promise<void>;
}

export function TicketCard({ ticket, onResolveTicket }: TicketCardProps) {
  const theme = useTheme();
  const isResolved = ticket.status === 'resolved' || ticket.status === 'closed';

  return (
    <Card padding={14} style={styles.card}>
      <View style={styles.topRow}>
        <AppText variant="body" weight="800" color="primary" style={styles.subject}>
          {ticket.subject}
        </AppText>
        <StatusPill
          label={ticket.status.replace('_', ' ').toUpperCase()}
          tone={isResolved ? 'success' : 'warning'}
        />
      </View>

      <AppText variant="caption" color="secondary" style={styles.message}>
        {ticket.message}
      </AppText>

      <View style={[styles.footer, { borderTopColor: theme.colors.borderSubtle }]}>
        <AppText variant="micro" color="muted" style={styles.meta}>
          Priority: {(ticket.priority || 'medium').toUpperCase()} •{' '}
          {formatShortDateTime(ticket.created_at)}
        </AppText>

        {!isResolved ? (
          <Button
            label="Mark Resolved"
            variant="primary"
            size="sm"
            onPress={() => void onResolveTicket(ticket.id)}
          />
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 10
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8
  },
  subject: {
    flex: 1
  },
  message: {
    marginTop: 6
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1
  },
  meta: {
    flex: 1
  }
});
