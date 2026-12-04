import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Button, Card, SectionCard, StatCard, StatusPill, useTheme } from '@quickcut/ui';
import type { StaffNumbers } from '../../services/staffShopService';

interface ProfileMetricsSectionProps {
  staffNumbers: StaffNumbers;
  referralCount: number;
  staffReferralCode: string | null;
  onShareReferral: () => void;
}

export function ProfileMetricsSection({
  staffNumbers,
  referralCount,
  staffReferralCode,
  onShareReferral
}: ProfileMetricsSectionProps) {
  const theme = useTheme();

  return (
    <View style={styles.container}>
      <SectionCard
        title="My numbers"
        rightAction={
          staffNumbers.isShopTotal ? <StatusPill label="Shop total" tone="info" /> : undefined
        }
      >
        <View style={styles.numbersGrid}>
          <StatCard
            label="Served today"
            value={staffNumbers.servedToday}
            subLabel={staffNumbers.isShopTotal ? 'Shop total' : 'My cuts'}
            tone="success"
            compact
          />
          <StatCard
            label="This week"
            value={staffNumbers.servedThisWeek}
            subLabel={staffNumbers.isShopTotal ? 'Shop total' : 'My cuts'}
            compact
          />
          <StatCard
            label="Referred"
            value={referralCount}
            subLabel="Total signups"
            tone="accent"
            compact
          />
        </View>
      </SectionCard>

      <SectionCard title="Referral code">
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
              label="Share code"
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
      </SectionCard>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 16
  },
  numbersGrid: {
    flexDirection: 'row',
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
