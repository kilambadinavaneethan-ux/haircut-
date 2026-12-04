import React from 'react';
import { StyleSheet } from 'react-native';
import { Service } from '@quickcut/shared';
import { AppText, Button, Card } from '@quickcut/ui';

interface JoinQueueFooterProps {
  hasActiveTicket: boolean;
  activeTicketNumber?: number;
  activeShopName?: string;
  isQueuePaused: boolean;
  selectedService?: Service;
  selectedServiceId: string | null;
  isJoining: boolean;
  onJoinQueue: () => void;
}

export function JoinQueueFooter({
  hasActiveTicket,
  activeTicketNumber,
  activeShopName,
  isQueuePaused,
  selectedService,
  selectedServiceId,
  isJoining,
  onJoinQueue
}: JoinQueueFooterProps) {
  if (hasActiveTicket) {
    return (
      <Card muted style={styles.activeWarningCard}>
        <AppText variant="body" weight="700">
          Ticket #{activeTicketNumber} Active
        </AppText>
        <AppText variant="caption" color="secondary">
          At {activeShopName || 'another shop'} • Complete or leave it to join here
        </AppText>
      </Card>
    );
  }

  if (isQueuePaused) {
    return (
      <Button
        label="Queue Temporarily Paused"
        variant="outline"
        icon="pause-circle-outline"
        disabled
        fullWidth
        onPress={() => undefined}
      />
    );
  }

  return (
    <Button
      label={`Join Queue${selectedService ? ` • ₹${selectedService.price}` : ''}`}
      variant="primary"
      size="lg"
      iconRight="arrow-forward"
      loading={isJoining}
      disabled={!selectedServiceId}
      fullWidth
      onPress={onJoinQueue}
    />
  );
}

const styles = StyleSheet.create({
  activeWarningCard: {
    gap: 2
  }
});
