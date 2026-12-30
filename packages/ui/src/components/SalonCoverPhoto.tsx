import React, { useEffect, useState } from 'react';
import { Image, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import {
  resolveSalonMediaDisplay,
  SALON_LOGO_COLORS,
  type SalonImageStatus
} from '@quickcut/shared';
import { SalonLogo } from './SalonLogo';

export interface SalonCoverPhotoProps {
  name?: string | null;
  logoUrl?: string | null;
  logoPath?: string | null;
  logoStatus?: SalonImageStatus | string | null;
  coverUrl?: string | null;
  coverPath?: string | null;
  coverStatus?: SalonImageStatus | string | null;
  height?: number;
  logoSize?: number;
  showOverlappingLogo?: boolean;
  /** Optional subtle dark bottom scrim for readability */
  showBottomScrim?: boolean;
  /** Border radius applied to the top corners (or all corners if roundedAll) */
  borderRadius?: number;
  roundedAll?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

/**
 * Reusable Trimmly salon cover photo & logo media header.
 * Strictly enforces the 4 fallback cases:
 *  - both: cover photo + optional overlapping circular logo (bottom-left)
 *  - logo_only: dark brown background + centered logo (never duplicated)
 *  - cover_only: cover photo + optional overlapping initials badge
 *  - none: dark brown background + centered gold initials
 */
export function SalonCoverPhoto({
  name,
  logoUrl,
  logoPath,
  logoStatus,
  coverUrl,
  coverPath,
  coverStatus,
  height = 128,
  logoSize = 48,
  showOverlappingLogo = true,
  showBottomScrim = true,
  borderRadius = 0,
  roundedAll = false,
  style,
  children
}: SalonCoverPhotoProps) {
  const [coverFailed, setCoverFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setCoverFailed(false);
  }, [coverUrl]);

  useEffect(() => {
    setLogoFailed(false);
  }, [logoUrl]);

  const media = resolveSalonMediaDisplay(
    {
      logo_url: logoUrl,
      logo_path: logoPath,
      logo_status: logoStatus,
      cover_photo_url: coverUrl,
      cover_photo_path: coverPath,
      cover_photo_status: coverStatus
    },
    { logoFailed, coverFailed }
  );

  const radiusStyle: ViewStyle = roundedAll
    ? { borderRadius }
    : borderRadius > 0
      ? { borderTopLeftRadius: borderRadius, borderTopRightRadius: borderRadius }
      : {};

  const overlapOffset = Math.round(logoSize * 0.42);

  return (
    <View style={[styles.outer, style]}>
      <View style={[styles.mediaBox, { height }, radiusStyle]}>
        {media.coverUrl ? (
          <Image
            source={{ uri: media.coverUrl }}
            style={styles.coverImg}
            resizeMode="cover"
            onError={() => setCoverFailed(true)}
          />
        ) : (
          <View style={styles.fallbackBg}>
            <SalonLogo
              name={name}
              uri={media.logoUrl}
              size={Math.min(68, Math.max(48, Math.round(height * 0.48)))}
            />
          </View>
        )}

        {media.coverUrl && showBottomScrim ? (
          <View pointerEvents="none" style={styles.bottomScrim} />
        ) : null}

        {children}
      </View>

      {showOverlappingLogo && media.showOverlappingLogo ? (
        <View
          pointerEvents="none"
          style={[
            styles.overlapBadge,
            {
              bottom: -overlapOffset,
              width: logoSize + 4,
              height: logoSize + 4,
              borderRadius: (logoSize + 4) / 2
            }
          ]}
        >
          <SalonLogo name={name} uri={media.logoUrl} size={logoSize} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    position: 'relative'
  },
  mediaBox: {
    width: '100%',
    backgroundColor: SALON_LOGO_COLORS.background,
    overflow: 'hidden',
    position: 'relative'
  },
  coverImg: {
    width: '100%',
    height: '100%'
  },
  fallbackBg: {
    flex: 1,
    backgroundColor: SALON_LOGO_COLORS.background,
    alignItems: 'center',
    justifyContent: 'center'
  },
  bottomScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 46,
    backgroundColor: 'rgba(28, 13, 10, 0.28)'
  },
  overlapBadge: {
    position: 'absolute',
    left: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.16,
    shadowRadius: 4,
    elevation: 3
  }
});
