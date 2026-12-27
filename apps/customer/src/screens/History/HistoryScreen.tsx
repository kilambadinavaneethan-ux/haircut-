import React, { useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, ErrorBanner, useTabBarHeight, useTheme } from '@quickcut/ui';
import { TrimlyLoader } from '../../components/loading';
import { useSmartNavigation } from '../../components/navigation';
import { useVisitHistory } from '../../hooks/useVisitHistory';
import {
  type HistoryMonthSection,
  type HistoryReviewData,
  type HistoryTabKey,
  type UnifiedBookingRecord
} from '../../utils/historyUi';
import { HistoryVisitCard } from './HistoryVisitCard';
import { RatingBottomSheet } from './RatingBottomSheet';
import { VisitDetailsSheet } from './VisitDetailsSheet';

interface HistoryScreenProps {
  customerId: string;
  refreshKey?: number;
  favouriteSalonIds?: readonly string[];
  onToggleFavouriteSalon?: (shopId: string) => void;
  onNavigateToLiveQueue?: () => void;
  onRebookShop?: (
    shopId: string,
    preferredServiceIds?: string[],
    mode?: 'live_queue' | 'appointment'
  ) => Promise<void> | void;
}

const EMPTY_MESSAGES: Record<HistoryTabKey, string> = {
  upcoming: 'No upcoming appointments',
  completed: 'No completed visits yet',
  cancelled: 'No cancelled bookings'
};

