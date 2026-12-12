import React from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { getSupabaseClient, QueueEntryWithDetails, Shop } from '@quickcut/shared';
import {
  AppText,
  Button,
  EmptyState,
  ErrorBanner,
  IconButton,
  LoadingState,
  Screen,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT
} from '@quickcut/ui';
import { QueueItemCard } from '../../components/QueueItemCard';
import { HomeHeroCard } from './HomeHeroCard';

export interface HomeScreenProps {
  chair: string | null;
  available: boolean;
  reload: () => Promise<void>;
  staffName: string;
  assignedShop: Shop;
  inChairEntry: QueueEntryWithDetails | null;
  waitingEntries: QueueEntryWithDetails[];
  estimatedWaitLabel: string;
  servedTodayCount: number;
  isQueuePaused: boolean;
  loadingQueue: boolean;
  refreshing: boolean;
  queueError: string | null;
  onBack?: () => void;
  onRefresh: () => void;
  onTogglePauseQueue: () => void;
  onOpenQRScanner: (entry: QueueEntryWithDetails | null) => void;
  onOpenWalkinModal: () => void;
  onStartService: (entry: QueueEntryWithDetails) => void;
  onCompleteService: (entry: QueueEntryWithDetails) => void;
  onMarkCancelled: (entry: QueueEntryWithDetails) => void;
  onMarkNoShow: (entry: QueueEntryWithDetails) => void;
}

export function HomeScreen({
  chair,
  available,
  reload,
  staffName,
  assignedShop,
  inChairEntry,
  waitingEntries,
  estimatedWaitLabel,
  servedTodayCount,
  isQueuePaused,
  loadingQueue,
  refreshing,
  queueError,
  onBack,
  onRefresh,
  onTogglePauseQueue,
  onOpenQRScanner,
  onOpenWalkinModal,
  onStartService,
  onCompleteService,
  onMarkCancelled,
  onMarkNoShow
}: HomeScreenProps) {
  async function changeShift(action: string) {
    try {
      const { error } = await (
        getSupabaseClient() as unknown as {
          rpc: (
            fn: string,
            p: Record<string, unknown>
          ) => Promise<{ error: { message: string } | null }>;
        }
      ).rpc('set_chair_state', { chair, action });
      if (error) throw Error(error.message);
      await reload();
      onRefresh();
    } catch (e) {
      Alert.alert('Chair unavailable', e instanceof Error ? e.message : 'Retry later');
    }
  }
  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={onRefresh}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 32}
      edges={['left', 'right']}
    >
      {onBack ? (
        <View style={styles.backRow}>
          <Button label="All Apps" variant="ghost" size="sm" icon="arrow-back" onPress={onBack} />
        </View>
      ) : null}

      <View style={styles.sectionGap}>
        <HomeHeroCard
          staffName={staffName}
          assignedShop={assignedShop}
          inChairEntry={inChairEntry}
          waitingCount={waitingEntries.length}
          estimatedWaitLabel={estimatedWaitLabel}
          servedTodayCount={servedTodayCount}
          isQueuePaused={isQueuePaused}
          onTogglePauseQueue={onTogglePauseQueue}
        />
      </View>

      {chair ? (
        <View style={[styles.quickActionsRow, styles.sectionGap]}>
          <Button
            label={available ? 'Take break' : 'Resume work'}
            variant="ghost"
            disabled={!!inChairEntry}
            onPress={() => void changeShift(available ? 'break' : 'resume')}
          />
          {available ? (
            <Button
              label="End shift"
              variant="ghost"
              disabled={!!inChairEntry}
              onPress={() =>
                Alert.alert('End shift?', 'New bookings will pause for your chair.', [
                  { text: 'Cancel' },
                  { text: 'End shift', onPress: () => void changeShift('shift_end') }
                ])
              }
            />
          ) : null}
        </View>
      ) : null}
      <View style={[styles.quickActionsRow, styles.sectionGap]}>
        <Button
          label="Scan customer QR"
          variant="primary"
          icon="qr-code-outline"
          onPress={() => onOpenQRScanner(null)}
          style={styles.quickActionBtn}
        />
        <Button
          label="Add walk-in"
          variant="accent"
          icon="person-add-outline"
          onPress={onOpenWalkinModal}
          style={styles.quickActionBtn}
        />
      </View>

      {queueError ? (
        <View style={styles.sectionGap}>
          <ErrorBanner message={queueError} onRetry={onRefresh} />
        </View>
      ) : null}

      {/* In Chair Section */}
      {inChairEntry ? (
        <View style={styles.sectionGap}>
          <View style={styles.sectionHeader}>
            <StatusPill label="In Chair" tone="success" icon="cut-outline" />
            <AppText variant="caption" color="secondary">
              Active service
            </AppText>
          </View>
          <QueueItemCard
            entry={inChairEntry}
            isNextUp={false}
            isInChair
            onStartService={onStartService}
            onCompleteService={onCompleteService}
            onMarkCancelled={onMarkCancelled}
            onMarkNoShow={onMarkNoShow}
            onOpenQRCheckIn={entry => onOpenQRScanner(entry)}
          />
        </View>
      ) : null}

      {/* Waiting Queue Section */}
      <View style={styles.sectionGap}>
        <View style={styles.sectionHeader}>
          <View style={styles.waitingTitleRow}>
            <AppText variant="subheading" weight="800">
              Waiting queue ({waitingEntries.length})
            </AppText>
            <StatusPill label="Live" tone="success" />
          </View>
          <IconButton
            icon="refresh"
            variant="surface"
            accessibilityLabel="Refresh queue"
            onPress={onRefresh}
          />
        </View>

        {loadingQueue && waitingEntries.length === 0 && !inChairEntry ? (
          <LoadingState message="Loading queue..." />
        ) : waitingEntries.length === 0 ? (
          <EmptyState
            icon="calendar-clear-outline"
            title={inChairEntry ? 'No one else waiting' : 'Queue is clear'}
            subtitle={
              inChairEntry
                ? 'New online bookings and walk-ins will appear here right away.'
                : 'Tap "Add walk-in" or scan a customer QR code to get started.'
            }
          />
        ) : (
          waitingEntries.map((entry, index) => (
            <QueueItemCard
              key={entry.id}
              entry={entry}
              isNextUp={index === 0}
              isInChair={false}
              queuePosition={index + 1}
              onStartService={onStartService}
              onCompleteService={onCompleteService}
              onMarkCancelled={onMarkCancelled}
              onMarkNoShow={onMarkNoShow}
              onOpenQRCheckIn={item => onOpenQRScanner(item)}
            />
          ))
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  backRow: {
    alignSelf: 'flex-start',
    marginBottom: 8
  },
  sectionGap: {
    marginBottom: 16
  },
  quickActionsRow: {
    flexDirection: 'row',
    gap: 10
  },
  quickActionBtn: {
    flex: 1
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8
  },
  waitingTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  }
});
