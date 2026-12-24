import { useResponsiveLayout } from '@quickcut/ui';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  getApprovedSalonLogoUrl,
  type Language,
  QueueEntryWithDetails,
  Shop
} from '@quickcut/shared';
import { AppText, Card, ModalSheet, SalonLogo, useTheme, trimlyAlert } from '@quickcut/ui';
import {
  formatCountdownMmSs,
  getFirstName,
  getShopOperationalStatus,
  getTimeOfDayGreeting
} from '../../utils/staffFormat';
import { staffT } from '../../utils/staffI18n';
import {
  getAvailabilityLabel,
  getAvailabilityStatusColor,
  type StaffAvailabilityStatus
} from '../../components/StaffAvailabilitySheet';

interface HomeHeroCardProps {
  staffName: string;
  assignedShop: Shop;
  inChairEntry: QueueEntryWithDetails | null;
  waitingCount: number;
  servedTodayCount: number;
  isQueuePaused: boolean;
  canManageQueuePause?: boolean;
  availabilityStatus: StaffAvailabilityStatus;
  breakEndsAt: number | null;
  language: Language;
  onOpenAvailability: () => void;
  onTogglePauseQueue: () => void;
  onRefresh: () => void;
  onViewSalonInfo: () => void;
}

function getSalonTypeDisplay(salonType: string | null | undefined, language: Language): string {
  switch (salonType) {
    case 'mens':
      return staffT('mens_salon', language, "Men's Salon");
    case 'womens':
      return staffT('womens_salon', language, "Women's Salon");
    case 'unisex':
      return staffT('unisex_salon', language, 'Unisex Salon');
    default:
      return staffT('unclassified_salon', language, 'Salon');
  }
}