export function HistoryScreen({
  customerId,
  refreshKey = 0,
  favouriteSalonIds = [],
  onToggleFavouriteSalon,
  onNavigateToLiveQueue,
  onRebookShop
}: HistoryScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const smartNav = useSmartNavigation();
  const [activeTab, setActiveTab] = useState<HistoryTabKey>('upcoming');
  const [selectedRecordKey, setSelectedRecordKey] = useState<string | null>(null);
  const [ratingRecordKey, setRatingRecordKey] = useState<string | null>(null);

  const {
    upcomingCount,
    upcomingSections,
    completedSections,
    cancelledSections,
    findRecordByKey,
    loading,
    refreshing,
    loadingMore,
    hasMoreHistory,
    errorMessage,
    onRefresh,
    loadMore,
    reloadHistory,
    updateReviewLocally,
    markOrderExpiredLocally
  } = useVisitHistory(customerId, refreshKey);

  const activeSections = useMemo<HistoryMonthSection[]>(() => {
    if (activeTab === 'upcoming') return upcomingSections;
    if (activeTab === 'completed') return completedSections;
    return cancelledSections;
  }, [activeTab, cancelledSections, completedSections, upcomingSections]);

  const selectedRecord = useMemo(
    () => findRecordByKey(selectedRecordKey),
    [findRecordByKey, selectedRecordKey]
  );

  const ratingRecord = useMemo(
    () => findRecordByKey(ratingRecordKey),
    [findRecordByKey, ratingRecordKey]
  );

  const tabs: { key: HistoryTabKey; label: string }[] = useMemo(
    () => [
      {
        key: 'upcoming',
        label: upcomingCount > 0 ? `Upcoming (${upcomingCount})` : 'Upcoming'
      },
      { key: 'completed', label: 'Completed' },
      { key: 'cancelled', label: 'Cancelled' }
    ],
    [upcomingCount]
  );

  const bottomListPadding = tabBarHeight + Math.max(insets.bottom, 12) + 24;

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        <View style={styles.header}>
          <AppText variant="title" weight="800">
            Bookings & History
          </AppText>
        </View>
        <TrimlyLoader type="section" context="appointments" message="Loading bookings..." />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* Compact Header */}
      <View style={styles.header}>
        <AppText variant="title" weight="800">
          Bookings & History
        </AppText>
      </View>

      {/* Three Compact Category Tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, flexShrink: 0 }}
        contentContainerStyle={[
          styles.tabsBar,
          {
            borderBottomColor: theme.colors.borderSubtle
          }
        ]}
      >
        {tabs.map(tab => {
          const selected = activeTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              activeOpacity={0.75}
              onPress={() => setActiveTab(tab.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              style={[
                styles.tabButton,
                {
                  borderBottomColor: selected ? theme.colors.ink : 'transparent'
                }
              ]}
            >
              <AppText
                variant="caption"
                weight={selected ? '800' : '600'}
                color={selected ? 'ink' : 'secondary'}
              >
                {tab.label}
              </AppText>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {errorMessage ? (
        <View style={styles.errorWrap}>
          <ErrorBanner message={errorMessage} onRetry={reloadHistory} />
        </View>
      ) : null}

      <SectionList<UnifiedBookingRecord, HistoryMonthSection>
        sections={activeSections}
        keyExtractor={item => item.uniqueKey}
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={e => {
          smartNav.reportScrollY(e.nativeEvent.contentOffset.y, 'history');
        }}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: bottomListPadding },
          activeSections.length === 0 && styles.emptyListContainer
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.ink}
            colors={[theme.colors.ink]}
          />
        }
        onEndReached={() => {
          if (activeTab !== 'upcoming' && hasMoreHistory && !loadingMore) {
            void loadMore();
          }
        }}
        onEndReachedThreshold={0.4}
        renderSectionHeader={({ section }) =>
          section.title ? (
            <View style={styles.monthHeader}>
              <Ionicons name="calendar-outline" size={14} color={theme.colors.accent} />
              <AppText variant="caption" weight="700" color="secondary">
                {section.title}
              </AppText>
            </View>
          ) : null
        }
        renderItem={({ item }) => (
          <View style={styles.itemGap}>
            <HistoryVisitCard
              record={item}
              onPress={rec => setSelectedRecordKey(rec.uniqueKey)}
              onRatePress={rec => setRatingRecordKey(rec.uniqueKey)}
            />
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <AppText variant="body" weight="600" color="secondary" align="center">
              {EMPTY_MESSAGES[activeTab]}
            </AppText>
          </View>
        }
        ListFooterComponent={
          loadingMore && activeTab !== 'upcoming' ? (
            <View style={styles.loadingMoreWrap}>
              <TrimlyLoader
                type="inline"
                context="appointments"
                size={26}
                showMessage={false}
                colorOverride={theme.colors.ink}
              />
            </View>
          ) : undefined
        }
      />

      <VisitDetailsSheet
        visible={selectedRecord !== null}
        record={selectedRecord}
        onClose={() => setSelectedRecordKey(null)}
        onOpenRating={rec => setRatingRecordKey(rec.uniqueKey)}
        onAppointmentCancelled={reloadHistory}
        onPaymentUpdated={reloadHistory}
        onOrderCancelledLocally={markOrderExpiredLocally}
        onNavigateToLiveQueue={onNavigateToLiveQueue}
        favouriteSalonIds={favouriteSalonIds}
        onToggleFavouriteSalon={onToggleFavouriteSalon}
        onRebookShop={onRebookShop}
      />

      <RatingBottomSheet
        visible={ratingRecord !== null}
        record={ratingRecord}
        onClose={() => setRatingRecordKey(null)}
        onReviewSaved={(queueId: string, review: HistoryReviewData) => {
          updateReviewLocally(queueId, review);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8
  },
  tabsBar: {
    flexGrow: 1,
    flexDirection: 'row',
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12
  },
  tabButton: {
    flexGrow: 1,
    paddingHorizontal: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    minHeight: 44,
    borderBottomWidth: 2.5
  },
  errorWrap: {
    paddingHorizontal: 16,
    paddingTop: 12
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 12
  },
  emptyListContainer: {
    flexGrow: 1,
    justifyContent: 'center'
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    marginBottom: 8
  },
  itemGap: {
    marginBottom: 10
  },
  emptyBox: {
    paddingVertical: 48,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center'
  },
  loadingMoreWrap: {
    paddingVertical: 16,
    alignItems: 'center'
  }
});
