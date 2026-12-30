import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatImageBytes,
  getApprovedSalonCoverUrl,
  getApprovedSalonLogoUrl,
  type SalonImageStatus,
  type SalonImageType,
  SalonImageServiceError,
  translate
} from '@quickcut/shared';
import {
  AppText,
  Button,
  FullscreenImageViewer,
  SalonCoverPhoto,
  SalonLogo,
  showConfirmDialog,
  StatusPill,
  usePreferences,
  useTheme
} from '@quickcut/ui';
import {
  fetchOwnerImagePreviewUrl,
  type OptimizedSalonImagePayload,
  type OptimizedSalonLogoPayload,
  pickAndOptimizeSalonImage,
  removeSalonImage,
  safeDeleteTempFile,
  uploadOptimizedSalonImage
} from '../services/salonLogoService';

interface SalonLogoManagerProps {
  shopId?: string;
  salonName: string;
  logoUrl?: string | null;
  logoPath?: string | null;
  pendingLogoPath?: string | null;
  logoStatus?: SalonImageStatus | string | null;
  logoSizeBytes?: number | null;
  rejectionReason?: string | null;
  coverPhotoUrl?: string | null;
  coverPhotoPath?: string | null;
  pendingCoverPhotoPath?: string | null;
  coverPhotoStatus?: SalonImageStatus | string | null;
  coverPhotoSizeBytes?: number | null;
  coverRejectionReason?: string | null;
  draftLogo?: OptimizedSalonLogoPayload | null;
  onDraftLogoChange?: (logo: OptimizedSalonLogoPayload | null) => void;
  draftCover?: OptimizedSalonImagePayload | null;
  onDraftCoverChange?: (cover: OptimizedSalonImagePayload | null) => void;
  onLogoUpdated?: () => void;
}

function getStatusTone(status?: string | null): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status === 'approved') return 'success';
  if (status === 'pending') return 'warning';
  if (status === 'rejected') return 'danger';
  return 'neutral';
}

