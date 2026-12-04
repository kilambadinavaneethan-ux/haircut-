import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Shop } from '@quickcut/shared';
import { AppText, Button, Card, useTheme } from '@quickcut/ui';
import { DashboardStats, getFirstName } from '../../utils/stats';

interface HomeHeroCardProps {
  ownerName: string;
  activeShop: Shop;
  stats: DashboardStats;
  onToggleQueuePause: () => void;
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function HomeHeroCard({
  ownerName,
  activeShop,
  stats,
  onToggleQueuePause
}: HomeHeroCardProps) {
  const theme = useTheme();
  const paused = !!activeShop.is_queue_paused;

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
      <View style={styles.headerRow}>
        <View style={styles.greetingCol}>
          <AppText variant="title" color="onInk" weight="800" numberOfLines={1}>
            {getTimeGreeting()}, {getFirstName(ownerName)}
          </AppText>
          <AppText variant="caption" color="onInk" style={styles.subGreeting}>
            {paused ? 'Queue is currently paused' : 'Live queue is accepting customers'}
          </AppText>
        </View>

        <Button
          label={paused ? 'Resume' : 'Pause'}
          variant={paused ? 'accent' : 'outline'}
          size="sm"
          icon={paused ? 'play' : 'pause'}
          onPress={onToggleQueuePause}
        />
      </View>

      <View style={[styles.divider, { backgroundColor: theme.colors.accentBorder }]} />

      <View style={styles.statsGrid}>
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
              REVENUE TODAY
            </AppText>
            <Ionicons name="cash-outline" size={14} color={theme.colors.accent} />
          </View>
          <AppText variant="heading" color="accent" weight="800">
            ₹{stats.revenueToday.toLocaleString()}
          </AppText>
          <AppText variant="micro" color="onInk" style={styles.subGreeting}>
            Since local midnight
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
              SERVED TODAY
            </AppText>
            <Ionicons name="checkmark-done-outline" size={14} color={theme.colors.accent} />
          </View>
          <AppText variant="heading" color="accent" weight="800">
            {stats.servedToday}
          </AppText>
          <AppText variant="micro" color="onInk" style={styles.subGreeting}>
            Completed cuts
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
              WAITING NOW
            </AppText>
            <Ionicons name="people-outline" size={14} color={theme.colors.accent} />
          </View>
          <AppText variant="heading" color="accent" weight="800">
            {stats.waitingNow}
          </AppText>
          <AppText variant="micro" color="onInk" style={styles.subGreeting}>
            In waiting line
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
              IN CHAIR NOW
            </AppText>
            <Ionicons name="cut-outline" size={14} color={theme.colors.accent} />
          </View>
          <AppText variant="heading" color="accent" weight="800">
            {stats.inChairNow}
          </AppText>
          <AppText variant="micro" color="onInk" style={styles.subGreeting}>
            Being served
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
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  greetingCol: {
    flex: 1,
    gap: 2
  },
  subGreeting: {
    opacity: 0.85
  },
  divider: {
    height: 1
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  statCell: {
    width: '48%',
    flexGrow: 1,
    borderWidth: 1,
    padding: 12,
    gap: 3
  },
  statTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4
  }
});
