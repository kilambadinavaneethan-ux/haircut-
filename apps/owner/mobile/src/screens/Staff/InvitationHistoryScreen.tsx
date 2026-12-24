import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatWorkerRoleLabel,
  type OwnerJoiningRequestItem,
  type Shop,
  type StaffJoinCodeItem
} from '@quickcut/shared';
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
  useTabBarHeight,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import { formatSwitchCodeDateTime } from '../../components/SwitchCodesList';
import { fetchShopJoinCodes, revokeOwnerJoinCode } from '../../services/ownerOperationsService';
import {
  fetchOwnerJoiningRequests,
  revokeJoiningRequest,
  sendJoiningRequest
} from '../../services/workerProfileService';

type InvitationFilter = 'all' | 'pending' | 'accepted' | 'declined' | 'expired' | 'revoked';

type CombinedInviteRow =
  | {
      kind: 'direct';
      id: string;
      status: 'pending' | 'accepted' | 'declined' | 'expired' | 'revoked';
      created_at: string;
      data: OwnerJoiningRequestItem;
    }
  | {
      kind: 'code';
      id: string;
      status: 'pending' | 'accepted' | 'expired' | 'revoked';
      created_at: string;
      data: StaffJoinCodeItem;
    };

interface InvitationHistoryScreenProps {
  activeShop: Shop;
  onBack: () => void;
  onOpenGenerateCode: () => void;
  refreshSignal?: number;
}

function mapCodeStatus(
  status: StaffJoinCodeItem['status']
): 'pending' | 'accepted' | 'expired' | 'revoked' {
  if (status === 'active') return 'pending';
  if (status === 'used') return 'accepted';
  return status;
}

