import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AppText,
  Button,
  Card,
  DetailRow,
  SectionCard,
  StatCard,
  StatusPill,
  useTheme
} from '@quickcut/ui';
import type { StaffNumbers } from '../../services/staffShopService';

interface BreakRecord {
  id: string;
  kind: string;
  started_at: string;
  ended_at: string | null;
}

interface ProfileMetricsSectionProps {
  staffNumbers: StaffNumbers;
  referralCount: number;
  staffReferralCode: string | null;
  breaks: BreakRecord[];
  myBarberIsActive: boolean;
  onShareReferral: () => void;
}

export function ProfileMetricsSection({
  staffNumbers,
  referralCount,
  staffReferralCode,
  breaks,
  myBarberIsActive,
  onShareReferral
}: ProfileMetricsSectionProps) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);

  const shiftEndsCount = breaks.filter(b => b.kind === 'shift_end').length;
  const breakCount = breaks.filter(b => b.kind !== 'shift_end').length;
  const attendanceLabel = myBarberIsActive
    ? `On Duty · ${shiftEndsCount} recent shift(s)`
    : `${shiftEndsCount} recent shift(s) recorded`;

  return (
    <View style={styles.container}>
      <SectionCard
        title="My Performance"
        rightAction={
          <Pressable
            onPress={() => setExpanded(prev => !prev)}
            hitSlop={8}
            style={styles.expandToggle}
          >
            <AppText variant="caption" weight="700" color="accent">
              {expanded ? 'Hide details' : 'View details'}
            </AppText>
            <Ionicons
              name={expanded ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={theme.colors.accent}
            />
          </Pressable>
        }
      >
        <View style={styles.numbersGrid}>
          <StatCard
            label="Today"
            value={staffNumbers.servedToday}
            subLabel={staffNumbers.isShopTotal ? 'Shop' : 'My cuts'}
            tone="success"
            compact
          />
          <StatCard
            label="Weekly"
            value={staffNumbers.servedThisWeek}
            subLabel={staffNumbers.isShopTotal ? 'Shop' : 'My cuts'}
            compact
          />
          <StatCard
            label="Monthly"
            value={staffNumbers.servedThisMonth}
            subLabel={staffNumbers.isShopTotal ? 'Shop' : 'My cuts'}
            tone="accent"
            compact
          />
        </View>

        {expanded ? (
          <View style={[styles.expandedBox, { borderTopColor: theme.colors.border }]}>
            <DetailRow
              label="Avg service duration"
              icon="timer-outline"
              value={
                staffNumbers.avgServiceMinutes != null
                  ? `${staffNumbers.avgServiceMinutes} min`
                  : 'No data yet'
              }
            />
            <DetailRow label="Attendance" icon="calendar-outline" value={attendanceLabel} />
            <DetailRow
              label="Break history"
              icon="cafe-outline"
              value={breakCount > 0 ? `${breakCount} recent break(s)` : 'None recorded'}
              isLast={breaks.length === 0}
            />

            {breaks.length > 0 ? (
              <View style={styles.breakList}>
                {breaks.slice(0, 5).map(b => (
                  <View key={b.id} style={styles.breakRow}>
                    <StatusPill
                      label={b.kind === 'shift_end' ? 'Shift End' : 'Break'}
                      tone={b.kind === 'shift_end' ? 'neutral' : 'warning'}
                    />
                    <AppText variant="micro" color="secondary" style={styles.breakTime}>
                      {new Date(b.started_at).toLocaleString()}
                      {b.ended_at ? ` → ${new Date(b.ended_at).toLocaleTimeString()}` : ' (Active)'}
                    </AppText>
                  </View>
                ))}
              </View>
            ) : null}

            <View style={[styles.referralWrap, { borderTopColor: theme.colors.border }]}>
              <AppText variant="caption" weight="700" color="secondary">
                Referrals ({referralCount} signups)
              </AppText>
              {staffReferralCode ? (
                <View style={styles.referralRow}>
                  <Card
                    muted
                    padding={theme.spacing.sm}
                    style={[styles.codeBox, { borderColor: theme.colors.accentBorder }]}
                  >
                    <AppText variant="subheading" color="accent" weight="800" selectable>
                      {staffReferralCode}
                    </AppText>
                  </Card>
                  <Button
                    label="Share"
                    variant="accent"
                    size="sm"
                    icon="share-social-outline"
                    onPress={onShareReferral}
                  />
                </View>
              ) : (
                <AppText variant="caption" color="muted">
                  No referral code assigned to your chair yet.
                </AppText>
              )}
            </View>
          </View>
        ) : null}
      </SectionCard>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12
  },
  expandToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  numbersGrid: {
    flexDirection: 'row',
    gap: 8
  },
  expandedBox: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 12,
    paddingTop: 8
  },
  breakList: {
    gap: 6,
    marginTop: 6,
    marginBottom: 8
  },
  breakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  breakTime: {
    flex: 1
  },
  referralWrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    marginTop: 6,
    gap: 8
  },
  referralRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  codeBox: {
    flex: 1,
    alignItems: 'center'
  }
});
