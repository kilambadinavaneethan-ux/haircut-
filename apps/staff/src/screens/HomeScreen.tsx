import React from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { QueueEntryWithDetails, Shop } from '@quickcut/shared';
import { staffTheme } from '../theme';
import { FLOATING_TAB_BAR_HEIGHT } from '../components/FloatingTabBar';
import { QueueItemCard } from '../components/QueueItemCard';
import { StatCard } from '../components/StatCard';

export interface HomeScreenProps {
  staffName: string;
  assignedShop: Shop;
  inChairEntry: QueueEntryWithDetails | null;
  waitingEntries: QueueEntryWithDetails[];
  estimatedWaitLabel: string;
  servedTodayCount: number;
  isQueuePaused: boolean;
  loadingQueue: boolean;
  refreshing: boolean;
  bottomInset: number;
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

function getTimeOfDayGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getFirstName(fullName: string): string {
  const trimmed = fullName.trim();
  if (!trimmed) return 'Barber';
  const [first] = trimmed.split(/\s+/);
  return first || 'Barber';
}

function parseTimeToMinutes(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  const parts = timeStr.split(':');
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

function getShopCurrentMinutes(timezone?: string | null): number {
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: timezone || undefined
    });
    const parts = formatter.formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    return (h % 24) * 60 + m;
  } catch {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }
}

export function getShopOperationalStatus(
  shop: Shop,
  isQueuePaused: boolean
): 'open' | 'paused' | 'closed' {
  const openMins = parseTimeToMinutes(shop.opening_time);
  const closeMins = parseTimeToMinutes(shop.closing_time);

  if (openMins !== null && closeMins !== null) {
    const currentMins = getShopCurrentMinutes(shop.timezone);
    const isOpenNow =
      closeMins >= openMins
        ? currentMins >= openMins && currentMins < closeMins
        : currentMins >= openMins || currentMins < closeMins;

    if (!isOpenNow) {
      return 'closed';
    }
  }

  return isQueuePaused ? 'paused' : 'open';
}