function getStatusPillProps(status: CombinedInviteRow['status']) {
  switch (status) {
    case 'pending':
      return { label: 'Pending', tone: 'warning' as const };
    case 'accepted':
      return { label: 'Accepted', tone: 'success' as const };
    case 'declined':
      return { label: 'Declined', tone: 'neutral' as const };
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
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<InvitationFilter>('all');
  const [codes, setCodes] = useState<StaffJoinCodeItem[]>([]);
  const [directRequests, setDirectRequests] = useState<OwnerJoiningRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAll = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setErrorMsg(null);

      const [codesRes, reqRes] = await Promise.all([
        fetchShopJoinCodes(activeShop.id),
        fetchOwnerJoiningRequests(activeShop.id)
      ]);

      const errs: string[] = [];
      if (!codesRes.success) errs.push(codesRes.message || 'Could not load joining codes.');
      else setCodes(codesRes.codes);

      if (!reqRes.success) errs.push(reqRes.message || 'Could not load direct invitations.');
      else setDirectRequests(reqRes.requests);

      if (errs.length > 0) setErrorMsg(errs.join(' '));
      setLoading(false);
      setRefreshing(false);
    },
    [activeShop.id]
  );

  useEffect(() => {
    void loadAll(false);
  }, [loadAll, refreshSignal]);

  const combined = useMemo<CombinedInviteRow[]>(() => {
    const rows: CombinedInviteRow[] = [
      ...directRequests.map(d => ({
        kind: 'direct' as const,
        id: `direct-${d.id}`,
        status: d.status,
        created_at: d.created_at,
        data: d
      })),
      ...codes.map(c => ({
        kind: 'code' as const,
        id: `code-${c.id}`,
        status: mapCodeStatus(c.status),
        created_at: c.created_at,
        data: c
      }))
    ];
    return rows.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  }, [codes, directRequests]);

  const filtered = useMemo(() => {
    if (filter === 'all') return combined;
    return combined.filter(row => row.status === filter);
  }, [combined, filter]);

  const handleRevokeCode = (item: StaffJoinCodeItem) => {
    showConfirmDialog({
      title: 'Revoke Joining Code',
      message: `Revoke this joining code${item.label ? ` (${item.label})` : ''}? It will stop working immediately.`,
      confirmLabel: 'Revoke',
      cancelLabel: 'Keep Active',
      destructive: true,
      onConfirm: async () => {
        setBusyId(`code-${item.id}`);
        setErrorMsg(null);
        const res = await revokeOwnerJoinCode(item.id);
        if (!res.success) setErrorMsg(res.message || 'Could not revoke this code.');
        else await loadAll(false);
        setBusyId(null);
      }
    });
  };

  const handleRevokeDirect = (item: OwnerJoiningRequestItem) => {
    showConfirmDialog({
      title: 'Revoke Joining Request',
      message: `Revoke your invitation to ${item.worker_name} (${item.worker_id})?`,
      confirmLabel: 'Revoke',
      cancelLabel: 'Keep Pending',
      destructive: true,
      onConfirm: async () => {
        setBusyId(`direct-${item.id}`);
        setErrorMsg(null);
        const res = await revokeJoiningRequest(item.id);
        if (!res.success) setErrorMsg(res.message);
        else await loadAll(false);
        setBusyId(null);
      }
    });
  };

  const handleResendDirect = async (item: OwnerJoiningRequestItem) => {
    setBusyId(`direct-${item.id}`);
    setErrorMsg(null);
    const validRole = ['barber', 'senior_barber', 'manager', 'receptionist'].includes(
      item.proposed_role
    )
      ? (item.proposed_role as 'barber' | 'senior_barber' | 'manager' | 'receptionist')
      : 'barber';
    const res = await sendJoiningRequest({
      workerId: item.worker_id,
      shopId: activeShop.id,
      proposedRole: validRole,
      message: item.message ?? undefined,
      validHours: 24
    });
    setBusyId(null);
    if (!res.success) {
      trimlyAlert('Unable to Resend', res.message);
      return;
    }
    trimlyAlert('Sent', 'Joining request sent successfully.');
    await loadAll(false);
  };

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={() => void loadAll(true)}
      bottomPadding={tabBarHeight + Math.max(insets.bottom, 12) + 20}
      edges={['left', 'right']}
    >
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
            { key: 'all', label: `All (${combined.length})` },
            { key: 'pending', label: 'Pending' },
            { key: 'accepted', label: 'Accepted' },
            { key: 'declined', label: 'Declined' },
            { key: 'expired', label: 'Expired' },
            { key: 'revoked', label: 'Revoked' }
          ]}
          value={filter}
          onChange={v => setFilter(v as InvitationFilter)}
        />
      </View>

      {errorMsg ? (
        <View style={styles.sectionGap}>
          <ErrorBanner message={errorMsg} onRetry={() => void loadAll(false)} />
        </View>
      ) : null}

      {loading && !refreshing ? (
        <LoadingState message="Loading invitations..." size="small" />
      ) : combined.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Ionicons name="mail-open-outline" size={26} color={theme.colors.textMuted} />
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
      ) : filtered.length === 0 ? (
        <Card style={styles.emptyCard}>
          <AppText variant="body" weight="600" color="secondary">
            No {filter} invitations found.
          </AppText>
        </Card>
      ) : (
        <View style={styles.cardsGap}>
          {filtered.map(row => {
            const pill = getStatusPillProps(row.status);
            const isBusy = busyId === row.id;

            if (row.kind === 'direct') {
              const item = row.data;
              return (
                <Card key={row.id} padding={14} style={styles.inviteCard}>
                  <View style={styles.cardTop}>
                    <View style={styles.infoCol}>
                      <AppText variant="body" weight="700" numberOfLines={1}>
                        {item.worker_name}
                      </AppText>
                      <AppText variant="caption" color="accent" weight="700">
                        {item.worker_id} · Direct Request
                      </AppText>
                      <AppText variant="caption" color="secondary">
                        {item.shop_name} · {formatWorkerRoleLabel(item.proposed_role)}
                      </AppText>
                    </View>
                    <StatusPill label={pill.label} tone={pill.tone} />
                  </View>

                  <AppText variant="micro" color="muted">
                    Sent {formatSwitchCodeDateTime(item.created_at)} · Expires{' '}
                    {formatSwitchCodeDateTime(item.expires_at)}
                  </AppText>

                  {item.status === 'pending' ? (
                    <View style={styles.activeActions}>
                      <Button
                        label="Revoke"
                        variant="danger"
                        size="sm"
                        loading={isBusy}
                        disabled={isBusy}
                        onPress={() => handleRevokeDirect(item)}
                      />
                    </View>
                  ) : item.status === 'expired' ? (
                    <View style={styles.activeActions}>
                      <Button
                        label="Resend"
                        variant="outline"
                        size="sm"
                        icon="refresh-outline"
                        loading={isBusy}
                        disabled={isBusy}
                        onPress={() => void handleResendDirect(item)}
                      />
                    </View>
                  ) : null}
                </Card>
              );
            }

            const item = row.data;
            return (
              <Card key={row.id} padding={14} style={styles.inviteCard}>
                <View style={styles.cardTop}>
                  <View style={styles.infoCol}>
                    <AppText variant="body" weight="700" numberOfLines={1}>
                      {item.label || 'Staff Joining Code'}
                    </AppText>
                    <AppText variant="caption" color="secondary">
                      Joining Code · Role: {formatWorkerRoleLabel(item.staff_role)}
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
                      loading={isBusy}
                      disabled={isBusy}
                      onPress={() => handleRevokeCode(item)}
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
