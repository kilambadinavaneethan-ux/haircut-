import React, { useState } from 'react';
import { Image, Modal, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type ProfilePhotoSourceType, translate } from '@quickcut/shared';
import { AppText, showConfirmDialog, usePreferences, useTheme } from '@quickcut/ui';
import { TrimlyButtonLoader } from '../../components/loading';

interface ProfilePhotoActionSheetProps {
  visible: boolean;
  photoUri: string | null;
  photoSource?: ProfilePhotoSourceType;
  hasCustomPhoto?: boolean;
  hasGooglePhoto?: boolean;
  busy?: boolean;
  onClose: () => void;
  onTakePhoto: () => void;
  onChooseGallery: () => void;
  onUseGooglePhoto?: () => void;
  onRemovePhoto: () => void;
}

export function ProfilePhotoActionSheet({
  visible,
  photoUri,
  photoSource = 'initials',
  hasCustomPhoto = false,
  hasGooglePhoto = false,
  busy = false,
  onClose,
  onTakePhoto,
  onChooseGallery,
  onUseGooglePhoto,
  onRemovePhoto
}: ProfilePhotoActionSheetProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const lang = display.language;
  const [viewerVisible, setViewerVisible] = useState(false);

  const handleRemovePress = () => {
    onClose();
    showConfirmDialog({
      title: translate('profile_photo.remove_title', lang),
      message: translate('profile_photo.remove_desc', lang),
      confirmLabel: lang === 'ta' ? 'அகற்று' : 'Remove',
      cancelLabel: lang === 'ta' ? 'ரத்து' : 'Cancel',
      destructive: true,
      onConfirm: onRemovePhoto
    });
  };

  return (
    <>
      <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
        <View style={styles.backdrop}>
          <TouchableOpacity style={styles.dismissArea} activeOpacity={1} onPress={onClose} />
          <View
            accessibilityViewIsModal
            style={[
              styles.sheet,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
            ]}
          >
            <View style={[styles.handle, { backgroundColor: theme.colors.borderStrong }]} />

            <View style={styles.headerRow}>
              <AppText variant="heading" weight="800" color="primary">
                {lang === 'ta' ? 'சுயவிவரப் புகைப்படம்' : 'Profile Photo'}
              </AppText>
              {busy ? <TrimlyButtonLoader size={18} color={theme.colors.ink} /> : null}
            </View>

            {photoUri ? (
              <TouchableOpacity
                onPress={() => {
                  onClose();
                  setViewerVisible(true);
                }}
                activeOpacity={0.75}
                style={[styles.optionRow, { borderBottomColor: theme.colors.borderSubtle }]}
              >
                <Ionicons name="eye-outline" size={22} color={theme.colors.text} />
                <AppText variant="body" weight="600" color="primary" style={styles.optionLabel}>
                  {translate('profile_photo.view', lang)}
                </AppText>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              onPress={() => {
                onClose();
                onTakePhoto();
              }}
              disabled={busy}
              activeOpacity={0.75}
              style={[styles.optionRow, { borderBottomColor: theme.colors.borderSubtle }]}
            >
              <Ionicons name="camera-outline" size={22} color={theme.colors.text} />
              <AppText variant="body" weight="600" color="primary" style={styles.optionLabel}>
                {translate('profile_photo.take', lang)}
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                onClose();
                onChooseGallery();
              }}
              disabled={busy}
              activeOpacity={0.75}
              style={[
                styles.optionRow,
                {
                  borderBottomColor:
                    hasCustomPhoto || (hasGooglePhoto && photoSource !== 'google')
                      ? theme.colors.borderSubtle
                      : 'transparent'
                }
              ]}
            >
              <Ionicons name="images-outline" size={22} color={theme.colors.text} />
              <AppText variant="body" weight="600" color="primary" style={styles.optionLabel}>
                {translate('profile_photo.choose_gallery', lang)}
              </AppText>
            </TouchableOpacity>

            {hasGooglePhoto && photoSource !== 'google' && onUseGooglePhoto ? (
              <TouchableOpacity
                onPress={() => {
                  onClose();
                  onUseGooglePhoto();
                }}
                disabled={busy}
                activeOpacity={0.75}
                style={[
                  styles.optionRow,
                  {
                    borderBottomColor: hasCustomPhoto ? theme.colors.borderSubtle : 'transparent'
                  }
                ]}
              >
                <Ionicons name="logo-google" size={20} color={theme.colors.text} />
                <AppText variant="body" weight="600" color="primary" style={styles.optionLabel}>
                  {translate('profile_photo.use_google', lang)}
                </AppText>
              </TouchableOpacity>
            ) : null}

            {hasCustomPhoto ? (
              <TouchableOpacity
                onPress={handleRemovePress}
                disabled={busy}
                activeOpacity={0.75}
                style={[styles.optionRow, { borderBottomColor: 'transparent' }]}
              >
                <Ionicons name="trash-outline" size={22} color={theme.colors.status.danger.text} />
                <AppText variant="body" weight="600" color="danger" style={styles.optionLabel}>
                  {translate('profile_photo.remove', lang)}
                </AppText>
              </TouchableOpacity>
            ) : null}

            <AppText variant="micro" color="muted" align="center" style={styles.deviceNote}>
              {translate('profile_photo.device_only_note', lang)}
            </AppText>

            <TouchableOpacity
              onPress={onClose}
              activeOpacity={0.8}
              style={[
                styles.cancelBtn,
                {
                  backgroundColor: theme.colors.background,
                  borderColor: theme.colors.border
                }
              ]}
            >
              <AppText variant="body" weight="700" color="primary">
                {lang === 'ta' ? 'ரத்து' : 'Cancel'}
              </AppText>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal
        visible={viewerVisible && Boolean(photoUri)}
        transparent
        animationType="fade"
        onRequestClose={() => setViewerVisible(false)}
      >
        <View style={styles.viewerBackdrop}>
          <TouchableOpacity
            onPress={() => setViewerVisible(false)}
            style={styles.viewerCloseBtn}
            accessibilityRole="button"
            accessibilityLabel="Close photo preview"
          >
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </TouchableOpacity>
          {photoUri ? (
            <Image source={{ uri: photoUri }} style={styles.viewerImage} resizeMode="contain" />
          ) : null}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(33, 28, 24, 0.56)',
    justifyContent: 'flex-end'
  },
  dismissArea: { flex: 1 },
  sheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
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
    marginBottom: 14
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 54,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  optionLabel: {
    flex: 1
  },
  deviceNote: {
    marginTop: 6
  },
  cancelBtn: {
    marginTop: 12,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  viewerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24
  },
  viewerCloseBtn: {
    position: 'absolute',
    top: 48,
    right: 20,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2
  },
  viewerImage: {
    width: '100%',
    height: '75%',
    borderRadius: 16
  }
});
