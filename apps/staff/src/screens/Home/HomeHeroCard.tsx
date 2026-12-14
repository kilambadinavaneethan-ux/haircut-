import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { QueueEntryWithDetails, Shop } from '@quickcut/shared';
import { AppText, Button, Card, SalonTypeBadge, StatusPill, useTheme } from '@quickcut/ui';
import {
  getFirstName,
  getShopOperationalStatus,
  getTimeOfDayGreeting
} from '../../utils/staffFormat';

interface HomeHeroCardProps {
  staffName: string;
  assignedShop: Shop;
  inChairEntry: QueueEntryWithDetails | null;
  waitingCount: number;
  estimatedWaitLabel: string;
  servedTodayCount: number;
  isQueuePaused: boolean;
  onTogglePauseQueue: () => void;
}

export function HomeHeroCard({
  staffName,
  assignedShop,
  inChairEntry,
  waitingCount,
  estimatedWaitLabel,
  servedTodayCount,
  isQueuePaused,
  onTogglePauseQueue
}: HomeHeroCardProps) {
  const theme = useTheme();
  const greeting = getTimeOfDayGreeting();
  const firstName = getFirstName(staffName);
  const shopStatus = getShopOperationalStatus(assignedShop, isQueuePaused);

  const statusTone =
    shopStatus === 'closed' ? 'neutral' : shopStatus === 'paused' ? 'warning' : 'success';

  const statusLabel =
    shopStatus === 'closed' ? 'Closed' : shopStatus === 'paused' ? 'Paused' : 'Open';

  return (
    <Card
      style={[
        styles.heroCard,
        {
          backgroundColor: theme.colors.ink,
          borderColor: theme.colors.accentBorder
        },
        theme.shadows.lg
      ]}
    >
      {/* Top Identity & Pause Action */}
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <AppText variant="caption" color="onInk" style={styles.greeting}>
            {greeting}, {firstName}
          </AppText>
          <AppText variant="title" color="onInk" weight="800" numberOfLines={1}>
            {assignedShop.name}
          </AppText>
          <View style={styles.pillWrap}>
            <SalonTypeBadge salonType={assignedShop.salon_type} compact />
            <StatusPill label={statusLabel} tone={statusTone} />
          </View>
        </View>

        <Button
          label={isQueuePaused ? 'Resume' : 'Pause'}
          variant={isQueuePaused ? 'accent' : 'outline'}
          size="sm"
          icon={isQueuePaused ? 'play' : 'pause'}
          onPress={onTogglePauseQueue}
          accessibilityLabel={isQueuePaused ? 'Resume queue' : 'Pause queue'}
        />
      </View>

      {isQueuePaused ? (
        <View
          style={[
            styles.pausedBanner,
            {
              backgroundColor: theme.colors.status.warning.bg,
              borderColor: theme.colors.status.warning.border,
              borderRadius: theme.radius.md
            }
          ]}
        >
          <Ionicons name="pause-circle" size={18} color={theme.colors.status.warning.text} />
          <AppText variant="caption" color="warning" weight="600" style={styles.pausedText}>
            Queue is paused — new online check-ins are temporarily on hold.
          </AppText>
        </View>
      ) : null}

      <View style={[styles.divider, { backgroundColor: theme.colors.accentBorder }]} />

      {/* Three Gold Stats inside Espresso Hero Card */}
      <View style={styles.statsRow}>
        <View
          style={[
            styles.statCell,
            {
              backgroundColor: theme.colors.accentSoft,
              borderColor: theme.colors.accentBorder,
              borderRadius: theme.radius.md
            }
          ]}
        >
          <View style={styles.statTop}>
            <AppText variant="micro" color="onInk" weight="700" numberOfLines={1}>
              WAITING
            </AppText>
            <Ionicons name="people-outline" size={14} color={theme.colors.accent} />
          </View>
          <AppText variant="title" color="accent" weight="800">
            {waitingCount}
          </AppText>
          <AppText variant="micro" color="onInk" numberOfLines={1} style={styles.statHint}>
            {estimatedWaitLabel}
          </AppText>
        </View>

        <View
          style={[
            styles.statCell,
            {
              backgroundColor: theme.colors.accentSoft,
              borderColor: theme.colors.accentBorder,
              borderRadius: theme.radius.md
            }
          ]}
        >
          <View style={styles.statTop}>
            <AppText variant="micro" color="onInk" weight="700" numberOfLines={1}>
              IN CHAIR
            </AppText>
            <Ionicons name="cut-outline" size={14} color={theme.colors.accent} />
          </View>
          <AppText variant="title" color="accent" weight="800">
            {inChairEntry ? 1 : 0}
          </AppText>
          <AppText variant="micro" color="onInk" numberOfLines={1} style={styles.statHint}>
            {inChairEntry ? `#${inChairEntry.queue_number}` : 'Chair free'}
          </AppText>
        </View>

        <View
          style={[
            styles.statCell,
            {
              backgroundColor: theme.colors.accentSoft,
              borderColor: theme.colors.accentBorder,
              borderRadius: theme.radius.md
            }
          ]}
        >
          <View style={styles.statTop}>
            <AppText variant="micro" color="onInk" weight="700" numberOfLines={1}>
              SERVED
            </AppText>
            <Ionicons name="checkmark-done-outline" size={14} color={theme.colors.accent} />
          </View>
          <AppText variant="title" color="accent" weight="800">
            {servedTodayCount}
          </AppText>
          <AppText variant="micro" color="onInk" numberOfLines={1} style={styles.statHint}>
            Today
          </AppText>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    gap: 14,
    padding: 18
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12
  },
  headerText: {
    flex: 1,
    gap: 2
  },
  greeting: {
    opacity: 0.85
  },
  pillWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: 6
  },
  pausedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  pausedText: {
    flex: 1
  },
  divider: {
    height: 1
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8
  },
  statCell: {
    flex: 1,
    borderWidth: 1,
    padding: 10,
    gap: 3
  },
  statTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4
  },
  statHint: {
    opacity: 0.82
  }
});