export function HomeHeroCard({
  staffName,
  assignedShop,
  inChairEntry,
  waitingCount,
  servedTodayCount,
  isQueuePaused,
  canManageQueuePause = true,
  availabilityStatus,
  breakEndsAt,
  language,
  onOpenAvailability,
  onTogglePauseQueue,
  onRefresh,
  onViewSalonInfo
}: HomeHeroCardProps) {
  const theme = useTheme();
  const layout = useResponsiveLayout();
  const [menuVisible, setMenuVisible] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (availabilityStatus !== 'on_break' || !breakEndsAt) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [availabilityStatus, breakEndsAt]);

  const greetingKey =
    getTimeOfDayGreeting() === 'Good morning'
      ? 'good_morning'
      : getTimeOfDayGreeting() === 'Good afternoon'
        ? 'good_afternoon'
        : 'good_evening';
  const greeting = staffT(greetingKey, language, getTimeOfDayGreeting());
  const firstName = getFirstName(staffName);
  const shopStatus = getShopOperationalStatus(assignedShop, isQueuePaused);

  const statusLabel =
    shopStatus === 'closed'
      ? staffT('closed', language, 'Closed')
      : shopStatus === 'paused'
        ? staffT('paused', language, 'Paused')
        : staffT('open', language, 'Open');
  const salonTypeLabel = getSalonTypeDisplay(assignedShop.salon_type, language);

  const availColor = getAvailabilityStatusColor(availabilityStatus, theme);
  const availLabel = getAvailabilityLabel(availabilityStatus, language);
  const remainingMs =
    availabilityStatus === 'on_break' && breakEndsAt ? Math.max(0, breakEndsAt - nowMs) : 0;

  const handlePauseAction = () => {
    setMenuVisible(false);
    if (isQueuePaused) {
      onTogglePauseQueue();
      return;
    }
    trimlyAlert(
      'Pause Salon Queue?',
      'This pauses online check-ins for the entire salon, not just your personal chair. For a personal break, use your availability dropdown instead.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Pause Salon Queue',
          style: 'destructive',
          onPress: onTogglePauseQueue
        }
      ]
    );
  };

  return (
    <>
      <Card
        padding={0}
        style={[
          styles.heroCard,
          {
            backgroundColor: theme.colors.ink,
            borderColor: theme.colors.accentBorder
          }
        ]}
      >
        {/* Top Greeting, Salon Logo + Name (2 lines max), Status + Three-Dot Menu */}
        <View style={styles.topRow}>
          <SalonLogo
            name={assignedShop.name}
            uri={getApprovedSalonLogoUrl(assignedShop)}
            size={44}
          />
          <View style={styles.identityCol}>
            <AppText variant="caption" color="onInk" style={styles.greeting}>
              {greeting}, {firstName}
            </AppText>
            <AppText variant="subheading" color="onInk" weight="800" style={styles.salonName}>
              {assignedShop.name}
            </AppText>
            <AppText variant="caption" color="accent" weight="600">
              {statusLabel} · {salonTypeLabel}
            </AppText>
          </View>

          <Pressable
            onPress={() => setMenuVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Salon actions menu"
            hitSlop={6}
            style={styles.menuButton}
          >
            <Ionicons name="ellipsis-vertical" size={20} color={theme.colors.onInk} />
          </Pressable>
        </View>

        {/* Single Staff Availability Dropdown */}
        <Pressable
          onPress={onOpenAvailability}
          accessibilityRole="button"
          accessibilityLabel={`Staff availability: ${availLabel}`}
          style={[
            styles.availabilityPill,
            {
              backgroundColor: theme.colors.accentSoft,
              borderColor: theme.colors.accentBorder,
              borderRadius: theme.radius.full
            }
          ]}
        >
          <View style={[styles.availDot, { backgroundColor: availColor }]} />
          <AppText variant="caption" color="onInk" weight="700">
            {availLabel}
            {remainingMs > 0 ? ` · ${formatCountdownMmSs(remainingMs)}` : ''}
          </AppText>
          <Ionicons name="chevron-down" size={14} color={theme.colors.onInk} />
        </Pressable>

        {/* Compact Paused Warning (only when salon queue is paused) */}
        {isQueuePaused ? (
          <View
            style={[
              styles.pausedBanner,
              {
                backgroundColor: theme.colors.status.warning.bg,
                borderColor: theme.colors.status.warning.border,
                borderRadius: theme.radius.sm
              }
            ]}
          >
            <Ionicons name="pause-circle" size={15} color={theme.colors.status.warning.text} />
            <AppText variant="micro" color="warning" weight="700" style={styles.pausedText}>
              {staffT('queue_paused_banner', language)}
            </AppText>
          </View>
        ) : null}

        {/* Compact Horizontal Statistics Row */}
        <View
          style={[
            styles.statsRow,
            layout.stack && { flexDirection: 'column', alignItems: 'stretch', gap: 8 },
            { borderTopColor: theme.colors.accentBorder }
          ]}
        >
          <View
            style={[
              styles.statCol,
              layout.stack && {
                flex: 0,
                flexDirection: 'row',
                justifyContent: 'space-between',
                flexWrap: 'wrap'
              }
            ]}
          >
            <AppText variant="micro" color="onInk" style={styles.statLabel}>
              {staffT('waiting', language)}
            </AppText>
            <AppText variant="heading" color="accent" weight="800">
              {waitingCount}
            </AppText>
          </View>

          <View
            style={[
              styles.statSep,
              layout.stack && { display: 'none' },
              { backgroundColor: theme.colors.accentBorder }
            ]}
          />

          <View
            style={[
              styles.statCol,
              layout.stack && {
                flex: 0,
                flexDirection: 'row',
                justifyContent: 'space-between',
                flexWrap: 'wrap'
              }
            ]}
          >
            <AppText variant="micro" color="onInk" style={styles.statLabel}>
              {staffT('in_chair', language)}
            </AppText>
            <AppText variant="heading" color="accent" weight="800">
              {inChairEntry ? 1 : 0}
            </AppText>
          </View>

          <View
            style={[
              styles.statSep,
              layout.stack && { display: 'none' },
              { backgroundColor: theme.colors.accentBorder }
            ]}
          />

          <View
            style={[
              styles.statCol,
              layout.stack && {
                flex: 0,
                flexDirection: 'row',
                justifyContent: 'space-between',
                flexWrap: 'wrap'
              }
            ]}
          >
            <AppText variant="micro" color="onInk" style={styles.statLabel}>
              {staffT('served_today', language)}
            </AppText>
            <AppText variant="heading" color="accent" weight="800">
              {servedTodayCount}
            </AppText>
          </View>
        </View>
      </Card>

      {/* Three-dot Menu Sheet */}
      <ModalSheet
        visible={menuVisible}
        onClose={() => setMenuVisible(false)}
        title={assignedShop.name}
        subtitle={`${statusLabel} · ${salonTypeLabel}`}
      >
        <View style={styles.menuList}>
          <Pressable
            style={[styles.menuItem, { borderColor: theme.colors.border }]}
            onPress={() => {
              setMenuVisible(false);
              onViewSalonInfo();
            }}
          >
            <Ionicons name="storefront-outline" size={20} color={theme.colors.text} />
            <AppText variant="body" weight="600" style={styles.menuItemText}>
              View salon information
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          {canManageQueuePause ? (
            <Pressable
              style={[styles.menuItem, { borderColor: theme.colors.border }]}
              onPress={handlePauseAction}
            >
              <Ionicons
                name={isQueuePaused ? 'play-circle-outline' : 'pause-circle-outline'}
                size={20}
                color={
                  isQueuePaused
                    ? theme.colors.status.success.solid
                    : theme.colors.status.warning.solid
                }
              />
              <View style={styles.menuItemTextCol}>
                <AppText variant="body" weight="600">
                  {isQueuePaused ? 'Resume salon queue' : 'Pause salon queue'}
                </AppText>
                <AppText variant="micro" color="secondary">
                  {isQueuePaused
                    ? 'Allow online check-ins for the entire salon'
                    : 'Holds new online check-ins for the entire salon'}
                </AppText>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>
          ) : null}

          <Pressable
            style={[styles.menuItem, { borderColor: theme.colors.border }]}
            onPress={() => {
              setMenuVisible(false);
              onRefresh();
            }}
          >
            <Ionicons name="refresh-outline" size={20} color={theme.colors.text} />
            <AppText variant="body" weight="600" style={styles.menuItemText}>
              Refresh data
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>
        </View>
      </ModalSheet>
    </>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 8
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8
  },
  identityCol: {
    flex: 1,
    gap: 2
  },
  greeting: {
    opacity: 0.82
  },
  salonName: {
    lineHeight: 22
  },
  menuButton: {
    width: 48,
    height: 48,
    marginTop: -6,
    marginRight: -10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  availabilityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    minHeight: 48
  },
  availDot: {
    width: 8,
    height: 8,
    borderRadius: 4
  },
  pausedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  pausedText: {
    flex: 1
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    marginTop: 2
  },
  statCol: {
    flex: 1,
    alignItems: 'center',
    gap: 1
  },
  statLabel: { flexShrink: 1, opacity: 0.78 },
  statSep: {
    width: 1,
    height: 26,
    opacity: 0.45
  },
  menuList: {
    gap: 8
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 52
  },
  menuItemText: {
    flex: 1
  },
  menuItemTextCol: {
    flex: 1,
    gap: 2
  }
});
