import { useResponsiveLayout } from '@quickcut/ui';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type Language, Shop } from '@quickcut/shared';
import { AppText, Button, Card, useTheme } from '@quickcut/ui';
import { ownerT } from '../../utils/ownerI18n';
import { DashboardStats, getFirstName } from '../../utils/stats';

interface HomeHeroCardProps {
  ownerName: string;
  activeShop: Shop;
  stats: DashboardStats;
  language?: Language;
  onToggleQueuePause: () => void;
  onPressRevenue: () => void;
  onPressServed: () => void;
  onPressWaiting: () => void;
  onPressInService: () => void;
}

function getTimeGreetingKey(): 'good_morning' | 'good_afternoon' | 'good_evening' {
  const hour = new Date().getHours();
  if (hour < 12) return 'good_morning';
  if (hour < 17) return 'good_afternoon';
  return 'good_evening';
}

export function HomeHeroCard({
  ownerName,
  activeShop,
  stats,
  language = 'en',
  onToggleQueuePause,
  onPressRevenue,
  onPressServed,
  onPressWaiting,
  onPressInService
}: HomeHeroCardProps) {
  const layout = useResponsiveLayout();
  const tileSize = layout.tileStyle(4);
  const theme = useTheme();
  const isDark = theme.mode === 'dark';
  const heroBg = isDark ? theme.colors.surface : theme.colors.ink;
  const heroText = isDark ? theme.colors.text : theme.colors.onInk;
  const heroTileBg = isDark ? theme.colors.surfaceMuted : theme.colors.accentSoft;
  const paused = !!activeShop.is_queue_paused;
  const greeting = ownerT(getTimeGreetingKey(), language);

  return (
    <Card
      padding={0}
      style={[
        styles.heroCard,
        {
          backgroundColor: heroBg,
          borderColor: theme.colors.accentBorder
        }
      ]}
    >
      {/* Greeting + Queue Status + Pause Button */}
      <View style={styles.headerRow}>
        <View style={styles.greetingCol}>
          <AppText variant="body" weight="800" numberOfLines={1} style={{ color: heroText }}>
            {greeting}, {getFirstName(ownerName)}
          </AppText>
          <View style={styles.queueStatusRow}>
            <View
              style={[
                styles.statusDot,
                {
                  backgroundColor: paused
                    ? theme.colors.status.warning.solid
                    : theme.colors.status.success.solid
                }
              ]}
            />
            <AppText variant="caption" style={[styles.subGreeting, { color: heroText }]}>
              {paused ? ownerT('queue_paused', language) : ownerT('queue_open', language)}
            </AppText>
          </View>
        </View>

        <Button
          label={paused ? ownerT('resume', language) : ownerT('pause', language)}
          variant={paused ? 'accent' : 'outline'}
          size="sm"
          icon={paused ? 'play' : 'pause'}
          onPress={onToggleQueuePause}
        />
      </View>

      <AppText variant="micro" color="accent" weight="800" style={styles.overviewLabel}>
        {ownerT('todays_overview', language)}
      </AppText>

      {/* Compact 2x2 Tappable Overview Grid */}
      <View style={styles.statsGrid}>
        <Pressable
          onPress={onPressRevenue}
          accessibilityRole="button"
          accessibilityLabel={`Revenue today ₹${stats.revenueToday.toLocaleString()}`}
          style={({ pressed }) => [
            styles.statCell,
            tileSize,
            {
              backgroundColor: heroTileBg,
              borderColor: theme.colors.accentBorder,
              borderRadius: theme.radius.md,
              opacity: pressed ? 0.8 : 1
            }
          ]}
        >
          <View style={styles.statTop}>
            <AppText
              variant="micro"
              weight="700"
              numberOfLines={1}
              style={[styles.statLabel, { color: heroText }]}
            >
              {ownerT('revenue', language)}
            </AppText>
            <Ionicons name="chevron-forward" size={12} color={theme.colors.accent} />
          </View>
          <AppText variant="subheading" color="accent" weight="800" numberOfLines={1}>
            ₹{stats.revenueToday.toLocaleString('en-IN')}
          </AppText>
        </Pressable>

        <Pressable
          onPress={onPressServed}
          accessibilityRole="button"
          accessibilityLabel={`Completed services today ${stats.servedToday}`}
          style={({ pressed }) => [
            styles.statCell,
            tileSize,
            {
              backgroundColor: heroTileBg,
              borderColor: theme.colors.accentBorder,
              borderRadius: theme.radius.md,
              opacity: pressed ? 0.8 : 1
            }
          ]}
        >
          <View style={styles.statTop}>
            <AppText
              variant="micro"
              weight="700"
              numberOfLines={1}
              style={[styles.statLabel, { color: heroText }]}
            >
              {ownerT('served', language)}
            </AppText>
            <Ionicons name="chevron-forward" size={12} color={theme.colors.accent} />
          </View>
          <AppText variant="subheading" color="accent" weight="800" numberOfLines={1}>
            {stats.servedToday}
          </AppText>
        </Pressable>

        <Pressable
          onPress={onPressWaiting}
          accessibilityRole="button"
          accessibilityLabel={`Waiting customers ${stats.waitingNow}`}
          style={({ pressed }) => [
            styles.statCell,
            tileSize,
            {
              backgroundColor: heroTileBg,
              borderColor: theme.colors.accentBorder,
              borderRadius: theme.radius.md,
              opacity: pressed ? 0.8 : 1
            }
          ]}
        >
          <View style={styles.statTop}>
            <AppText
              variant="micro"
              weight="700"
              numberOfLines={1}
              style={[styles.statLabel, { color: heroText }]}
            >
              {ownerT('waiting', language)}
            </AppText>
            <Ionicons name="chevron-forward" size={12} color={theme.colors.accent} />
          </View>
          <AppText variant="subheading" color="accent" weight="800" numberOfLines={1}>
            {stats.waitingNow}
          </AppText>
        </Pressable>

        <Pressable
          onPress={onPressInService}
          accessibilityRole="button"
          accessibilityLabel={`In service ${stats.inChairNow}`}
          style={({ pressed }) => [
            styles.statCell,
            tileSize,
            {
              backgroundColor: heroTileBg,
              borderColor: theme.colors.accentBorder,
              borderRadius: theme.radius.md,
              opacity: pressed ? 0.8 : 1
            }
          ]}
        >
          <View style={styles.statTop}>
            <AppText
              variant="micro"
              weight="700"
              numberOfLines={1}
              style={[styles.statLabel, { color: heroText }]}
            >
              {ownerT('in_service', language)}
            </AppText>
            <Ionicons name="chevron-forward" size={12} color={theme.colors.accent} />
          </View>
          <AppText variant="subheading" color="accent" weight="800" numberOfLines={1}>
            {stats.inChairNow}
          </AppText>
        </Pressable>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8
  },
  headerRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  greetingCol: {
    flex: 1,
    gap: 2
  },
  queueStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4
  },
  subGreeting: {
    opacity: 0.85
  },
  overviewLabel: {
    letterSpacing: 0.5,
    marginTop: 2
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  statCell: {
    flexGrow: 1,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2
  },
  statTop: {
    flexWrap: 'nowrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4
  },
  statLabel: {
    flexShrink: 1
  }
});
