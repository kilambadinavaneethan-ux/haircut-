import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Shop, StaffJoinCodeItem } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  FilterChips,
  LoadingState,
  Screen,
  showConfirmDialog,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import { formatSwitchCodeDateTime } from '../../components/SwitchCodesList';
import { fetchShopJoinCodes, revokeOwnerJoinCode } from '../../services/ownerOperationsService';

type InvitationFilter = 'all' | 'active' | 'used' | 'expired' | 'revoked';

interface InvitationHistoryScreenProps {
  activeShop: Shop;
  onBack: () => void;
  onOpenGenerateCode: () => void;
  refreshSignal?: number;
}

function getRoleDisplay(role: string): string {
  switch (role) {
    case 'senior_barber':
      return 'Senior Stylist';
    case 'manager':
      return 'Manager';
    default:
      return 'Stylist';
  }
}

function getStatusPillProps(status: StaffJoinCodeItem['status']) {
  switch (status) {
    case 'active':
      return { label: 'Active', tone: 'success' as const };
    case 'used':
      return { label: 'Used', tone: 'info' as const };
    case 'expired':
      return { label: 'Expired', tone: 'neutral' as const };
    case 'revoked':
      return { label: 'Revoked', tone: 'danger' as const };
  }
}

export function InvitationHistoryScreen({
  activeShop,
  onBack,
  onOpenGenerateCode,
  refreshSignal = 0
}: InvitationHistoryScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<InvitationFilter>('all');
  const [codes, setCodes] = useState<StaffJoinCodeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadCodes = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setErrorMsg(null);
      const res = await fetchShopJoinCodes(activeShop.id);
      if (!res.success) {
        setErrorMsg(res.message || 'Could not load invitation history.');
      } else {
        setCodes(res.codes);
      }
      setLoading(false);
      setRefreshing(false);
    },
    [activeShop.id]
  );

  useEffect(() => {
    void loadCodes(false);
  }, [loadCodes, refreshSignal]);

  const filteredCodes = useMemo(() => {
    if (filter === 'all') return codes;
    return codes.filter(c => c.status === filter);
  }, [codes, filter]);

  const handleRevoke = (item: StaffJoinCodeItem) => {
    showConfirmDialog({
      title: 'Revoke Joining Code',
      message: `Revoke this invitation${item.label ? ` (${item.label})` : ''}? It will stop working immediately.`,
      confirmLabel: 'Revoke',
      cancelLabel: 'Keep Active',
      destructive: true,
      onConfirm: async () => {
        setRevokingId(item.id);
        setErrorMsg(null);
        const res = await revokeOwnerJoinCode(item.id);
        if (!res.success) {
          setErrorMsg(res.message || 'Could not revoke this code.');
        } else {
          await loadCodes(false);
        }
        setRevokingId(null);
      }
    });
  };

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={() => void loadCodes(true)}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + Math.max(insets.bottom, 12) + 20}
      edges={['left', 'right']}
    >
      {/* Header */}
      <View style={styles.topHeader}>
        <Pressable onPress={onBack} hitSlop={8} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </Pressable>
        <AppText variant="heading" weight="800" style={styles.headerTitle}>
          Invitation History
        </AppText>
        <Button
          label="New Code"
          variant="primary"
          size="sm"
          icon="key-outline"
          onPress={onOpenGenerateCode}
        />
      </View>

      <View style={styles.sectionGap}>
        <FilterChips
          scrollable
          options={[
            { key: 'all', label: `All (${codes.length})` },
            { key: 'active', label: 'Active' },
            { key: 'used', label: 'Used' },
            { key: 'expired', label: 'Expired' },
            { key: 'revoked', label: 'Revoked' }
          ]}
          value={filter}
          onChange={v => setFilter(v as InvitationFilter)}
        />
      </View>

      {errorMsg ? (
        <View style={styles.sectionGap}>
          <ErrorBanner message={errorMsg} onRetry={() => void loadCodes(false)} />
        </View>
      ) : null}

      {loading && !refreshing ? (
        <LoadingState message="Loading invitations..." size="small" />
      ) : codes.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Ionicons name="key-outline" size={26} color={theme.colors.textMuted} />
          <AppText variant="body" weight="700">
            No invitations yet.
          </AppText>
          <Button
            label="Generate Joining Code"
            variant="primary"
            icon="key-outline"
            onPress={onOpenGenerateCode}
          />
        </Card>
      ) : filteredCodes.length === 0 ? (
        <Card style={styles.emptyCard}>
          <AppText variant="body" weight="600" color="secondary">
            No {filter} invitations found.
          </AppText>
        </Card>
      ) : (
        <View style={styles.cardsGap}>
          {filteredCodes.map(item => {
            const pill = getStatusPillProps(item.status);
            const isRevoking = revokingId === item.id;

            return (
              <Card key={item.id} padding={14} style={styles.inviteCard}>
                <View style={styles.cardTop}>
                  <View style={styles.infoCol}>
                    <AppText variant="body" weight="700" numberOfLines={1}>
                      {item.label || 'Staff Joining Code'}
                    </AppText>
                    <AppText variant="caption" color="secondary">
                      Role: {getRoleDisplay(item.staff_role)}
                    </AppText>
                  </View>
                  <StatusPill label={pill.label} tone={pill.tone} />
                </View>

                <AppText variant="micro" color="muted">
                  Created {formatSwitchCodeDateTime(item.created_at)} · Expires{' '}
                  {formatSwitchCodeDateTime(item.expires_at)}
                </AppText>

                {item.status === 'used' && item.used_by_name ? (
                  <AppText variant="caption" color="info" weight="600">
                    Redeemed by {item.used_by_name}
                  </AppText>
                ) : null}

                {item.status === 'active' ? (
                  <View style={styles.activeActions}>
                    <Button
                      label="Revoke"
                      variant="danger"
                      size="sm"
                      loading={isRevoking}
                      disabled={isRevoking}
                      onPress={() => handleRevoke(item)}
                    />
                  </View>
                ) : null}
              </Card>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -8
  },
  headerTitle: {
    flex: 1
  },
  sectionGap: {
    marginBottom: 12
  },
  emptyCard: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 24
  },
  cardsGap: {
    gap: 10
  },
  inviteCard: {
    gap: 6
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8
  },
  infoCol: {
    flex: 1,
    gap: 2
  },
  activeActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 4
  }
});