export function HomeScreen({
  staffName,
  assignedShop,
  inChairEntry,
  waitingEntries,
  estimatedWaitLabel,
  servedTodayCount,
  isQueuePaused,
  loadingQueue,
  refreshing,
  bottomInset,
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
  const greeting = getTimeOfDayGreeting();
  const firstName = getFirstName(staffName);
  const shopStatus = getShopOperationalStatus(assignedShop, isQueuePaused);

  const statusConfig =
    shopStatus === 'closed'
      ? {
          label: 'Closed',
          dotColor: staffTheme.textMuted,
          textColor: staffTheme.textSecondary,
          bgColor: staffTheme.surface2,
          borderColor: staffTheme.border
        }
      : shopStatus === 'paused'
      ? {
          label: 'Paused',
          dotColor: staffTheme.warning,
          textColor: staffTheme.warning,
          bgColor: staffTheme.warningBg,
          borderColor: staffTheme.warningBorder
        }
      : {
          label: 'Open',
          dotColor: staffTheme.success,
          textColor: staffTheme.success,
          bgColor: staffTheme.successBg,
          borderColor: staffTheme.successBorder
        };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: FLOATING_TAB_BAR_HEIGHT + bottomInset + 28 }
      ]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={staffTheme.accent}
          colors={[staffTheme.accent]}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      {/* Optional Dev Switcher */}
      {onBack ? (
        <TouchableOpacity
          style={styles.devBackBtn}
          onPress={onBack}
          activeOpacity={0.8}
        >
          <Ionicons name="arrow-back" size={14} color={staffTheme.accent} />
          <Text style={styles.devBackText}>All Apps</Text>
        </TouchableOpacity>
      ) : null}

      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.greetingText} numberOfLines={1}>
            {greeting}, {firstName}
          </Text>
          <Text style={styles.shopName} numberOfLines={1}>
            {assignedShop.name}
          </Text>

          <View
            style={[
              styles.statusPill,
              {
                backgroundColor: statusConfig.bgColor,
                borderColor: statusConfig.borderColor
              }
            ]}
          >
            <View
              style={[
                styles.statusDot,
                { backgroundColor: statusConfig.dotColor }
              ]}
            />
            <Text
              style={[styles.statusPillText, { color: statusConfig.textColor }]}
            >
              {statusConfig.label}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={[
            styles.pauseHeaderBtn,
            isQueuePaused
              ? styles.resumeHeaderBtn
              : styles.pauseHeaderBtnActive
          ]}
          onPress={onTogglePauseQueue}
          activeOpacity={0.85}
        >
          <Ionicons
            name={isQueuePaused ? 'play' : 'pause'}
            size={15}
            color={
              isQueuePaused ? staffTheme.accentText : staffTheme.warning
            }
          />
          <Text
            style={[
              styles.pauseHeaderBtnText,
              isQueuePaused
                ? styles.resumeHeaderBtnText
                : styles.pauseHeaderBtnTextActive
            ]}
          >
            {isQueuePaused ? 'Resume queue' : 'Pause queue'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Queue Paused Banner */}
      {isQueuePaused ? (
        <View style={styles.pausedBanner}>
          <Ionicons
            name="pause-circle"
            size={18}
            color={staffTheme.warning}
          />
          <Text style={styles.pausedBannerText}>
            Queue is paused — new online check-ins are temporarily on hold.
          </Text>
        </View>
      ) : null}

      {/* Three Stat Cards */}
      <View style={styles.statsRow}>
        <StatCard
          label="Waiting"
          value={waitingEntries.length}
          hint={estimatedWaitLabel}
          accentColor={staffTheme.accent}
          iconName="people-outline"
        />
        <StatCard
          label="In chair"
          value={inChairEntry ? 1 : 0}
          hint={inChairEntry ? `#${inChairEntry.queue_number}` : 'Chair free'}
          accentColor={
            inChairEntry ? staffTheme.success : staffTheme.textSecondary
          }
          iconName="cut-outline"
        />
        <StatCard
          label="Served today"
          value={servedTodayCount}
          hint="Since midnight"
          accentColor={staffTheme.textPrimary}
          iconName="checkmark-done-outline"
          iconColor={staffTheme.success}
        />
      </View>

      {/* Quick Actions */}
      <View style={styles.quickActionsRow}>
        <TouchableOpacity
          style={styles.quickActionPrimary}
          onPress={() => onOpenQRScanner(null)}
          activeOpacity={0.85}
        >
          <View style={styles.quickActionIconPrimary}>
            <Ionicons
              name="qr-code-outline"
              size={22}
              color={staffTheme.accentText}
            />
          </View>
          <Text style={styles.quickActionPrimaryText}>Scan customer QR</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.quickActionSecondary}
          onPress={onOpenWalkinModal}
          activeOpacity={0.85}
        >
          <View style={styles.quickActionIconSecondary}>
            <Ionicons
              name="person-add-outline"
              size={22}
              color={staffTheme.accent}
            />
          </View>
          <Text style={styles.quickActionSecondaryText}>Add walk-in</Text>
        </TouchableOpacity>
      </View>

      {/* In Chair Section */}
      {inChairEntry ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <View style={styles.inChairDot} />
              <Text style={styles.sectionTitle}>In chair</Text>
            </View>
            <Text style={styles.sectionMeta}>Active service</Text>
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
      ) : null}

      {/* Waiting Queue Section */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitle}>
              Waiting queue ({waitingEntries.length})
            </Text>
            <View style={styles.liveBadge}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>Live</Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.refreshBtn}
            onPress={onRefresh}
            activeOpacity={0.8}
            accessibilityLabel="Refresh queue"
          >
            <Ionicons name="refresh" size={16} color={staffTheme.textSecondary} />
          </TouchableOpacity>
        </View>

        {loadingQueue && waitingEntries.length === 0 && !inChairEntry ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={staffTheme.accent} />
            <Text style={styles.centerBoxText}>Loading queue...</Text>
          </View>
        ) : waitingEntries.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons
              name="calendar-clear-outline"
              size={34}
              color={staffTheme.textMuted}
            />
            <Text style={styles.emptyTitle}>
              {inChairEntry ? 'No one else waiting' : 'Queue is clear'}
            </Text>
            <Text style={styles.emptySubtitle}>
              {inChairEntry
                ? 'New online bookings and walk-ins will appear here right away.'
                : 'Tap "Add walk-in" or scan a customer QR code to get started.'}
            </Text>
          </View>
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
              onOpenQRCheckIn={(item) => onOpenQRScanner(item)}
            />
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: staffTheme.background
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 12
  },
  devBackBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: staffTheme.radii.sm,
    backgroundColor: staffTheme.accentSoft,
    borderWidth: 1,
    borderColor: staffTheme.accentBorder,
    marginBottom: 10
  },
  devBackText: {
    fontSize: 11,
    fontWeight: '700',
    color: staffTheme.accent
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 16
  },
  headerLeft: {
    flex: 1,
    minWidth: 0
  },
  greetingText: {
    fontSize: 22,
    fontWeight: '800',
    color: staffTheme.textPrimary,
    letterSpacing: -0.3
  },
  shopName: {
    fontSize: 13,
    fontWeight: '600',
    color: staffTheme.textSecondary,
    marginTop: 2
  },
  statusPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: staffTheme.radii.pill,
    borderWidth: 1
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '700'
  },
  pauseHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: staffTheme.radii.md,
    borderWidth: 1,
    marginTop: 2
  },
  pauseHeaderBtnActive: {
    backgroundColor: staffTheme.warningBg,
    borderColor: staffTheme.warningBorder
  },
  resumeHeaderBtn: {
    backgroundColor: staffTheme.accent,
    borderColor: staffTheme.accent
  },
  pauseHeaderBtnText: {
    fontSize: 12,
    fontWeight: '700'
  },
  pauseHeaderBtnTextActive: {
    color: staffTheme.warning
  },
  resumeHeaderBtnText: {
    color: staffTheme.accentText
  },
  pausedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: staffTheme.warningBg,
    borderWidth: 1,
    borderColor: staffTheme.warningBorder,
    borderRadius: staffTheme.radii.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 16
  },
  pausedBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: staffTheme.warning,
    lineHeight: 17
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16
  },
  quickActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 22
  },
  quickActionPrimary: {
    flex: 1,
    backgroundColor: staffTheme.accent,
    borderRadius: staffTheme.radii.lg,
    paddingVertical: 15,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8
  },
  quickActionIconPrimary: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(18, 17, 16, 0.14)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  quickActionPrimaryText: {
    fontSize: 14,
    fontWeight: '800',
    color: staffTheme.accentText
  },
  quickActionSecondary: {
    flex: 1,
    backgroundColor: staffTheme.surface,
    borderWidth: 1,
    borderColor: staffTheme.borderStrong,
    borderRadius: staffTheme.radii.lg,
    paddingVertical: 15,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8
  },
  quickActionIconSecondary: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: staffTheme.accentSoft,
    borderWidth: 1,
    borderColor: staffTheme.accentBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  quickActionSecondaryText: {
    fontSize: 14,
    fontWeight: '700',
    color: staffTheme.textPrimary
  },
  section: {
    marginBottom: 20
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: staffTheme.textPrimary
  },
  sectionMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: staffTheme.success
  },
  inChairDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: staffTheme.success
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: staffTheme.radii.pill,
    backgroundColor: staffTheme.successBg,
    borderWidth: 1,
    borderColor: staffTheme.successBorder
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: staffTheme.success
  },
  liveText: {
    fontSize: 11,
    fontWeight: '700',
    color: staffTheme.success
  },
  refreshBtn: {
    width: 34,
    height: 34,
    borderRadius: staffTheme.radii.sm,
    backgroundColor: staffTheme.surface,
    borderWidth: 1,
    borderColor: staffTheme.border,
    alignItems: 'center',
    justifyContent: 'center'
  },
  centerBox: {
    paddingVertical: 36,
    alignItems: 'center',
    gap: 10
  },
  centerBoxText: {
    fontSize: 13,
    color: staffTheme.textSecondary
  },
  emptyCard: {
    backgroundColor: staffTheme.surface,
    borderRadius: staffTheme.radii.lg,
    borderWidth: 1,
    borderColor: staffTheme.border,
    paddingVertical: 32,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 8
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: staffTheme.textPrimary
  },
  emptySubtitle: {
    fontSize: 13,
    color: staffTheme.textSecondary,
    textAlign: 'center',
    lineHeight: 19
  }
});
