import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatImageBytes,
  getApprovedSalonCoverUrl,
  getApprovedSalonLogoUrl,
  SALON_COVER_REJECTION_REASONS,
  SALON_LOGO_REJECTION_REASONS,
  type SalonImageStorageStats,
  type SalonImageType,
  Shop
} from '@quickcut/shared';
import {
  AppText,
  Button,
  EmptyState,
  ErrorBanner,
  FullscreenImageViewer,
  SalonLogo,
  StatusPill,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import { type OwnerSummary } from '../../constants/admin';
import {
  fetchAdminImagePreviewUrl,
  fetchAdminSalonImageStorageStats,
  moderateSalonImage
} from '../../services/adminLogoService';

type ImageTypeTab = 'all' | 'logo' | 'cover';
type StatusFilterTab = 'pending' | 'approved' | 'rejected';

interface ApprovalRowItem {
  key: string;
  shop: Shop;
  imageType: SalonImageType;
  status: string;
  activePath: string | null;
  pendingPath: string | null;
  sizeBytes: number | null;
  width: number | null;
  height: number | null;
  updatedAt: string | null;
  rejectionReason: string | null;
}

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
  const [typeTab, setTypeTab] = useState<ImageTypeTab>('all');
  const [statusTab, setStatusTab] = useState<StatusFilterTab>('pending');
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [storageStats, setStorageStats] = useState<SalonImageStorageStats | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<ApprovalRowItem | null>(null);
  const [selectedReason, setSelectedReason] = useState<string>(SALON_LOGO_REJECTION_REASONS[0]);
  const [customReason, setCustomReason] = useState('');
  const [viewerImage, setViewerImage] = useState<{ uri: string; title: string } | null>(null);

  const items = useMemo<ApprovalRowItem[]>(() => {
    const out: ApprovalRowItem[] = [];
    for (const shop of shops) {
      if (typeTab === 'all' || typeTab === 'logo') {
        const hasLogo =
          (shop.logo_status && shop.logo_status !== 'none') ||
          Boolean(shop.pending_logo_path) ||
          Boolean(shop.logo_path);
        if (hasLogo) {
          const effectiveStatus = shop.pending_logo_path ? 'pending' : shop.logo_status || 'none';
          if (effectiveStatus === statusTab) {
            out.push({
              key: `${shop.id}:logo`,
              shop,
              imageType: 'logo',
              status: effectiveStatus,
              activePath: shop.logo_path ?? null,
              pendingPath: shop.pending_logo_path ?? null,
              sizeBytes: shop.pending_logo_size_bytes ?? shop.logo_size_bytes ?? null,
              width: shop.pending_logo_width ?? shop.logo_width ?? null,
              height: shop.pending_logo_height ?? shop.logo_height ?? null,
              updatedAt: shop.logo_updated_at ?? null,
              rejectionReason: shop.logo_rejection_reason ?? null
            });
          }
        }
      }

      if (typeTab === 'all' || typeTab === 'cover') {
        const hasCover =
          (shop.cover_photo_status && shop.cover_photo_status !== 'none') ||
          Boolean(shop.pending_cover_photo_path) ||
          Boolean(shop.cover_photo_path);
        if (hasCover) {
          const effectiveStatus = shop.pending_cover_photo_path
            ? 'pending'
            : shop.cover_photo_status || 'none';
          if (effectiveStatus === statusTab) {
            out.push({
              key: `${shop.id}:cover`,
              shop,
              imageType: 'cover',
              status: effectiveStatus,
              activePath: shop.cover_photo_path ?? null,
              pendingPath: shop.pending_cover_photo_path ?? null,
              sizeBytes: shop.pending_cover_photo_size_bytes ?? shop.cover_photo_size_bytes ?? null,
              width: shop.pending_cover_photo_width ?? shop.cover_photo_width ?? null,
              height: shop.pending_cover_photo_height ?? shop.cover_photo_height ?? null,
              updatedAt: shop.cover_photo_uploaded_at ?? null,
              rejectionReason: shop.cover_photo_rejection_reason ?? null
            });
          }
        }
      }
    }
    return out;
  }, [shops, statusTab, typeTab]);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    void fetchAdminSalonImageStorageStats().then(stats => {
      if (alive && stats) setStorageStats(stats);
    });
    return () => {
      alive = false;
    };
  }, [visible, shops]);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    const toLoad: Array<{ key: string; path: string; imageType: SalonImageType }> = [];
    for (const item of items) {
      if (item.pendingPath && !previewUrls[`${item.imageType}:${item.pendingPath}`]) {
        toLoad.push({
          key: `${item.imageType}:${item.pendingPath}`,
          path: item.pendingPath,
          imageType: item.imageType
        });
      }
      if (item.activePath && !previewUrls[`${item.imageType}:${item.activePath}`]) {
        toLoad.push({
          key: `${item.imageType}:${item.activePath}`,
          path: item.activePath,
          imageType: item.imageType
        });
      }
    }
    if (toLoad.length === 0) return;

    void Promise.all(
      toLoad.slice(0, 20).map(async req => {
        const url = await fetchAdminImagePreviewUrl(req.path, req.imageType).catch(() => null);
        return [req.key, url] as const;
      })
    ).then(results => {
      if (!alive) return;
      setPreviewUrls(prev => {
        const next = { ...prev };
        for (const [k, url] of results) {
          if (url) next[k] = url;
        }
        return next;
      });
    });

    return () => {
      alive = false;
    };
  }, [items, previewUrls, visible]);

  const handleModerate = async (
    item: ApprovalRowItem,
    decision: 'approve' | 'reject' | 'remove' | 'request_replacement',
    reason?: string
  ) => {
    setBusyKey(item.key);
    setErrorMsg(null);
    try {
      await moderateSalonImage(item.shop.id, item.imageType, decision, reason);
      setRejectTarget(null);
      setCustomReason('');
      onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : `Unable to moderate salon ${item.imageType}.`
      );
    } finally {
      setBusyKey(null);
    }
  };

  const confirmRemove = (item: ApprovalRowItem) => {
    const label = item.imageType === 'logo' ? 'logo' : 'shop cover photo';
    trimlyAlert(
      `Remove ${label}?`,
      `This removes only the ${label} for ${item.shop.name}. The other image type will not be affected.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => void handleModerate(item, 'remove', 'Removed by administrator')
        }
      ]
    );
  };

  const reasonChoices =
    rejectTarget?.imageType === 'cover'
      ? SALON_COVER_REJECTION_REASONS
      : SALON_LOGO_REJECTION_REASONS;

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
            Salon Image Approvals
          </AppText>
          <TouchableOpacity onPress={onRefresh} style={styles.backBtn}>
            <Ionicons name="refresh-outline" size={20} color={theme.colors.text} />
          </TouchableOpacity>
        </View>

        {storageStats ? (
          <View style={[styles.statsStrip, { backgroundColor: '#381B15', borderColor: '#C9A968' }]}>
            <View style={styles.statCell}>
              <AppText variant="micro" style={{ color: '#E8D5A8' }}>
                LOGOS ({storageStats.salons_with_logo})
              </AppText>
              <AppText variant="caption" weight="800" style={{ color: '#FFFFFF' }}>
                {formatImageBytes(storageStats.total_logo_bytes)}
              </AppText>
            </View>
            <View style={styles.statCell}>
              <AppText variant="micro" style={{ color: '#E8D5A8' }}>
                COVERS ({storageStats.salons_with_cover})
              </AppText>
              <AppText variant="caption" weight="800" style={{ color: '#FFFFFF' }}>
                {formatImageBytes(storageStats.total_cover_bytes)}
              </AppText>
            </View>
            <View style={styles.statCell}>
              <AppText variant="micro" style={{ color: '#E8D5A8' }}>
                TOTAL MANAGED
              </AppText>
              <AppText variant="caption" weight="800" style={{ color: '#C9A968' }}>
                {formatImageBytes(storageStats.total_managed_bytes)}
              </AppText>
            </View>
          </View>
        ) : null}

        {/* Type Tabs: All | Logos | Shop Photos */}
        <View style={styles.tabsRow}>
          {(
            [
              { key: 'all', label: 'All' },
              { key: 'logo', label: 'Logos' },
              { key: 'cover', label: 'Shop Photos' }
            ] as const
          ).map(tab => {
            const active = typeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                onPress={() => setTypeTab(tab.key)}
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
                  {tab.label}
                </AppText>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Status Filters: Pending | Approved | Rejected */}
        <View style={styles.tabsRow}>
          {(['pending', 'approved', 'rejected'] as const).map(tab => {
            const active = statusTab === tab;
            return (
              <TouchableOpacity
                key={tab}
                onPress={() => setStatusTab(tab)}
                style={[
                  styles.subTabChip,
                  {
                    borderBottomColor: active ? '#381B15' : 'transparent'
                  }
                ]}
              >
                <AppText
                  variant="caption"
                  weight={active ? '800' : '600'}
                  color={active ? 'primary' : 'muted'}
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
          data={items}
          keyExtractor={item => item.key}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <EmptyState
              icon="images-outline"
              title="No image submissions"
              subtitle={`No ${statusTab} ${typeTab === 'all' ? 'salon images' : typeTab === 'logo' ? 'logos' : 'shop photos'} found.`}
            />
          }
          renderItem={({ item }) => {
            const ownerName = ownerMap?.[item.shop.owner_id]?.full_name || 'Salon Owner';
            const submittedUrl = item.pendingPath
              ? (previewUrls[`${item.imageType}:${item.pendingPath}`] ?? null)
              : null;
            const approvedUrl =
              (item.activePath ? previewUrls[`${item.imageType}:${item.activePath}`] : null) ??
              (item.imageType === 'logo'
                ? getApprovedSalonLogoUrl(item.shop)
                : getApprovedSalonCoverUrl(item.shop));
            const isBusy = busyKey === item.key;

            return (
              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
                ]}
              >
                <View style={styles.cardHeader}>
                  <View style={styles.cardHeaderLeft}>
                    <AppText variant="subheading" weight="800" color="primary" numberOfLines={1}>
                      {item.shop.name}
                    </AppText>
                    <AppText variant="caption" color="secondary">
                      {item.imageType === 'logo' ? 'Salon Logo' : 'Shop Cover Photo'} · Owner:{' '}
                      {ownerName}
                    </AppText>
                  </View>
                  <View style={styles.statusWrap}>
                    <StatusPill
                      label={item.status.toUpperCase()}
                      tone={
                        item.status === 'approved'
                          ? 'success'
                          : item.status === 'pending'
                            ? 'warning'
                            : 'danger'
                      }
                    />
                  </View>
                </View>

                <View style={styles.previewsRow}>
                  {item.pendingPath ? (
                    <TouchableOpacity
                      onPress={() =>
                        submittedUrl &&
                        setViewerImage({
                          uri: submittedUrl,
                          title: `${item.shop.name} — Submitted ${item.imageType}`
                        })
                      }
                      style={styles.previewBox}
                    >
                      <AppText variant="micro" weight="700" color="muted">
                        SUBMITTED
                      </AppText>
                      {item.imageType === 'logo' ? (
                        <SalonLogo name={item.shop.name} uri={submittedUrl} size={64} />
                      ) : submittedUrl ? (
                        <Image
                          source={{ uri: submittedUrl }}
                          style={styles.coverThumb}
                          resizeMode="cover"
                        />
                      ) : (
                        <View style={styles.coverThumbEmpty} />
                      )}
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity
                    onPress={() =>
                      approvedUrl &&
                      setViewerImage({
                        uri: approvedUrl,
                        title: `${item.shop.name} — Active ${item.imageType}`
                      })
                    }
                    style={styles.previewBox}
                  >
                    <AppText variant="micro" weight="700" color="muted">
                      ACTIVE
                    </AppText>
                    {item.imageType === 'logo' ? (
                      <SalonLogo name={item.shop.name} uri={approvedUrl} size={64} />
                    ) : approvedUrl ? (
                      <Image
                        source={{ uri: approvedUrl }}
                        style={styles.coverThumb}
                        resizeMode="cover"
                      />
                    ) : (
                      <View style={styles.coverThumbEmpty} />
                    )}
                  </TouchableOpacity>

                  <View style={styles.metaCol}>
                    {item.sizeBytes ? (
                      <AppText variant="caption" color="secondary">
                        Size: {formatImageBytes(item.sizeBytes)}
                      </AppText>
                    ) : null}
                    {item.width && item.height ? (
                      <AppText variant="caption" color="secondary">
                        {item.width} × {item.height} px
                      </AppText>
                    ) : null}
                    {item.updatedAt ? (
                      <AppText variant="caption" color="muted">
                        {new Date(item.updatedAt).toLocaleDateString()}
                      </AppText>
                    ) : null}
                  </View>
                </View>

                {item.rejectionReason ? (
                  <AppText variant="caption" color="danger">
                    Reason: {item.rejectionReason}
                  </AppText>
                ) : null}

                {isBusy ? (
                  <ActivityIndicator size="small" color={theme.colors.ink} />
                ) : (
                  <View style={styles.actionsRow}>
                    {item.pendingPath ? (
                      <>
                        <Button
                          label="Approve"
                          variant="primary"
                          size="sm"
                          onPress={() => void handleModerate(item, 'approve')}
                          style={{ flex: 1 }}
                        />
                        <Button
                          label="Reject"
                          variant="outline"
                          size="sm"
                          onPress={() => {
                            setSelectedReason(
                              item.imageType === 'cover'
                                ? SALON_COVER_REJECTION_REASONS[0]
                                : SALON_LOGO_REJECTION_REASONS[0]
                            );
                            setRejectTarget(item);
                          }}
                          style={{ flex: 1 }}
                        />
                      </>
                    ) : null}
                    {item.activePath || item.pendingPath ? (
                      <Button
                        label="Remove"
                        variant="ghost"
                        size="sm"
                        onPress={() => confirmRemove(item)}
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
          visible={rejectTarget !== null}
          transparent
          animationType="fade"
          onRequestClose={() => setRejectTarget(null)}
        >
          <SafeAreaView style={styles.rejectBackdrop}>
            <KeyboardAvoidingView
              style={styles.rejectKav}
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            >
              <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.rejectScrollContent}
              >
                <View
                  accessibilityViewIsModal
                  style={[
                    styles.rejectCard,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
                  ]}
                >
                  <AppText variant="heading" weight="800" color="primary">
                    Reject {rejectTarget?.imageType === 'cover' ? 'Shop Photo' : 'Logo'}
                  </AppText>
                  <View style={styles.reasonList}>
                    {reasonChoices.map(reason => {
                      const selected = selectedReason === reason;
                      return (
                        <TouchableOpacity
                          key={reason}
                          onPress={() => setSelectedReason(reason)}
                          style={[
                            styles.reasonChip,
                            {
                              backgroundColor: selected ? '#381B15' : theme.colors.surfaceMuted,
                              borderColor: selected ? '#C9A968' : theme.colors.border
                            }
                          ]}
                        >
                          <AppText
                            variant="caption"
                            weight="600"
                            style={{ color: selected ? '#FFFFFF' : theme.colors.text }}
                          >
                            {reason}
                          </AppText>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  {selectedReason === 'Other' ? (
                    <TextInput
                      placeholder="Enter rejection reason..."
                      placeholderTextColor={theme.colors.textMuted}
                      value={customReason}
                      onChangeText={setCustomReason}
                      style={[
                        styles.reasonInput,
                        {
                          borderColor: theme.colors.border,
                          color: theme.colors.text,
                          backgroundColor: theme.colors.background
                        }
                      ]}
                    />
                  ) : null}
                  <View style={styles.actionsRow}>
                    <Button
                      label="Cancel"
                      variant="outline"
                      size="sm"
                      onPress={() => setRejectTarget(null)}
                      style={{ flex: 1 }}
                    />
                    <Button
                      label="Confirm Reject"
                      variant="danger"
                      size="sm"
                      onPress={() => {
                        if (!rejectTarget) return;
                        const finalReason =
                          selectedReason === 'Other'
                            ? customReason.trim() || 'Other policy reason'
                            : selectedReason;
                        void handleModerate(rejectTarget, 'reject', finalReason);
                      }}
                      style={{ flex: 1 }}
                    />
                  </View>
                </View>
              </ScrollView>
            </KeyboardAvoidingView>
          </SafeAreaView>
        </Modal>

        <FullscreenImageViewer
          visible={viewerImage !== null}
          uri={viewerImage?.uri ?? null}
          title={viewerImage?.title}
          onClose={() => setViewerImage(null)}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1
  },
  backBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center'
  },
  statsStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    justifyContent: 'space-between'
  },
  statCell: {
    alignItems: 'center',
    minWidth: 0,
    gap: 2
  },
  tabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 10
  },
  tabChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6
  },
  subTabChip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderBottomWidth: 2
  },
  listContent: {
    padding: 16,
    gap: 12
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 10
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8
  },
  cardHeaderLeft: {
    flex: 1,
    minWidth: 0
  },
  statusWrap: {
    flexShrink: 0
  },
  previewsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap'
  },
  previewBox: {
    alignItems: 'center',
    gap: 4
  },
  coverThumb: {
    width: 112,
    height: 63,
    borderRadius: 8,
    backgroundColor: '#381B15'
  },
  coverThumbEmpty: {
    width: 112,
    height: 63,
    borderRadius: 8,
    backgroundColor: '#381B15',
    opacity: 0.35
  },
  metaCol: {
    flex: 1,
    gap: 2
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8
  },
  rejectBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(33, 28, 24, 0.56)'
  },
  rejectKav: {
    flex: 1
  },
  rejectScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20
  },
  rejectCard: {
    borderWidth: 1,
    borderRadius: 22,
    padding: 16,
    gap: 12
  },
  reasonList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  reasonChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  reasonInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 42
  }
});
