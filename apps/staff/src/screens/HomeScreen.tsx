import React from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { QueueEntryWithDetails, Shop } from '@quickcut/shared';
import { QueueItemCard } from '../components/QueueItemCard';
import { staffTheme } from '../theme';

interface HomeScreenProps {
  staffName: string;
  assignedShop: Shop;
  queue: QueueEntryWithDetails[];
  inChairEntry: QueueEntryWithDetails | undefined;
  waitingEntries: QueueEntryWithDetails[];
  estimatedWaitLabel: string;
  servedTodayCount: number;
  isQueuePaused: boolean;
  loadingQueue: boolean;
  refreshing: boolean;
  bottomInset: number;
  onBack?: () => void;
  onOpenProfile: () => void;
  onRefresh: () => void;
  onTogglePauseQueue: () => void;
  onOpenQRScanner: (entry: QueueEntryWithDetails | null) => void;
  onOpenWalkinModal: () => void;
  onStartService: (entry: QueueEntryWithDetails) => void;
  onCompleteService: (entry: QueueEntryWithDetails) => void;
  onMarkCancelled: (entry: QueueEntryWithDetails) => void;
  onMarkNoShow: (entry: QueueEntryWithDetails) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'QC';
  return parts
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

export function HomeScreen({
  staffName,
  assignedShop,
  queue,
  inChairEntry,
  waitingEntries,
  estimatedWaitLabel,
  servedTodayCount,
  isQueuePaused,
  loadingQueue,
  refreshing,
  bottomInset,
  onBack,
  onOpenProfile,
  onRefresh,
  onTogglePauseQueue,
  onOpenQRScanner,
  onOpenWalkinModal,
  onStartService,
  onCompleteService,
  onMarkCancelled,
  onMarkNoShow
}: HomeScreenProps) {
  const firstName = staffName.trim().split(/\s+/)[0] || 'Barber';
  const initials = getInitials(staffName);

  const renderListHeader = () => (
    <View style={styles.listHeaderWrapper}>
      {/* 2x2 Live Dashboard Statistics */}
      <View style={styles.statsGrid}>
        <View style={styles.statCard}>
          <View style={styles.statIconRow}>
            <Ionicons name="people-outline" size={16} color={staffTheme.accent} />
            <Text style={styles.statLabel}>Customers Waiting</Text>
          </View>
          <Text style={styles.statValue}>{waitingEntries.length}</Text>
        </View>

        <View style={styles.statCard}>
          <View style={styles.statIconRow}>
            <Ionicons name="time-outline" size={16} color={staffTheme.accent} />
            <Text style={styles.statLabel}>Est. Wait Time</Text>
          </View>
          <Text style={styles.statValueSmall} numberOfLines={1}>
            {estimatedWaitLabel}
          </Text>
        </View>

        <View style={styles.statCard}>
          <View style={styles.statIconRow}>
            <Ionicons name="checkmark-done-outline" size={16} color={staffTheme.success} />
            <Text style={styles.statLabel}>Served Today</Text>
          </View>
          <Text style={styles.statValue}>{servedTodayCount}</Text>
        </View>

        <TouchableOpacity
          style={[
            styles.statCard,
            isQueuePaused ? styles.statCardPaused : styles.statCardOpen
          ]}
          onPress={onTogglePauseQueue}
          activeOpacity={0.85}
        >
          <View style={styles.statIconRow}>
            <Ionicons
              name={isQueuePaused ? 'pause-circle-outline' : 'radio-button-on'}
              size={16}
              color={isQueuePaused ? staffTheme.danger : staffTheme.success}
            />
            <Text style={styles.statLabel}>Queue Status</Text>
          </View>
          <Text
            style={[
              styles.statValueSmall,
              { color: isQueuePaused ? staffTheme.danger : staffTheme.success }
            ]}
          >
            {isQueuePaused ? 'Paused' : 'Open'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Quick Action Bar */}
      <View style={styles.actionsGrid}>
        <TouchableOpacity
          style={styles.primaryActionBtn}
          onPress={onOpenWalkinModal}
          activeOpacity={0.85}
        >
          <Ionicons name="person-add-outline" size={17} color={staffTheme.accentText} />
          <Text style={styles.primaryActionText}>Add Walk-in</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.secondaryActionBtn}
          onPress={() => onOpenQRScanner(null)}
          activeOpacity={0.85}
        >
          <Ionicons name="qr-code-outline" size={17} color={staffTheme.accent} />
          <Text style={styles.secondaryActionText}>Scan QR</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.iconActionBtn}
          onPress={onTogglePauseQueue}
          activeOpacity={0.85}
          accessibilityLabel={isQueuePaused ? 'Resume Queue' : 'Pause Queue'}
        >
          <Ionicons
            name={isQueuePaused ? 'play-outline' : 'pause-outline'}
            size={18}
            color={isQueuePaused ? staffTheme.success : staffTheme.warning}
          />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.iconActionBtn}
          onPress={onRefresh}
          activeOpacity={0.85}
          accessibilityLabel="Refresh Queue"
        >
          {refreshing || loadingQueue ? (
            <ActivityIndicator size="small" color={staffTheme.accent} />
          ) : (
            <Ionicons name="refresh-outline" size={18} color={staffTheme.textPrimary} />
          )}
        </TouchableOpacity>
      </View>

      {/* Paused Notice Banner */}
      {isQueuePaused && (
        <View style={styles.pausedBanner}>
          <Ionicons name="pause-circle" size={18} color={staffTheme.danger} />
          <Text style={styles.pausedBannerText}>
            Queue is paused for incoming online bookings
          </Text>
          <TouchableOpacity
            style={styles.resumeBannerBtn}
            onPress={onTogglePauseQueue}
          >
            <Text style={styles.resumeBannerBtnText}>Resume</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Currently In Chair */}
      {inChairEntry && (
        <View style={styles.sectionContainer}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <View style={styles.greenDot} />
              <Text style={styles.sectionTitle}>CURRENTLY IN CHAIR</Text>
            </View>
          </View>
          <QueueItemCard
            entry={inChairEntry}
            isNextUp={false}
            isInChair={true}
            onStartService={onStartService}
            onCompleteService={onCompleteService}
            onMarkCancelled={onMarkCancelled}
            onMarkNoShow={onMarkNoShow}
            onOpenQRCheckIn={(entry) => onOpenQRScanner(entry)}
          />
        </View>
      )}

      {/* Waiting Queue Header */}
      <View style={styles.sectionHeader}>
        <View style={styles.sectionTitleRow}>
          <View style={styles.goldDot} />
          <Text style={styles.sectionTitle}>TODAY&apos;S WAITING QUEUE</Text>
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>{waitingEntries.length}</Text>
          </View>
        </View>
      </View>
    </View>
  );

  const renderEmptyComponent = () => {
    if (loadingQueue && queue.length === 0) {
      return (
        <View style={styles.skeletonContainer}>
          <View style={styles.skeletonCard}>
            <View style={styles.skeletonHeader} />
            <View style={styles.skeletonLineShort} />
            <View style={styles.skeletonLineLong} />
          </View>
          <Text style={styles.skeletonText}>Loading station queue...</Text>
        </View>
      );
    }

    if (!inChairEntry) {
      return (
        <View style={styles.emptyContainer}>
          <View style={styles.emptyIconCircle}>
            <Ionicons name="people-outline" size={34} color={staffTheme.textMuted} />
          </View>
          <Text style={styles.emptyTitle}>No customers waiting</Text>
          <Text style={styles.emptySubtitle}>
            Queue is clear. Add walk-ins or wait for incoming online bookings.
          </Text>
          <TouchableOpacity
            style={styles.emptyAddBtn}
            onPress={onOpenWalkinModal}
            activeOpacity={0.85}
          >
            <Ionicons name="person-add-outline" size={16} color={staffTheme.accent} />
            <Text style={styles.emptyAddBtnText}>Add Walk-in</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return null;
  };

  return (
    <View style={styles.screen}>
      {/* Brand + Greeting Header */}
      <View style={styles.header}>
        <View style={styles.headerLeftRow}>
          {onBack && (
            <TouchableOpacity
              style={styles.headerBackBtn}
              onPress={onBack}
              activeOpacity={0.75}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="arrow-back" size={16} color={staffTheme.accent} />
              <Text style={styles.headerBackBtnText}>Apps</Text>
            </TouchableOpacity>
          )}

          <View style={styles.headerTextCol}>
            <View style={styles.brandRow}>
              <Text style={styles.brandText}>QuickCut</Text>
              <View style={styles.brandDot} />
              <View
                style={[
                  styles.statusBadge,
                  isQueuePaused ? styles.statusBadgePaused : styles.statusBadgeOpen
                ]}
              >
                <View
                  style={[
                    styles.statusDot,
                    { backgroundColor: isQueuePaused ? staffTheme.danger : staffTheme.success }
                  ]}
                />
                <Text
                  style={[
                    styles.statusBadgeText,
                    { color: isQueuePaused ? staffTheme.danger : staffTheme.success }
                  ]}
                >
                  {isQueuePaused ? 'Paused' : 'Active'}
                </Text>
              </View>
            </View>
            <Text style={styles.greetingText} numberOfLines={1}>
              Hello, {firstName}
            </Text>
            <Text style={styles.shopSubtitle} numberOfLines={1}>
              {assignedShop.name}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.avatarBtn}
          onPress={onOpenProfile}
          activeOpacity={0.8}
          accessibilityLabel="Open Staff Profile"
        >
          <Text style={styles.avatarText}>{initials}</Text>
        </TouchableOpacity>
      </View>

      {/* Queue List */}
      <FlatList
        data={waitingEntries}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => (
          <QueueItemCard
            entry={item}
            isNextUp={index === 0 && !inChairEntry}
            isInChair={false}
            queuePosition={index + 1}
            onStartService={onStartService}
            onCompleteService={onCompleteService}
            onMarkCancelled={onMarkCancelled}
            onMarkNoShow={onMarkNoShow}
            onOpenQRCheckIn={(entry) => onOpenQRScanner(entry)}
          />
        )}
        ListHeaderComponent={renderListHeader}
        ListEmptyComponent={renderEmptyComponent}
        ListFooterComponent={<View style={{ height: Math.max(bottomInset, 10) + 96 }} />}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={staffTheme.accent}
            colors={[staffTheme.accent]}
          />
        }
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: staffTheme.background
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: staffTheme.surface,
    borderBottomWidth: 1,
    borderBottomColor: staffTheme.borderSubtle
  },
  headerLeftRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginRight: 12
  },
  headerBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 9,
    borderRadius: staffTheme.radii.sm,
    backgroundColor: staffTheme.accentSoft,
    borderWidth: 1,
    borderColor: staffTheme.accentBorder,
    gap: 4
  },
  headerBackBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: staffTheme.accent
  },
  headerTextCol: {
    flex: 1
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  brandText: {
    fontSize: 13,
    fontWeight: '800',
    color: staffTheme.accent,
    letterSpacing: 0.4
  },
  brandDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: staffTheme.accent
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: staffTheme.radii.pill,
    borderWidth: 1,
    gap: 5
  },
  statusBadgeOpen: {
    backgroundColor: staffTheme.successBg,
    borderColor: staffTheme.successBorder
  },
  statusBadgePaused: {
    backgroundColor: staffTheme.dangerBg,
    borderColor: staffTheme.dangerBorder
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '700'
  },
  greetingText: {
    fontSize: 20,
    fontWeight: '800',
    color: staffTheme.textPrimary,
    marginTop: 2
  },
  shopSubtitle: {
    fontSize: 12,
    color: staffTheme.textSecondary,
    marginTop: 1
  },
  avatarBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: staffTheme.surface2,
    borderWidth: 1.5,
    borderColor: staffTheme.accent,
    alignItems: 'center',
    justifyContent: 'center'
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '800',
    color: staffTheme.accent
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 14
  },
  listHeaderWrapper: {
    marginBottom: 4
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14
  },
  statCard: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: staffTheme.surface,
    borderRadius: staffTheme.radii.lg,
    borderWidth: 1,
    borderColor: staffTheme.border,
    padding: 12,
    ...staffTheme.shadow.sm
  },
  statCardOpen: {
    borderColor: staffTheme.successBorder
  },
  statCardPaused: {
    borderColor: staffTheme.dangerBorder
  },
  statIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: staffTheme.textMuted
  },
  statValue: {
    fontSize: 22,
    fontWeight: '800',
    color: staffTheme.textPrimary
  },
  statValueSmall: {
    fontSize: 16,
    fontWeight: '800',
    color: staffTheme.textPrimary,
    marginTop: 2
  },
  actionsGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14
  },
  primaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: staffTheme.accent,
    borderRadius: staffTheme.radii.md,
    paddingVertical: 11,
    paddingHorizontal: 10,
    gap: 6
  },
  primaryActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: staffTheme.accentText
  },
  secondaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: staffTheme.surface,
    borderRadius: staffTheme.radii.md,
    borderWidth: 1,
    borderColor: staffTheme.accentBorder,
    paddingVertical: 11,
    paddingHorizontal: 10,
    gap: 6
  },
  secondaryActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: staffTheme.accent
  },
  iconActionBtn: {
    width: 42,
    height: 42,
    borderRadius: staffTheme.radii.md,
    backgroundColor: staffTheme.surface,
    borderWidth: 1,
    borderColor: staffTheme.border,
    alignItems: 'center',
    justifyContent: 'center'
  },
  pausedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: staffTheme.dangerBg,
    borderWidth: 1,
    borderColor: staffTheme.dangerBorder,
    borderRadius: staffTheme.radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
    gap: 8
  },
  pausedBannerText: {
    flex: 1,
    color: staffTheme.danger,
    fontSize: 12,
    fontWeight: '600'
  },
  resumeBannerBtn: {
    backgroundColor: staffTheme.danger,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6
  },
  resumeBannerBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700'
  },
  sectionContainer: {
    marginBottom: 14
  },
  sectionHeader: {
    marginBottom: 10,
    marginTop: 4
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  greenDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: staffTheme.success
  },
  goldDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: staffTheme.accent
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: staffTheme.textSecondary,
    letterSpacing: 1
  },
  countBadge: {
    backgroundColor: staffTheme.surface2,
    paddingHorizontal: 8,
    paddingVertical: 1,
    borderRadius: 10
  },
  countBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: staffTheme.accent
  },
  emptyContainer: {
    backgroundColor: staffTheme.surface,
    borderRadius: staffTheme.radii.lg,
    borderWidth: 1,
    borderColor: staffTheme.border,
    padding: 28,
    alignItems: 'center',
    marginTop: 4
  },
  emptyIconCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: staffTheme.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: staffTheme.textPrimary
  },
  emptySubtitle: {
    fontSize: 13,
    color: staffTheme.textMuted,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
    maxWidth: 260
  },
  emptyAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: staffTheme.accentSoft,
    borderWidth: 1,
    borderColor: staffTheme.accentBorder,
    borderRadius: staffTheme.radii.sm,
    paddingHorizontal: 14,
    paddingVertical: 9,
    marginTop: 16,
    gap: 6
  },
  emptyAddBtnText: {
    color: staffTheme.accent,
    fontSize: 13,
    fontWeight: '700'
  },
  skeletonContainer: {
    gap: 12,
    marginTop: 8,
    alignItems: 'center'
  },
  skeletonCard: {
    width: '100%',
    backgroundColor: staffTheme.surface,
    borderRadius: staffTheme.radii.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: staffTheme.border,
    gap: 10
  },
  skeletonHeader: {
    width: '40%',
    height: 16,
    backgroundColor: staffTheme.surface2,
    borderRadius: 4
  },
  skeletonLineShort: {
    width: '60%',
    height: 12,
    backgroundColor: staffTheme.surface2,
    borderRadius: 4
  },
  skeletonLineLong: {
    width: '100%',
    height: 36,
    backgroundColor: staffTheme.surface2,
    borderRadius: 8,
    marginTop: 6
  },
  skeletonText: {
    fontSize: 13,
    color: staffTheme.textMuted,
    marginTop: 8
  }
});
