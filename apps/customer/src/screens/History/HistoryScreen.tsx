import { Payments } from './Payments';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AppText,
  Button,
  EmptyState,
  ErrorBanner,
  LoadingState,
  Screen,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import { useVisitHistory } from '../../hooks/useVisitHistory';
import { HistoryVisitCard } from './HistoryVisitCard';

interface HistoryScreenProps {
  customerId: string;
  onBrowseShops?: () => void;
}

export function HistoryScreen({ customerId, onBrowseShops }: HistoryScreenProps) {
  const theme = useTheme();
  const { history, groupedHistory, loading, refreshing, errorMessage, onRefresh, reloadHistory } =
    useVisitHistory(customerId);

  if (loading) {
    return (
      <Screen edges={['left', 'right']}>
        <LoadingState message="Loading your visit history..." />
      </Screen>
    );
  }

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={onRefresh}
      paddingTop={12}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 32}
      edges={['left', 'right']}
    >
      <View style={styles.headerArea}>
        {onBrowseShops ? (
          <View style={styles.backRow}>
            <Button
              label="Back to Barbershops"
              variant="ghost"
              size="sm"
              icon="arrow-back"
              onPress={onBrowseShops}
            />
          </View>
        ) : null}
        <AppText variant="title" weight="800">
          Visit History
        </AppText>
        <AppText variant="caption" color="secondary">
          Past haircuts, styling sessions, and queue receipts
        </AppText>
      </View>

      <Payments customerId={customerId} refreshing={refreshing} />
      {errorMessage ? (
        <View style={styles.errorBox}>
          <ErrorBanner message={errorMessage} onRetry={reloadHistory} />
        </View>
      ) : null}

      {!errorMessage && history.length === 0 ? (
        <EmptyState
          icon="receipt-outline"
          title="No Past Visits Yet"
          subtitle="Your completed barbershop visits and queue tickets will be cataloged here once you complete a cut."
          actionLabel={onBrowseShops ? 'Browse Barbershops' : undefined}
          onAction={onBrowseShops}
        />
      ) : (
        groupedHistory.map(group => (
          <View key={group.monthYear} style={styles.groupSection}>
            <View style={styles.sectionHeaderRow}>
              <Ionicons name="calendar-outline" size={14} color={theme.colors.accent} />
              <AppText variant="caption" weight="700" color="secondary">
                {group.monthYear}
              </AppText>
            </View>

            <View style={styles.cardsStack}>
              {group.entries.map(entry => (
                <HistoryVisitCard key={entry.id} entry={entry} />
              ))}
            </View>
          </View>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerArea: {
    gap: 4,
    marginBottom: 18
  },
  backRow: {
    alignSelf: 'flex-start',
    marginBottom: 4
  },
  errorBox: {
    marginBottom: 16
  },
  groupSection: {
    marginBottom: 22
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10
  },
  cardsStack: {
    gap: 12
  }
});
