import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  getApprovedSalonLogoUrl,
  SALON_LOGO_REJECTION_REASONS,
  Shop
} from '@quickcut/shared';
import {
  AppText,
  Button,
  EmptyState,
  ErrorBanner,
  SalonLogo,
  StatusPill,
  useTheme
} from '@quickcut/ui';
import { type OwnerSummary } from '../../constants/admin';
import { fetchAdminLogoPreviewUrl, moderateSalonLogo } from '../../services/adminLogoService';

type LogoFilterTab = 'all' | 'pending' | 'approved' | 'rejected';

interface LogoApprovalsModalProps {
  visible: boolean;
  shops: Shop[];
  ownerMap?: Record<string, OwnerSummary>;
  onClose: () => void;
  onRefresh: () => void;
}

export function LogoApprovalsModal({
  visible,
  shops,
  ownerMap,
  onClose,
  onRefresh
}: LogoApprovalsModalProps) {
  const theme = useTheme();
  const [filter, setFilter] = useState<LogoFilterTab>('pending');
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<Shop | null>(null);
  const [selectedReason, setSelectedReason] = useState<string>(SALON_LOGO_REJECTION_REASONS[0]);
  const [customReason, setCustomReason] = useState('');
  const [zoomUri, setZoomUri] = useState<string | null>(null);

  const logoShops = useMemo(() => {
    const withLogos = shops.filter(
      s => (s.logo_status && s.logo_status !== 'none') || s.pending_logo_path || s.logo_path
    );
    if (filter === 'all') return withLogos;
    if (filter === 'pending') {
      return withLogos.filter(s => s.logo_status === 'pending' || Boolean(s.pending_logo_path));
    }
    return withLogos.filter(s => s.logo_status === filter);
  }, [filter, shops]);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    const pathsToLoad = logoShops
      .flatMap(s => [s.pending_logo_path, s.logo_path])
      .filter((p): p is string => Boolean(p && !previewUrls[p]));

    if (pathsToLoad.length === 0) return;

    void Promise.all(
      pathsToLoad.slice(0, 20).map(async p => {
        const url = await fetchAdminLogoPreviewUrl(p).catch(() => null);
        return [p, url] as const;
      })
    ).then(results => {
      if (!alive) return;
      setPreviewUrls(prev => {
        const next = { ...prev };
        for (const [p, url] of results) {
          if (url) next[p] = url;
        }
        return next;
      });
    });

    return () => {
      alive = false;
    };
  }, [logoShops, previewUrls, visible]);

  const handleModerate = async (
    shopId: string,
    decision: 'approve' | 'reject' | 'remove',
    reason?: string
  ) => {
    setBusyId(shopId);
    setErrorMsg(null);
    try {
      await moderateSalonLogo(shopId, decision, reason);
      setRejectTarget(null);
      setCustomReason('');
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to moderate salon logo.');
    } finally {
      setBusyId(null);
    }
  };

  const confirmRemove = (shop: Shop) => {
    Alert.alert(
      'Remove Inappropriate Logo?',
      `This will remove the logo for ${shop.name} and restore initials.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => void handleModerate(shop.id, 'remove', 'Removed by administrator')
        }
      ]
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
        <View
          style={[
            styles.header,
            { backgroundColor: theme.colors.surface, borderBottomColor: theme.colors.borderSubtle }
          ]}
        >
          <TouchableOpacity onPress={onClose} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
          </TouchableOpacity>
          <AppText variant="subheading" weight="800" color="primary" style={{ flex: 1 }}>
            Logo Approvals
          </AppText>
          <TouchableOpacity onPress={onRefresh} style={styles.backBtn}>
            <Ionicons name="refresh-outline" size={20} color={theme.colors.text} />
          </TouchableOpacity>
        </View>

        <View style={styles.tabsRow}>
          {(['pending', 'approved', 'rejected', 'all'] as const).map(tab => {
            const active = filter === tab;
            return (
              <TouchableOpacity
                key={tab}
                onPress={() => setFilter(tab)}
                style={[
                  styles.tabChip,
                  {
                    backgroundColor: active ? '#381B15' : theme.colors.surface,
                    borderColor: active ? '#C9A968' : theme.colors.border
                  }
                ]}
              >
                <AppText
                  variant="caption"
                  weight="700"
                  style={{ color: active ? '#FFFFFF' : theme.colors.textSecondary }}
                >
                  {tab.charAt(0).toUpperCase() + tab.slice(1)}
                </AppText>
              </TouchableOpacity>
            );
          })}
        </View>

        {errorMsg ? (
          <View style={{ paddingHorizontal: 16, marginBottom: 8 }}>
            <ErrorBanner message={errorMsg} />
          </View>
        ) : null}

        <FlatList
          data={logoShops}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <EmptyState
              icon="images-outline"
              title="No logo submissions"
              subtitle={`No ${filter === 'all' ? '' : filter + ' '}salon logos found.`}
            />
          }
          renderItem={({ item: shop }) => {
            const ownerName = ownerMap?.[shop.owner_id]?.full_name || 'Salon Owner';
            const submittedUrl = shop.pending_logo_path
              ? previewUrls[shop.pending_logo_path] ?? null
              : null;
            const approvedUrl =
              (shop.logo_path ? previewUrls[shop.logo_path] : null) ??
              getApprovedSalonLogoUrl(shop);
            const sizeBytes = shop.pending_logo_size_bytes ?? shop.logo_size_bytes;
            const width = shop.pending_logo_width ?? shop.logo_width;
            const height = shop.pending_logo_height ?? shop.logo_height;
            const isBusy = busyId === shop.id;

            return (
              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
                ]}
              >
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <AppText variant="subheading" weight="800" color="primary" numberOfLines={1}>
                      {shop.name}
                    </AppText>
                    <AppText variant="caption" color="secondary">
                      ID: {shop.id.slice(0, 8)} · Owner: {ownerName}
                    </AppText>
                  </View>
                  <StatusPill
                    label={(shop.logo_status || 'none').toUpperCase()}
                    tone={
                      shop.logo_status === 'approved'
                        ? 'success'
                        : shop.logo_status === 'pending'
                          ? 'warning'
                          : 'danger'
                    }
                  />
                </View>

                <View style={styles.previewsRow}>
                  {shop.pending_logo_path ? (
                    <TouchableOpacity
                      onPress={() => submittedUrl && setZoomUri(submittedUrl)}
                      style={styles.previewBox}
                    >
                      <AppText variant="micro" weight="700" color="muted">
                        SUBMITTED
                      </AppText>
                      <SalonLogo name={shop.name} uri={submittedUrl} size={64} />
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity
                    onPress={() => approvedUrl && setZoomUri(approvedUrl)}
                    style={styles.previewBox}
                  >
                    <AppText variant="micro" weight="700" color="muted">
                      ACTIVE APPROVED
                    </AppText>
                    <SalonLogo name={shop.name} uri={approvedUrl} size={64} />
                  </TouchableOpacity>

                  <View style={styles.metaCol}>
                    {sizeBytes ? (
                      <AppText variant="caption" color="secondary">
                        Size: {(sizeBytes / 1024).toFixed(2)} KB ({sizeBytes} B)
                      </AppText>
                    ) : null}
                    {width && height ? (
                      <AppText variant="caption" color="secondary">
                        Dimensions: {width} × {height} px
                      </AppText>
                    ) : null}
                    {shop.logo_updated_at ? (
                      <AppText variant="caption" color="muted">
                        Uploaded: {new Date(shop.logo_updated_at).toLocaleString()}
                      </AppText>
                    ) : null}
                  </View>
                </View>

                {shop.logo_rejection_reason ? (
                  <AppText variant="caption" color="danger">
                    Reason: {shop.logo_rejection_reason}
                  </AppText>
                ) : null}

                {isBusy ? (
                  <ActivityIndicator size="small" color={theme.colors.ink} />
                ) : (
                  <View style={styles.actionsRow}>
                    {shop.pending_logo_path ? (
                      <>
                        <Button
                          label="Approve"
                          variant="primary"
                          size="sm"
                          onPress={() => void handleModerate(shop.id, 'approve')}
                          style={{ flex: 1 }}
                        />
                        <Button
                          label="Reject"
                          variant="outline"
                          size="sm"
                          onPress={() => {
                            setRejectTarget(shop);
                            setSelectedReason(SALON_LOGO_REJECTION_REASONS[0]);
                          }}
                          style={{ flex: 1 }}
                        />
                      </>
                    ) : null}
                    {shop.logo_path || shop.pending_logo_path ? (
                      <Button
                        label="Remove"
                        variant="ghost"
                        size="sm"
                        onPress={() => confirmRemove(shop)}
                      />
                    ) : null}
                  </View>
                )}
              </View>
            );
          }}
        />

        {/* Rejection Reason Modal */}
        <Modal
          visible={Boolean(rejectTarget)}
          transparent
          animationType="fade"
          onRequestClose={() => setRejectTarget(null)}
        >
          <View style={styles.modalBackdrop}>
            <View
              style={[
                styles.reasonCard,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
              ]}
            >
              <AppText variant="heading" weight="800" color="primary">
                Reject Salon Logo
              </AppText>
              <AppText variant="caption" color="secondary">
                Select a rejection reason for {rejectTarget?.name}:
              </AppText>

              <View style={styles.reasonsList}>
                {SALON_LOGO_REJECTION_REASONS.map(reason => {
                  const active = selectedReason === reason;
                  return (
                    <TouchableOpacity
                      key={reason}
                      onPress={() => setSelectedReason(reason)}
                      style={[
                        styles.reasonChip,
                        {
                          backgroundColor: active ? '#381B15' : theme.colors.background,
                          borderColor: active ? '#C9A968' : theme.colors.border
                        }
                      ]}
                    >
                      <AppText
                        variant="caption"
                        weight="700"
                        style={{ color: active ? '#FFFFFF' : theme.colors.text }}
                      >
                        {reason}
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {selectedReason === 'Other' ? (
                <TextInput
                  value={customReason}
                  onChangeText={setCustomReason}
                  placeholder="Enter rejection reason..."
                  placeholderTextColor={theme.colors.textMuted}
                  style={[
                    styles.reasonInput,
                    { color: theme.colors.text, borderColor: theme.colors.border }
                  ]}
                />
              ) : null}

              <View style={styles.actionsRow}>
                <Button
                  label="Cancel"
                  variant="outline"
                  onPress={() => setRejectTarget(null)}
                  style={{ flex: 1 }}
                />
                <Button
                  label="Confirm Reject"
                  variant="primary"
                  onPress={() => {
                    if (!rejectTarget) return;
                    const finalReason =
                      selectedReason === 'Other'
                        ? customReason.trim() || 'Other policy violation'
                        : selectedReason;
                    void handleModerate(rejectTarget.id, 'reject', finalReason);
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </View>
        </Modal>

        {/* Preview Zoom Modal */}
        <Modal
          visible={Boolean(zoomUri)}
          transparent
          animationType="fade"
          onRequestClose={() => setZoomUri(null)}
        >
          <TouchableOpacity
            style={styles.zoomBackdrop}
            activeOpacity={1}
            onPress={() => setZoomUri(null)}
          >
            {zoomUri ? (
              <Image source={{ uri: zoomUri }} style={styles.zoomImg} resizeMode="contain" />
            ) : null}
          </TouchableOpacity>
        </Modal>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center'
  },
  tabsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12
  },
  tabChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 32,
    gap: 12
  },
  card: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    gap: 12
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  previewsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14
  },
  previewBox: {
    alignItems: 'center',
    gap: 4
  },
  metaCol: {
    flex: 1,
    gap: 3
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center'
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 12, 8, 0.55)',
    justifyContent: 'center',
    padding: 20
  },
  reasonCard: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 18,
    gap: 12
  },
  reasonsList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  reasonChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6
  },
  reasonInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  zoomBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24
  },
  zoomImg: {
    width: 256,
    height: 256,
    borderRadius: 128,
    borderWidth: 2,
    borderColor: '#C9A968'
  }
});
