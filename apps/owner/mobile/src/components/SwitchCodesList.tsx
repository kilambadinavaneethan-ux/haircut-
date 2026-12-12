import React from 'react';
import { StyleSheet, View } from 'react-native';
import { StaffJoinCodeItem } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  LoadingState,
  StatusPill,
  useTheme
} from '@quickcut/ui';

export function formatSwitchCodeDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function getStatusPillProps(item: StaffJoinCodeItem) {
  switch (item.status) {
    case 'active':
      return { label: 'Active', tone: 'success' as const };
    case 'used':
      return {
        label: `Used by ${item.used_by_name || 'staff'}`,
        tone: 'accent' as const
      };
    case 'expired':
      return { label: 'Expired', tone: 'warning' as const };
    case 'revoked':
      return { label: 'Revoked', tone: 'danger' as const };
  }
}

interface SwitchCodesListProps {
  codes: StaffJoinCodeItem[];
  loading: boolean;
  revokingId: string | null;
  onRevoke: (item: StaffJoinCodeItem) => void;
}

export function SwitchCodesList({ codes, loading, revokingId, onRevoke }: SwitchCodesListProps) {
  const theme = useTheme();

  if (loading) {
    return <LoadingState message="Loading codes..." />;
  }

  if (codes.length === 0) {
    return (
      <EmptyState
        icon="key-outline"
        title="No Switch Codes Yet"
        subtitle="No switch codes generated for this shop yet."
      />
    );
  }

  return (
    <View style={styles.listGap}>
      {codes.map(item => {
        const pill = getStatusPillProps(item);
        const isRevoking = revokingId === item.id;

        return (
          <Card key={item.id} muted padding={theme.spacing.md} style={styles.rowCard}>
            <View style={styles.topRow}>
              <View style={styles.metaCol}>
                <AppText variant="body" weight="700">
                  {item.label || 'One-time code'}
                </AppText>
                <AppText variant="caption" color="secondary">
                  Role: {item.staff_role.replace('_', ' ')}
                </AppText>
              </View>
              <StatusPill label={pill.label} tone={pill.tone} />
            </View>

            <View style={styles.bottomRow}>
              <AppText variant="micro" color="muted" style={styles.timeText}>
                Created {formatSwitchCodeDateTime(item.created_at)} • Expires{' '}
                {formatSwitchCodeDateTime(item.expires_at)}
              </AppText>

              {item.status === 'active' ? (
                <Button
                  label="Revoke"
                  variant="danger"
                  size="sm"
                  loading={isRevoking}
                  onPress={() => onRevoke(item)}
                />
              ) : null}
            </View>
          </Card>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  listGap: {
    gap: 10
  },
  rowCard: {
    gap: 8
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8
  },
  metaCol: {
    flex: 1,
    gap: 2
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  timeText: {
    flex: 1
  }
});
