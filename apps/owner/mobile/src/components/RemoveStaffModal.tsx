import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type Barber,
  fetchStaffRemovalPreview,
  type StaffRemovalPreview
} from '@quickcut/shared';
import {
  AppText,
  Avatar,
  Button,
  Card,
  DetailRow,
  ErrorBanner,
  LoadingState,
  ModalSheet,
  useTheme
} from '@quickcut/ui';

interface RemoveStaffModalProps {
  visible: boolean;
  shopId: string;
  barber: Barber | null;
  fallbackJoinedAt?: string | null;
  fallbackCompletedCount?: number;
  removing: boolean;
  errorMsg: string | null;
  onClose: () => void;
  onConfirmRemove: (reason: string) => void;
  onGoToQueue?: () => void;
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return 'Not available';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not available';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function RemoveStaffModal({
  visible,
  shopId,
  barber,
  fallbackJoinedAt,
  fallbackCompletedCount = 0,
  removing,
  errorMsg,
  onClose,
  onConfirmRemove,
  onGoToQueue
}: RemoveStaffModalProps) {
  const theme = useTheme();
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<StaffRemovalPreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  useEffect(() => {
    if (!visible || !barber) {
      setReason('');
      setPreview(null);
      return;
    }

    let alive = true;
    setLoadingPreview(true);
    void fetchStaffRemovalPreview(shopId, barber.id).then(res => {
      if (!alive) return;
      setPreview(res.success ? res : null);
      setLoadingPreview(false);
    });
    return () => {
      alive = false;
    };
  }, [barber, shopId, visible]);

  if (!barber) return null;

  const displayName = preview?.worker_name || barber.name;
  const workerId = preview?.worker_id || 'TR-ST Pending';
  const joinedAt = preview?.joined_at || fallbackJoinedAt || barber.created_at;
  const completedServices = preview?.completed_services ?? fallbackCompletedCount;
  const hasActiveBookings = Boolean(preview?.has_active_bookings);
  const activeQueue = preview?.active_queue_count ?? 0;
  const activeAppts = preview?.active_appointment_count ?? 0;
  const onBreak = Boolean(preview?.on_active_break);

  return (
    <ModalSheet
      visible={visible}
      onClose={removing ? () => undefined : onClose}
      title="Remove Staff Member?"
      subtitle="This staff member will lose access to your salon. Their Trimmly account, Worker ID, ratings and professional history will remain available."
    >
      <View style={styles.container}>
        {loadingPreview ? (
          <LoadingState message="Checking active bookings..." size="small" />
        ) : null}

        {/* Worker identity summary */}
        <Card style={styles.workerCard}>
          <View style={styles.workerHeader}>
            {preview?.avatar_url ? (
              <Image
                source={{ uri: preview.avatar_url }}
                style={styles.avatarImg}
                resizeMode="cover"
                accessibilityLabel={displayName}
              />
            ) : (
              <Avatar name={displayName} size="md" variant="ink" />
            )}
            <View style={styles.workerMeta}>
              <AppText variant="body" weight="800" numberOfLines={1}>
                {displayName}
              </AppText>
              <AppText variant="caption" color="accent" weight="700">
                {workerId}
              </AppText>
            </View>
          </View>

          <DetailRow label="Joining date" value={formatDate(joinedAt)} />
          <DetailRow label="Completed services" value={String(completedServices)} isLast />
        </Card>

        {/* Active booking guard */}
        {hasActiveBookings ? (
          <Card
            style={[
              styles.warningCard,
              {
                borderColor: theme.colors.status.warning.border,
                backgroundColor: theme.colors.status.warning.bg
              }
            ]}
          >
            <View style={styles.warningHead}>
              <Ionicons
                name="alert-circle"
                size={18}
                color={theme.colors.status.warning.text}
              />
              <AppText
                variant="caption"
                weight="700"
                style={{ color: theme.colors.status.warning.text, flex: 1 }}
              >
                This staff member has active bookings. Please reassign or complete them before removing the staff member.
              </AppText>
            </View>
            <AppText
              variant="micro"
              style={{ color: theme.colors.status.warning.text }}
            >
              Active queue: {activeQueue} · Upcoming appointments: {activeAppts}
            </AppText>
            {onGoToQueue ? (
              <Button
                label="Reassign in Live Queue"
                variant="outline"
                size="sm"
                icon="swap-horizontal-outline"
                onPress={() => {
                  onClose();
                  onGoToQueue();
                }}
              />
            ) : null}
          </Card>
        ) : null}

        {/* Active break auto-close info */}
        {onBreak && !hasActiveBookings ? (
          <Card muted style={styles.infoNotice}>
            <Ionicons name="cafe-outline" size={16} color={theme.colors.accent} />
            <AppText variant="caption" color="secondary" style={{ flex: 1 }}>
              This worker is currently on break. Their active break will be closed automatically and all break history will be preserved.
            </AppText>
          </Card>
        ) : null}

        {errorMsg ? <ErrorBanner message={errorMsg} /> : null}

        {/* Optional removal reason */}
        <View style={styles.reasonGroup}>
          <AppText variant="caption" weight="700" color="secondary">
            Removal reason (optional)
          </AppText>
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder="e.g. Relocated, contract ended, requested transfer..."
            placeholderTextColor={theme.colors.textMuted}
            multiline
            maxLength={300}
            editable={!removing}
            style={[
              styles.reasonInput,
              {
                borderColor: theme.colors.border,
                color: theme.colors.text,
                backgroundColor: theme.colors.surface
              }
            ]}
          />
        </View>

        {/* Actions */}
        <View style={styles.actionsRow}>
          <Button
            label="Cancel"
            variant="outline"
            disabled={removing}
            onPress={onClose}
            style={{ flex: 1 }}
          />
          <Button
            label="Remove from Salon"
            variant="danger"
            loading={removing}
            disabled={removing || loadingPreview || hasActiveBookings}
            onPress={() => onConfirmRemove(reason.trim())}
            style={{ flex: 1 }}
          />
        </View>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  workerCard: { padding: 14, gap: 8 },
  workerHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  avatarImg: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: '#C9A968'
  },
  workerMeta: { flex: 1, gap: 2 },
  warningCard: { padding: 12, gap: 8, borderWidth: 1 },
  warningHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  infoNotice: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 },
  reasonGroup: { gap: 6 },
  reasonInput: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    minHeight: 72,
    textAlignVertical: 'top',
    fontSize: 14
  },
  actionsRow: { flexDirection: 'row', gap: 10 }
});
