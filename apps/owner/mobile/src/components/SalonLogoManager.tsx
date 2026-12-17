import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  getApprovedSalonLogoUrl,
  type SalonLogoStatus,
  translate
} from '@quickcut/shared';
import {
  AppText,
  Button,
  SalonLogo,
  showConfirmDialog,
  StatusPill,
  usePreferences,
  useTheme
} from '@quickcut/ui';
import {
  type OptimizedSalonLogoPayload,
  pickAndOptimizeSalonLogo,
  removeSalonLogo,
  uploadOptimizedSalonLogo
} from '../services/salonLogoService';

interface SalonLogoManagerProps {
  shopId?: string;
  salonName: string;
  logoUrl?: string | null;
  logoPath?: string | null;
  pendingLogoPath?: string | null;
  logoStatus?: SalonLogoStatus | string | null;
  rejectionReason?: string | null;
  draftLogo?: OptimizedSalonLogoPayload | null;
  onDraftLogoChange?: (logo: OptimizedSalonLogoPayload | null) => void;
  onLogoUpdated?: () => void;
}

export function SalonLogoManager({
  shopId,
  salonName,
  logoUrl,
  logoPath,
  pendingLogoPath,
  logoStatus = 'none',
  rejectionReason,
  draftLogo = null,
  onDraftLogoChange,
  onLogoUpdated
}: SalonLogoManagerProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const lang = display.language;

  const [sheetVisible, setSheetVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const activeApprovedUri = getApprovedSalonLogoUrl({
    logo_url: logoUrl,
    logo_path: logoPath,
    logo_status: logoStatus
  });
  const previewUri = draftLogo?.uri || activeApprovedUri;
  const hasAnyLogo = Boolean(previewUri || pendingLogoPath || logoPath);

  const statusTone =
    logoStatus === 'approved'
      ? 'success'
      : logoStatus === 'pending'
        ? 'warning'
        : logoStatus === 'rejected'
          ? 'danger'
          : 'neutral';

  const statusLabel =
    logoStatus === 'approved'
      ? translate('salon_logo.status_approved', lang)
      : logoStatus === 'pending'
        ? translate('salon_logo.status_pending', lang)
        : logoStatus === 'rejected'
          ? translate('salon_logo.status_rejected', lang)
          : translate('salon_logo.status_none', lang);

  const handleSelectSource = async (source: 'camera' | 'gallery') => {
    setSheetVisible(false);
    setNotice(null);
    setBusy(true);
    try {
      const picked = await pickAndOptimizeSalonLogo(source, setProgressText);
      if (picked.status === 'cancelled') {
        setProgressText(null);
        return;
      }
      if (picked.status === 'permission_denied') {
        setProgressText(null);
        setNotice({
          kind: 'error',
          text:
            picked.permission === 'camera'
              ? 'Camera permission is required to capture a salon logo.'
              : 'Gallery permission is required to choose a salon logo.'
        });
        return;
      }

      if (shopId) {
        await uploadOptimizedSalonLogo(shopId, picked.logo, setProgressText);
        setNotice({ kind: 'success', text: translate('salon_logo.submitted', lang) });
        onLogoUpdated?.();
      } else {
        onDraftLogoChange?.(picked.logo);
        setNotice({
          kind: 'success',
          text: `Logo optimized (${(picked.logo.sizeBytes / 1024).toFixed(1)} KB). It will be submitted when you register the salon.`
        });
      }
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to upload salon logo.'
      });
    } finally {
      setBusy(false);
      setProgressText(null);
    }
  };

  const handleRemoveLogo = () => {
    setSheetVisible(false);
    showConfirmDialog({
      title: 'Remove salon logo?',
      message: 'Your salon will display its Trimly initials until a new logo is approved.',
      confirmLabel: 'Remove',
      cancelLabel: 'Cancel',
      destructive: true,
      onConfirm: async () => {
        if (!shopId) {
          onDraftLogoChange?.(null);
          setNotice(null);
          return;
        }
        setBusy(true);
        setNotice(null);
        try {
          await removeSalonLogo(shopId);
          setNotice({ kind: 'success', text: 'Salon logo removed.' });
          onLogoUpdated?.();
        } catch (err) {
          setNotice({
            kind: 'error',
            text: err instanceof Error ? err.message : 'Unable to remove salon logo.'
          });
        } finally {
          setBusy(false);
        }
      }
    });
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border
        }
      ]}
    >
      <View style={styles.topRow}>
        <TouchableOpacity
          onPress={() => setSheetVisible(true)}
          disabled={busy}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Manage salon logo"
          style={styles.logoTouchWrap}
        >
          <SalonLogo name={salonName} uri={previewUri} size={72} />
          <View style={styles.cameraBadge}>
            <Ionicons name="camera-outline" size={14} color="#381B15" />
          </View>
        </TouchableOpacity>

        <View style={styles.metaCol}>
          <View style={styles.titleRow}>
            <AppText variant="subheading" weight="800" color="primary">
              {translate('salon_logo.title', lang)}
            </AppText>
            <StatusPill label={statusLabel} tone={statusTone} />
          </View>
          <AppText variant="caption" color="secondary">
            {translate('salon_logo.helper', lang)}
          </AppText>
          {busy && progressText ? (
            <View style={styles.progressRow}>
              <ActivityIndicator size="small" color={theme.colors.ink} />
              <AppText variant="caption" weight="700" color="primary">
                {progressText}
              </AppText>
            </View>
          ) : null}
        </View>
      </View>

      {logoStatus === 'rejected' && rejectionReason ? (
        <View
          style={[
            styles.banner,
            {
              backgroundColor: theme.colors.status.danger.bg,
              borderColor: theme.colors.status.danger.border
            }
          ]}
        >
          <Ionicons name="alert-circle-outline" size={16} color={theme.colors.status.danger.text} />
          <AppText variant="caption" color="danger" style={{ flex: 1 }}>
            Rejected: {rejectionReason}
          </AppText>
        </View>
      ) : null}

      {notice ? (
        <View
          style={[
            styles.banner,
            {
              backgroundColor:
                notice.kind === 'error'
                  ? theme.colors.status.danger.bg
                  : theme.colors.status.success.bg,
              borderColor:
                notice.kind === 'error'
                  ? theme.colors.status.danger.border
                  : theme.colors.status.success.border
            }
          ]}
        >
          <AppText
            variant="caption"
            weight="600"
            color={notice.kind === 'error' ? 'danger' : 'success'}
            style={{ flex: 1 }}
          >
            {notice.text}
          </AppText>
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
          onPress={() => setSheetVisible(true)}
          style={{ flex: 1 }}
        />
        {hasAnyLogo ? (
          <Button
            label={translate('salon_logo.remove', lang)}
            variant="ghost"
            size="sm"
            disabled={busy}
            onPress={handleRemoveLogo}
          />
        ) : null}
      </View>

      <Modal
        visible={sheetVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setSheetVisible(false)}
      >
        <View style={styles.backdrop}>
          <TouchableOpacity
            style={{ flex: 1 }}
            activeOpacity={1}
            onPress={() => setSheetVisible(false)}
          />
          <View
            style={[
              styles.sheet,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
            ]}
          >
            <View style={[styles.handle, { backgroundColor: theme.colors.borderStrong }]} />
            <AppText variant="heading" weight="800" color="primary" style={{ marginBottom: 8 }}>
              {translate('salon_logo.title', lang)}
            </AppText>

            <TouchableOpacity
              onPress={() => void handleSelectSource('camera')}
              style={[styles.optionRow, { borderBottomColor: theme.colors.borderSubtle }]}
            >
              <Ionicons name="camera-outline" size={22} color={theme.colors.text} />
              <AppText variant="body" weight="600" color="primary">
                Take Photo
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => void handleSelectSource('gallery')}
              style={[
                styles.optionRow,
                { borderBottomColor: hasAnyLogo ? theme.colors.borderSubtle : 'transparent' }
              ]}
            >
              <Ionicons name="images-outline" size={22} color={theme.colors.text} />
              <AppText variant="body" weight="600" color="primary">
                Choose from Gallery
              </AppText>
            </TouchableOpacity>

            {hasAnyLogo ? (
              <TouchableOpacity
                onPress={handleRemoveLogo}
                style={[styles.optionRow, { borderBottomColor: 'transparent' }]}
              >
                <Ionicons name="trash-outline" size={22} color={theme.colors.status.danger.text} />
                <AppText variant="body" weight="600" color="danger">
                  {translate('salon_logo.remove', lang)}
                </AppText>
              </TouchableOpacity>
            ) : null}

            <Button
              label="Cancel"
              variant="outline"
              onPress={() => setSheetVisible(false)}
              style={{ marginTop: 10 }}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 12
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14
  },
  logoTouchWrap: {
    position: 'relative'
  },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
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
    gap: 6,
    marginTop: 2
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
    backgroundColor: 'rgba(20, 12, 8, 0.5)',
    justifyContent: 'flex-end'
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 24
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth
  }
});
