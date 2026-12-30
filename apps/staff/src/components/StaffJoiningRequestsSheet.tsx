import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatWorkerRoleLabel,
  type StaffIncomingAccessRequest,
  type StaffIncomingJoiningRequest
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  LoadingState,
  ModalSheet,
  SalonLogo,
  SegmentedControl,
  showConfirmDialog,
  StatusPill,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import {
  acceptIncomingJoiningRequest,
  declineIncomingJoiningRequest,
  fetchStaffIncomingRequests,
  respondToProfileAccessRequest
} from '../services/staffProfessionalService';

interface StaffJoiningRequestsSheetProps {
  visible: boolean;
  currentShopName: string;
  hasActiveInChair: boolean;
  onClose: () => void;
  onChanged: (joinedNewShop?: boolean) => void;
}

export function StaffJoiningRequestsSheet({
  visible,
  currentShopName,
  hasActiveInChair,
  onClose,
  onChanged
}: StaffJoiningRequestsSheetProps) {
  const theme = useTheme();
  const [tab, setTab] = useState<'joining' | 'access'>('joining');
  const [joining, setJoining] = useState<StaffIncomingJoiningRequest[]>([]);
  const [access, setAccess] = useState<StaffIncomingAccessRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await fetchStaffIncomingRequests();
    if (!res.success) {
      setErrorMsg(res.message || 'Could not load requests.');
    } else {
      setJoining(res.joiningRequests);
      setAccess(res.accessRequests);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (visible) {
      void load();
    }
  }, [load, visible]);

  const handleAccept = (req: StaffIncomingJoiningRequest) => {
    if (hasActiveInChair) {
      trimlyAlert(
        'Finish Active Service',
        'Complete your active customer service before switching salons.'
      );
      return;
    }
    showConfirmDialog({
      title: `Join ${req.shop_name}?`,
      message: `Accepting will move your active assignment from ${currentShopName} to ${req.shop_name} as ${formatWorkerRoleLabel(req.proposed_role)}. Your Trimmly Worker ID, ratings, and previous employment history are preserved.`,
      confirmLabel: 'Accept & Join',
      cancelLabel: 'Cancel',
      onConfirm: async () => {
        setBusyId(req.id);
        const res = await acceptIncomingJoiningRequest(req.id);
        setBusyId(null);
        if (!res.success) {
          trimlyAlert('Unable to Accept', res.message);
          return;
        }
        trimlyAlert('Joined Salon', res.message);
        onChanged(true);
        onClose();
      }
    });
  };

  const handleDecline = (req: StaffIncomingJoiningRequest) => {
    showConfirmDialog({
      title: 'Decline Request',
      message: `Decline invitation from ${req.shop_name}? Your current salon assignment stays unchanged.`,
      confirmLabel: 'Decline',
      cancelLabel: 'Keep',
      destructive: true,
      onConfirm: async () => {
        setBusyId(req.id);
        const res = await declineIncomingJoiningRequest(req.id);
        setBusyId(null);
        if (!res.success) trimlyAlert('Failed', res.message);
        else {
          await load();
          onChanged(false);
        }
      }
    });
  };

  const handleAccessDecision = async (
    req: StaffIncomingAccessRequest,
    decision: 'approved' | 'rejected' | 'revoked'
  ) => {
    setBusyId(req.id);
    const res = await respondToProfileAccessRequest(req.id, decision);
    setBusyId(null);
    if (!res.success) trimlyAlert('Failed', res.message);
    else {
      await load();
      onChanged(false);
    }
  };

  const pendingJoiningCount = joining.filter(j => j.status === 'pending').length;
  const pendingAccessCount = access.filter(a => a.status === 'pending').length;

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Joining Requests"
      subtitle="Salon invitations & full profile access requests"
    >
      <View style={styles.container}>
        <SegmentedControl
          options={[
            { key: 'joining', label: `Salons (${pendingJoiningCount})` },
            { key: 'access', label: `Profile Access (${pendingAccessCount})` }
          ]}
          value={tab}
          onChange={v => setTab(v as 'joining' | 'access')}
        />

        {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void load()} /> : null}

        {loading ? (
          <LoadingState message="Loading requests..." size="small" />
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
            {tab === 'joining' ? (
              joining.length === 0 ? (
                <Card style={styles.emptyCard}>
                  <Ionicons name="mail-open-outline" size={26} color={theme.colors.textMuted} />
                  <AppText variant="body" weight="700">
                    No joining requests yet
                  </AppText>
                  <AppText variant="caption" color="secondary" align="center">
                    When a salon owner invites your Worker ID, it will appear here.
                  </AppText>
                </Card>
              ) : (
                joining.map(req => (
                  <Card key={req.id} style={styles.card}>
                    <View style={styles.cardHead}>
                      <SalonLogo name={req.shop_name} uri={req.shop_logo_url} size={42} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <AppText variant="body" weight="800">
                          {req.shop_name}
                        </AppText>
                        <AppText variant="caption" color="secondary">
                          {req.owner_name ? `Owner: ${req.owner_name} · ` : ''}
                          {formatWorkerRoleLabel(req.proposed_role)}
                        </AppText>
                      </View>
                      <StatusPill
                        label={req.status.toUpperCase()}
                        tone={
                          req.status === 'pending'
                            ? 'warning'
                            : req.status === 'accepted'
                              ? 'success'
                              : req.status === 'revoked'
                                ? 'danger'
                                : 'neutral'
                        }
                      />
                    </View>
                    <AppText variant="caption" color="secondary" numberOfLines={2}>
                      {req.shop_address}
                    </AppText>
                    {req.message ? (
                      <AppText variant="caption" color="primary" style={styles.messageText}>
                        &ldquo;{req.message}&rdquo;
                      </AppText>
                    ) : null}
                    <AppText variant="micro" color="muted">
                      Sent {new Date(req.created_at).toLocaleDateString('en-IN')} · Expires{' '}
                      {new Date(req.expires_at).toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short'
                      })}
                    </AppText>
                    {req.status === 'pending' ? (
                      <View style={styles.actionsRow}>
                        <Button
                          label="Decline"
                          variant="outline"
                          size="sm"
                          disabled={busyId === req.id}
                          onPress={() => handleDecline(req)}
                          style={{ flex: 1 }}
                        />
                        <Button
                          label="Accept"
                          variant="primary"
                          size="sm"
                          loading={busyId === req.id}
                          disabled={busyId === req.id}
                          onPress={() => handleAccept(req)}
                          style={{ flex: 1 }}
                        />
                      </View>
                    ) : null}
                  </Card>
                ))
              )
            ) : access.length === 0 ? (
              <Card style={styles.emptyCard}>
                <Ionicons
                  name="shield-checkmark-outline"
                  size={26}
                  color={theme.colors.textMuted}
                />
                <AppText variant="body" weight="700">
                  No profile access requests
                </AppText>
                <AppText variant="caption" color="secondary" align="center">
                  Owners must get your approval to view restricted employment history.
                </AppText>
              </Card>
            ) : (
              access.map(req => (
                <Card key={req.id} style={styles.card}>
                  <View style={styles.cardHead}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <AppText variant="body" weight="700">
                        {req.shop_name}
                      </AppText>
                      <AppText variant="caption" color="secondary">
                        {req.owner_name || 'Salon Owner'}
                      </AppText>
                    </View>
                    <StatusPill
                      label={req.status.toUpperCase()}
                      tone={
                        req.status === 'pending'
                          ? 'warning'
                          : req.status === 'approved'
                            ? 'success'
                            : 'neutral'
                      }
                    />
                  </View>
                  <AppText variant="micro" color="muted">
                    Requested {new Date(req.requested_at).toLocaleDateString('en-IN')}
                  </AppText>
                  {req.status === 'pending' ? (
                    <View style={styles.actionsRow}>
                      <Button
                        label="Decline"
                        variant="outline"
                        size="sm"
                        disabled={busyId === req.id}
                        onPress={() => void handleAccessDecision(req, 'rejected')}
                        style={{ flex: 1 }}
                      />
                      <Button
                        label="Approve"
                        variant="primary"
                        size="sm"
                        loading={busyId === req.id}
                        disabled={busyId === req.id}
                        onPress={() => void handleAccessDecision(req, 'approved')}
                        style={{ flex: 1 }}
                      />
                    </View>
                  ) : req.status === 'approved' ? (
                    <View style={styles.actionsRow}>
                      <Button
                        label="Revoke Access"
                        variant="danger"
                        size="sm"
                        loading={busyId === req.id}
                        onPress={() => void handleAccessDecision(req, 'revoked')}
                      />
                    </View>
                  ) : null}
                </Card>
              ))
            )}
          </ScrollView>
        )}
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, maxHeight: 500 },
  list: { gap: 10, paddingBottom: 12 },
  emptyCard: { alignItems: 'center', gap: 6, padding: 20 },
  card: { gap: 8, padding: 14 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  messageText: { fontStyle: 'italic' },
  actionsRow: { flexDirection: 'row', gap: 8, marginTop: 2 }
});