export function SalonLogoManager({
  shopId,
  salonName,
  logoUrl,
  logoPath,
  pendingLogoPath,
  logoStatus = 'none',
  logoSizeBytes,
  rejectionReason,
  coverPhotoUrl,
  coverPhotoPath,
  pendingCoverPhotoPath,
  coverPhotoStatus = 'none',
  coverPhotoSizeBytes,
  coverRejectionReason,
  draftLogo = null,
  onDraftLogoChange,
  draftCover = null,
  onDraftCoverChange,
  onLogoUpdated
}: SalonLogoManagerProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const lang = display.language;

  const [activeSheet, setActiveSheet] = useState<SalonImageType | null>(null);
  const [busyLogo, setBusyLogo] = useState(false);
  const [busyCover, setBusyCover] = useState(false);
  const [logoProgressText, setLogoProgressText] = useState<string | null>(null);
  const [coverProgressText, setCoverProgressText] = useState<string | null>(null);
  const [logoNotice, setLogoNotice] = useState<{
    kind: 'success' | 'error';
    text: string;
    canRetry?: boolean;
  } | null>(null);
  const [coverNotice, setCoverNotice] = useState<{
    kind: 'success' | 'error';
    text: string;
    canRetry?: boolean;
  } | null>(null);
  const [retryLogoPayload, setRetryLogoPayload] = useState<OptimizedSalonImagePayload | null>(null);
  const [retryCoverPayload, setRetryCoverPayload] = useState<OptimizedSalonImagePayload | null>(
    null
  );
  const retryLogoRef = useRef<OptimizedSalonImagePayload | null>(null);
  const retryCoverRef = useRef<OptimizedSalonImagePayload | null>(null);
  retryLogoRef.current = retryLogoPayload;
  retryCoverRef.current = retryCoverPayload;

  useEffect(() => {
    return () => {
      if (retryLogoRef.current) safeDeleteTempFile(retryLogoRef.current.uri);
      if (retryCoverRef.current) safeDeleteTempFile(retryCoverRef.current.uri);
    };
  }, []);

  // Confirm-before-upload optimized preview
  const [pendingUpload, setPendingUpload] = useState<OptimizedSalonImagePayload | null>(null);

  // Owner private signed URLs for pending images
  const [ownerPendingLogoUrl, setOwnerPendingLogoUrl] = useState<string | null>(null);
  const [ownerPendingCoverUrl, setOwnerPendingCoverUrl] = useState<string | null>(null);

  // Preview modals
  const [viewerImage, setViewerImage] = useState<{ uri: string; title: string } | null>(null);
  const [customerPreviewOpen, setCustomerPreviewOpen] = useState(false);

  const activeApprovedLogo = getApprovedSalonLogoUrl({
    logo_url: logoUrl,
    logo_path: logoPath,
    logo_status: logoStatus
  });
  const activeApprovedCover = getApprovedSalonCoverUrl({
    cover_photo_url: coverPhotoUrl,
    cover_photo_path: coverPhotoPath,
    cover_photo_status: coverPhotoStatus
  });

  useEffect(() => {
    if (!shopId) return;
    let alive = true;
    if (pendingLogoPath) {
      void fetchOwnerImagePreviewUrl(shopId, 'logo', pendingLogoPath).then(url => {
        if (alive) setOwnerPendingLogoUrl(url);
      });
    } else {
      setOwnerPendingLogoUrl(null);
    }
    if (pendingCoverPhotoPath) {
      void fetchOwnerImagePreviewUrl(shopId, 'cover', pendingCoverPhotoPath).then(url => {
        if (alive) setOwnerPendingCoverUrl(url);
      });
    } else {
      setOwnerPendingCoverUrl(null);
    }
    return () => {
      alive = false;
    };
  }, [pendingCoverPhotoPath, pendingLogoPath, shopId]);

  const previewLogoUri = draftLogo?.uri || ownerPendingLogoUrl || activeApprovedLogo;
  const previewCoverUri = draftCover?.uri || ownerPendingCoverUrl || activeApprovedCover;

  const hasAnyLogo = Boolean(previewLogoUri || pendingLogoPath || logoPath);
  const hasAnyCover = Boolean(previewCoverUri || pendingCoverPhotoPath || coverPhotoPath);

  const logoStatusLabel =
    logoStatus === 'approved'
      ? translate('salon_logo.status_approved', lang)
      : logoStatus === 'pending'
        ? translate('salon_logo.status_pending', lang)
        : logoStatus === 'rejected'
          ? translate('salon_logo.status_rejected', lang)
          : translate('salon_logo.status_none', lang);

  const coverStatusLabel =
    coverPhotoStatus === 'approved'
      ? translate('salon_cover.status_approved', lang)
      : coverPhotoStatus === 'pending'
        ? translate('salon_cover.status_pending', lang)
        : coverPhotoStatus === 'rejected'
          ? translate('salon_cover.status_rejected', lang)
          : translate('salon_cover.status_none', lang);

  const setImageNotice = (
    imageType: SalonImageType,
    next: { kind: 'success' | 'error'; text: string; canRetry?: boolean } | null
  ) => {
    if (imageType === 'logo') setLogoNotice(next);
    else setCoverNotice(next);
  };

  const setImageBusy = (imageType: SalonImageType, value: boolean) => {
    if (imageType === 'logo') setBusyLogo(value);
    else setBusyCover(value);
  };

  const setImageProgress = (imageType: SalonImageType, value: string | null) => {
    if (imageType === 'logo') setLogoProgressText(value);
    else setCoverProgressText(value);
  };

  const clearRetryPayload = (imageType: SalonImageType) => {
    if (imageType === 'logo') {
      if (retryLogoPayload) safeDeleteTempFile(retryLogoPayload.uri);
      setRetryLogoPayload(null);
    } else {
      if (retryCoverPayload) safeDeleteTempFile(retryCoverPayload.uri);
      setRetryCoverPayload(null);
    }
  };

  const handleSelectSource = async (imageType: SalonImageType, source: 'camera' | 'gallery') => {
    setActiveSheet(null);
    setImageNotice(imageType, null);
    setImageBusy(imageType, true);
    try {
      const picked = await pickAndOptimizeSalonImage(imageType, source, msg =>
        setImageProgress(imageType, msg)
      );
      if (picked.status === 'cancelled') {
        setImageProgress(imageType, null);
        return;
      }
      if (picked.status === 'permission_denied') {
        setImageProgress(imageType, null);
        setImageNotice(imageType, {
          kind: 'error',
          text:
            picked.permission === 'camera'
              ? 'Camera permission is required to capture a photo.'
              : 'Gallery permission is required to choose a photo.',
          canRetry: false
        });
        return;
      }

      if (shopId) {
        clearRetryPayload(imageType);
        setPendingUpload(picked.image);
      } else if (imageType === 'logo') {
        onDraftLogoChange?.(picked.image);
        setLogoNotice({
          kind: 'success',
          text: `Logo optimized (${formatImageBytes(picked.image.sizeBytes)}). It will be submitted after salon registration.`
        });
      } else {
        onDraftCoverChange?.(picked.image);
        setCoverNotice({
          kind: 'success',
          text: `Cover photo optimized (${formatImageBytes(picked.image.sizeBytes)}). It will be submitted after salon registration.`
        });
      }
    } catch (err) {
      setImageNotice(imageType, {
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to optimize this image.',
        canRetry: false
      });
    } finally {
      setImageBusy(imageType, false);
      setImageProgress(imageType, null);
    }
  };

  const runUpload = async (payload: OptimizedSalonImagePayload) => {
    if (!shopId) return;
    const imageType = payload.imageType;
    setImageBusy(imageType, true);
    setImageNotice(imageType, null);
    try {
      await uploadOptimizedSalonImage(shopId, payload, msg => setImageProgress(imageType, msg), {
        keepTempOnFailure: true
      });
      clearRetryPayload(imageType);
      setImageNotice(imageType, {
        kind: 'success',
        text:
          imageType === 'logo'
            ? translate('salon_logo.submitted', lang)
            : translate('salon_cover.submitted', lang)
      });
      onLogoUpdated?.();
    } catch (err) {
      const canRetry = err instanceof SalonImageServiceError ? err.canRetry : true;
      if (canRetry) {
        if (imageType === 'logo') setRetryLogoPayload(payload);
        else setRetryCoverPayload(payload);
      } else {
        safeDeleteTempFile(payload.uri);
        clearRetryPayload(imageType);
      }
      setImageNotice(imageType, {
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to upload salon image.',
        canRetry
      });
    } finally {
      setImageBusy(imageType, false);
      setImageProgress(imageType, null);
    }
  };

  const handleConfirmUpload = async () => {
    if (!shopId || !pendingUpload) return;
    const payload = pendingUpload;
    setPendingUpload(null);
    await runUpload(payload);
  };

  const handleCancelPendingUpload = () => {
    if (pendingUpload) {
      safeDeleteTempFile(pendingUpload.uri);
      setPendingUpload(null);
    }
  };

  const handleRemove = (imageType: SalonImageType) => {
    setActiveSheet(null);
    showConfirmDialog({
      title: imageType === 'logo' ? 'Remove salon logo?' : 'Remove shop cover photo?',
      message:
        imageType === 'logo'
          ? 'Your salon will display its Trimmly initials until a new logo is approved. Your cover photo will not be affected.'
          : 'Your salon card will use the Trimmly brown background until a new cover photo is approved. Your logo will not be affected.',
      confirmLabel: 'Remove',
      cancelLabel: 'Cancel',
      destructive: true,
      onConfirm: async () => {
        clearRetryPayload(imageType);
        if (!shopId) {
          if (imageType === 'logo') onDraftLogoChange?.(null);
          else onDraftCoverChange?.(null);
          setImageNotice(imageType, null);
          return;
        }
        setImageBusy(imageType, true);
        setImageNotice(imageType, null);
        try {
          await removeSalonImage(shopId, imageType);
          setImageNotice(imageType, {
            kind: 'success',
            text: imageType === 'logo' ? 'Salon logo removed.' : 'Shop cover photo removed.'
          });
          onLogoUpdated?.();
        } catch (err) {
          setImageNotice(imageType, {
            kind: 'error',
            text: err instanceof Error ? err.message : 'Unable to remove image.',
            canRetry: false
          });
        } finally {
          setImageBusy(imageType, false);
        }
      }
    });
  };

  const busy = busyLogo || busyCover;

  return (
    <View
      style={[
        styles.sectionWrap,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
      ]}
    >
      <View style={styles.sectionHeader}>
        <AppText variant="heading" weight="800" color="primary">
          {translate('salon_images.title', lang)}
        </AppText>
        <TouchableOpacity
          onPress={() => setCustomerPreviewOpen(true)}
          style={styles.previewLink}
          accessibilityRole="button"
        >
          <Ionicons name="eye-outline" size={16} color="#381B15" />
          <AppText variant="caption" weight="700" style={{ color: '#381B15' }}>
            {translate('salon_images.preview_customer', lang)}
          </AppText>
        </TouchableOpacity>
      </View>

      {/* 1. Salon Logo */}
      <View style={[styles.subCard, { borderColor: theme.colors.borderSubtle }]}>
        <View style={styles.topRow}>
          <TouchableOpacity
            onPress={() => setActiveSheet('logo')}
            disabled={busy}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Manage salon logo"
            style={styles.logoTouchWrap}
          >
            <SalonLogo name={salonName} uri={previewLogoUri} size={68} />
            <View style={styles.cameraBadge}>
              <Ionicons name="camera-outline" size={13} color="#381B15" />
            </View>
          </TouchableOpacity>

          <View style={styles.metaCol}>
            <View style={styles.titleRow}>
              <AppText variant="subheading" weight="800" color="primary">
                {translate('salon_logo.title', lang)}
              </AppText>
              <StatusPill label={logoStatusLabel} tone={getStatusTone(logoStatus)} />
            </View>
            <AppText variant="caption" color="secondary">
              Upload your business logo. We automatically resize and compress it to 10 KB or less.
            </AppText>
            {logoSizeBytes ? (
              <AppText variant="micro" weight="700" color="muted">
                Optimized size: {formatImageBytes(logoSizeBytes)} (max 10 KB)
              </AppText>
            ) : null}
            {busyLogo && logoProgressText ? (
              <View style={styles.progressRow}>
                <ActivityIndicator size="small" color={theme.colors.ink} />
                <AppText variant="caption" weight="700" color="primary">
                  {logoProgressText}
                </AppText>
              </View>
            ) : null}
          </View>
        </View>

        {logoStatus === 'rejected' && rejectionReason ? (
          <AppText variant="caption" color="danger">
            Rejected: {rejectionReason}
          </AppText>
        ) : null}

        {logoNotice ? (
          <View
            style={[
              styles.banner,
              {
                backgroundColor:
                  logoNotice.kind === 'error'
                    ? theme.colors.status.danger.bg
                    : theme.colors.status.success.bg,
                borderColor:
                  logoNotice.kind === 'error'
                    ? theme.colors.status.danger.border
                    : theme.colors.status.success.border
              }
            ]}
          >
            <AppText
              variant="caption"
              weight="600"
              color={logoNotice.kind === 'error' ? 'danger' : 'success'}
              style={{ flex: 1 }}
            >
              {logoNotice.text}
            </AppText>
            {logoNotice.kind === 'error' && logoNotice.canRetry && retryLogoPayload ? (
              <Button
                label="Retry"
                variant="outline"
                size="sm"
                disabled={busyLogo}
                onPress={() => void runUpload(retryLogoPayload)}
                style={{ marginTop: 8, alignSelf: 'flex-start' }}
              />
            ) : null}
          </View>
        ) : null}

        <View style={styles.btnRow}>
          <Button
            label={
              hasAnyLogo
                ? translate('salon_logo.replace', lang)
                : translate('salon_logo.upload', lang)
            }
            variant="outline"
            size="sm"
            icon="image-outline"
            disabled={busy}
            onPress={() => setActiveSheet('logo')}
            style={{ flex: 1 }}
          />
          {hasAnyLogo ? (
            <Button
              label={translate('salon_logo.remove', lang)}
              variant="ghost"
              size="sm"
              disabled={busy}
              onPress={() => handleRemove('logo')}
            />
          ) : null}
        </View>
      </View>

      {/* 2. Shop Cover Photo */}
      <View style={[styles.subCard, { borderColor: theme.colors.borderSubtle }]}>
        <View style={styles.titleRow}>
          <AppText variant="subheading" weight="800" color="primary">
            {translate('salon_cover.title', lang)}
          </AppText>
          <StatusPill label={coverStatusLabel} tone={getStatusTone(coverPhotoStatus)} />
        </View>

        <TouchableOpacity
          onPress={() => setActiveSheet('cover')}
          disabled={busy}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Manage shop cover photo"
          style={styles.coverPreviewTouch}
        >
          {previewCoverUri ? (
            <Image
              source={{ uri: previewCoverUri }}
              style={styles.coverPreviewImg}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.coverEmpty}>
              <Ionicons name="storefront-outline" size={28} color="#C9A968" />
              <AppText variant="caption" weight="700" style={{ color: '#FAF8F3' }}>
                16:9 Shop Cover Photo
              </AppText>
            </View>
          )}
          {pendingCoverPhotoPath || draftCover ? (
            <View style={styles.pendingPill}>
              <AppText variant="micro" weight="800" style={{ color: '#381B15' }}>
                {draftCover ? 'DRAFT' : 'PENDING APPROVAL'}
              </AppText>
            </View>
          ) : null}
        </TouchableOpacity>

        <AppText variant="caption" color="secondary">
          {translate('salon_cover.helper', lang)}
        </AppText>
        <AppText variant="micro" color="muted">
          Use a clear, well-lit entrance or interior photo. Avoid unrelated ads, promotional text,
          or customer faces without permission.
        </AppText>
        {coverPhotoSizeBytes ? (
          <AppText variant="micro" weight="700" color="muted">
            Optimized size: {formatImageBytes(coverPhotoSizeBytes)} (max 50 KB)
          </AppText>
        ) : null}
        {busyCover && coverProgressText ? (
          <View style={styles.progressRow}>
            <ActivityIndicator size="small" color={theme.colors.ink} />
            <AppText variant="caption" weight="700" color="primary">
              {coverProgressText}
            </AppText>
          </View>
        ) : null}
        {coverPhotoStatus === 'rejected' && coverRejectionReason ? (
          <AppText variant="caption" color="danger">
            Rejected: {coverRejectionReason}
          </AppText>
        ) : null}
        {coverNotice ? (
          <View
            style={[
              styles.banner,
              {
                backgroundColor:
                  coverNotice.kind === 'error'
                    ? theme.colors.status.danger.bg
                    : theme.colors.status.success.bg,
                borderColor:
                  coverNotice.kind === 'error'
                    ? theme.colors.status.danger.border
                    : theme.colors.status.success.border
              }
            ]}
          >
            <AppText
              variant="caption"
              weight="600"
              color={coverNotice.kind === 'error' ? 'danger' : 'success'}
              style={{ flex: 1 }}
            >
              {coverNotice.text}
            </AppText>
            {coverNotice.kind === 'error' && coverNotice.canRetry && retryCoverPayload ? (
              <Button
                label="Retry"
                variant="outline"
                size="sm"
                disabled={busyCover}
                onPress={() => void runUpload(retryCoverPayload)}
                style={{ marginTop: 8, alignSelf: 'flex-start' }}
              />
            ) : null}
          </View>
        ) : null}

        <View style={styles.btnRow}>
          <Button
            label={
              hasAnyCover
                ? translate('salon_cover.replace', lang)
                : translate('salon_cover.upload', lang)
            }
            variant="outline"
            size="sm"
            icon="camera-outline"
            disabled={busy}
            onPress={() => setActiveSheet('cover')}
            style={{ flex: 1 }}
          />
          {hasAnyCover ? (
            <Button
              label={translate('salon_cover.remove', lang)}
              variant="ghost"
              size="sm"
              disabled={busy}
              onPress={() => handleRemove('cover')}
            />
          ) : null}
        </View>
      </View>

      {/* Source Action Sheet */}
      <Modal
        visible={activeSheet !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setActiveSheet(null)}
      >
        <View style={styles.backdrop}>
          <TouchableOpacity
            style={{ flex: 1 }}
            activeOpacity={1}
            onPress={() => setActiveSheet(null)}
          />
          <View
            accessibilityViewIsModal
            style={[
              styles.sheet,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
            ]}
          >
            <View style={[styles.handle, { backgroundColor: theme.colors.borderStrong }]} />
            <AppText variant="heading" weight="800" color="primary" style={{ marginBottom: 8 }}>
              {activeSheet === 'cover'
                ? translate('salon_cover.title', lang)
                : translate('salon_logo.title', lang)}
            </AppText>

            <TouchableOpacity
              onPress={() => activeSheet && void handleSelectSource(activeSheet, 'camera')}
              style={[styles.optionRow, { borderBottomColor: theme.colors.borderSubtle }]}
            >
              <Ionicons name="camera-outline" size={22} color={theme.colors.text} />
              <AppText variant="body" weight="600" color="primary">
                Take Photo
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => activeSheet && void handleSelectSource(activeSheet, 'gallery')}
              style={[styles.optionRow, { borderBottomColor: theme.colors.borderSubtle }]}
            >
              <Ionicons name="images-outline" size={22} color={theme.colors.text} />
              <AppText variant="body" weight="600" color="primary">
                Choose from Gallery
              </AppText>
            </TouchableOpacity>

            {(activeSheet === 'logo' ? previewLogoUri : previewCoverUri) ? (
              <TouchableOpacity
                onPress={() => {
                  const uri = activeSheet === 'logo' ? previewLogoUri : previewCoverUri;
                  const title =
                    activeSheet === 'logo' ? `${salonName} Logo` : `${salonName} Cover Photo`;
                  setActiveSheet(null);
                  if (uri) setViewerImage({ uri, title });
                }}
                style={[styles.optionRow, { borderBottomColor: theme.colors.borderSubtle }]}
              >
                <Ionicons name="expand-outline" size={22} color={theme.colors.text} />
                <AppText variant="body" weight="600" color="primary">
                  {activeSheet === 'logo' ? 'Preview Logo' : 'Crop and Preview'}
                </AppText>
              </TouchableOpacity>
            ) : null}

            {(activeSheet === 'logo' ? hasAnyLogo : hasAnyCover) ? (
              <TouchableOpacity
                onPress={() => activeSheet && handleRemove(activeSheet)}
                style={[styles.optionRow, { borderBottomColor: 'transparent' }]}
              >
                <Ionicons name="trash-outline" size={22} color={theme.colors.status.danger.text} />
                <AppText variant="body" weight="600" color="danger">
                  {activeSheet === 'logo'
                    ? translate('salon_logo.remove', lang)
                    : translate('salon_cover.remove', lang)}
                </AppText>
              </TouchableOpacity>
            ) : null}

            <Button
              label="Cancel"
              variant="outline"
              onPress={() => setActiveSheet(null)}
              style={{ marginTop: 10 }}
            />
          </View>
        </View>
      </Modal>

      {/* Confirm Optimized Image Before Upload */}
      <Modal
        visible={pendingUpload !== null}
        transparent
        animationType="fade"
        onRequestClose={handleCancelPendingUpload}
      >
        <View style={styles.confirmBackdrop}>
          <View
            accessibilityViewIsModal
            style={[
              styles.confirmCard,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
            ]}
          >
            <AppText variant="heading" weight="800" color="primary">
              Ready to Upload
            </AppText>
            {pendingUpload?.imageType === 'logo' ? (
              <View style={{ alignItems: 'center', paddingVertical: 8 }}>
                <SalonLogo name={salonName} uri={pendingUpload.uri} size={84} />
              </View>
            ) : pendingUpload ? (
              <Image
                source={{ uri: pendingUpload.uri }}
                style={styles.confirmCoverImg}
                resizeMode="cover"
              />
            ) : null}

            {pendingUpload ? (
              <View style={[styles.statsBox, { backgroundColor: theme.colors.surfaceMuted }]}>
                {pendingUpload.originalSizeBytes ? (
                  <AppText variant="caption" color="secondary">
                    Original image: {formatImageBytes(pendingUpload.originalSizeBytes)}
                  </AppText>
                ) : null}
                <AppText variant="caption" weight="800" color="primary">
                  Optimized image: {formatImageBytes(pendingUpload.sizeBytes)} (
                  {pendingUpload.width} × {pendingUpload.height} px)
                </AppText>
                <AppText variant="micro" color="success">
                  Status: Ready to upload (
                  {pendingUpload.mimeType === 'image/webp' ? 'WebP' : 'JPEG'})
                </AppText>
              </View>
            ) : null}

            <View style={styles.btnRow}>
              <Button
                label="Cancel"
                variant="outline"
                size="sm"
                onPress={handleCancelPendingUpload}
                style={{ flex: 1 }}
              />
              <Button
                label="Submit for Approval"
                variant="primary"
                size="sm"
                onPress={() => void handleConfirmUpload()}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Customer Preview Modal */}
      <Modal
        visible={customerPreviewOpen}
        animationType="slide"
        onRequestClose={() => setCustomerPreviewOpen(false)}
      >
        <SafeAreaView style={[styles.previewModal, { backgroundColor: '#FAF8F3' }]}>
          <View style={styles.previewModalHeader}>
            <AppText variant="heading" weight="800" style={{ color: '#211C18', flex: 1 }}>
              Customer View Preview
            </AppText>
            <TouchableOpacity onPress={() => setCustomerPreviewOpen(false)}>
              <Ionicons name="close" size={24} color="#211C18" />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 18 }}>
            {pendingLogoPath || pendingCoverPhotoPath ? (
              <AppText variant="caption" weight="700" color="warning">
                Pending approval images are visible only to you in this preview.
              </AppText>
            ) : null}

            <View style={{ gap: 6 }}>
              <AppText variant="caption" weight="700" color="secondary">
                CUSTOMER HOME / NEARBY CARD
              </AppText>
              <View style={styles.mockCard}>
                <SalonCoverPhoto
                  name={salonName}
                  logoUrl={previewLogoUri}
                  logoPath={previewLogoUri ? 'preview' : null}
                  logoStatus="approved"
                  coverUrl={previewCoverUri}
                  coverPath={previewCoverUri ? 'preview' : null}
                  coverStatus="approved"
                  height={128}
                  logoSize={48}
                  borderRadius={16}
                />
                <View style={{ padding: 12, paddingTop: previewCoverUri ? 28 : 12 }}>
                  <AppText variant="subheading" weight="800" style={{ color: '#211C18' }}>
                    {salonName || 'Your Salon Name'}
                  </AppText>
                  <AppText variant="caption" color="secondary">
                    Open · 1.2 km · 10 min wait
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ gap: 6 }}>
              <AppText variant="caption" weight="700" color="secondary">
                MAP PREVIEW CARD (LOGO ONLY)
              </AppText>
              <View
                style={[
                  styles.mockCard,
                  { padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }
                ]}
              >
                <SalonLogo name={salonName} uri={previewLogoUri} size={50} />
                <View style={{ flex: 1 }}>
                  <AppText variant="subheading" weight="800" style={{ color: '#211C18' }}>
                    {salonName || 'Your Salon Name'}
                  </AppText>
                  <AppText variant="caption" color="secondary">
                    Unisex · Open · 1.2 km
                  </AppText>
                </View>
              </View>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <FullscreenImageViewer
        visible={viewerImage !== null}
        uri={viewerImage?.uri ?? null}
        title={viewerImage?.title}
        onClose={() => setViewerImage(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sectionWrap: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 12
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  previewLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#F3EBD8'
  },
  subCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 10
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  logoTouchWrap: {
    position: 'relative'
  },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#C9A968',
    borderWidth: 2,
    borderColor: '#FAF8F3',
    alignItems: 'center',
    justifyContent: 'center'
  },
  metaCol: {
    flex: 1,
    gap: 4
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap'
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  coverPreviewTouch: {
    width: '100%',
    height: 152,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#381B15',
    position: 'relative'
  },
  coverPreviewImg: {
    width: '100%',
    height: '100%'
  },
  coverEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6
  },
  pendingPill: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: '#C9A968',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3
  },
  banner: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8
  },
  btnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(33, 28, 24, 0.56)',
    justifyContent: 'flex-end'
  },
  sheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 24
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    marginBottom: 14
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  confirmBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(33, 28, 24, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20
  },
  confirmCard: {
    width: '100%',
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    gap: 12
  },
  confirmCoverImg: {
    width: '100%',
    height: 160,
    borderRadius: 12,
    backgroundColor: '#381B15'
  },
  statsBox: {
    borderRadius: 10,
    padding: 10,
    gap: 3
  },
  previewModal: {
    flex: 1
  },
  previewModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E8E0D2',
    backgroundColor: '#FFFFFF'
  },
  mockCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E8E0D2',
    overflow: 'hidden'
  }
});
