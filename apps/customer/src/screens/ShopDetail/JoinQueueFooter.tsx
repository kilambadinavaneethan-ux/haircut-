import React from 'react';
import { StyleSheet } from 'react-native';
import { Service } from '@quickcut/shared';
import { AppText, Button, Card } from '@quickcut/ui';

interface JoinQueueFooterProps {
  fee: number | null;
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
  fee,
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
    <>
      {selectedService && fee != null ? (
        <AppText variant="caption" align="center">
          Pay ₹{selectedService.price} at the shop + ₹{fee / 100} QuickCut fee now · ₹
          {(Math.round(selectedService.price * 100) + fee) / 100} total. Your ticket appears in Live
          Queue after verification.
        </AppText>
      ) : null}
      <Button
        label={
          fee == null
            ? 'Checkout unavailable'
            : fee > 0
              ? 'Pay ₹' + fee / 100 + ' via Razorpay'
              : 'Join Queue'
        }
        variant="primary"
        size="lg"
        iconRight="arrow-forward"
        loading={isJoining}
        disabled={!selectedServiceId || fee == null || isJoining}
        fullWidth
        onPress={onJoinQueue}
      />
    </>
  );
}

const styles = StyleSheet.create({
  activeWarningCard: {
    gap: 2
  }
});
