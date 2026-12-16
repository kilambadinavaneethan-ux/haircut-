import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { extractTrimlyInitials } from '@quickcut/shared';
import { AppText } from '@quickcut/ui';

type AvatarSizeKey = 'sm' | 'md' | 'lg' | 'xl';

const SIZE_MAP: Record<AvatarSizeKey, { box: number; fontSize: number; badge: number }> = {
  sm: { box: 36, fontSize: 13, badge: 16 },
  md: { box: 44, fontSize: 15, badge: 18 },
  lg: { box: 62, fontSize: 20, badge: 24 },
  xl: { box: 84, fontSize: 28, badge: 28 }
};

interface CustomerAvatarProps {
  name?: string | null;
  photoUri?: string | null;
  size?: AvatarSizeKey;
  showCameraBadge?: boolean;
  onImageError?: () => void;
}

export function CustomerAvatar({
  name,
  photoUri,
  size = 'md',
  showCameraBadge = false,
  onImageError
}: CustomerAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const dims = SIZE_MAP[size];
  const initials = extractTrimlyInitials(name);

  useEffect(() => {
    setImgFailed(false);
  }, [photoUri]);

  const showPhoto = Boolean(photoUri) && !imgFailed;

  return (
    <View style={[styles.wrap, { width: dims.box, height: dims.box }]}>
      <View
        style={[
          styles.circle,
          {
            width: dims.box,
            height: dims.box,
            borderRadius: dims.box / 2
          }
        ]}
      >
        {showPhoto ? (
          <Image
            source={{ uri: photoUri! }}
            style={{
              width: dims.box - 3,
              height: dims.box - 3,
              borderRadius: (dims.box - 3) / 2
            }}
            resizeMode="cover"
            onError={() => {
              setImgFailed(true);
              onImageError?.();
            }}
          />
        ) : (
          <AppText
            variant="body"
            weight="800"
            style={{
              color: '#C9A968',
              fontSize: dims.fontSize,
              letterSpacing: 0.5
            }}
          >
            {initials}
          </AppText>
        )}
      </View>

      {showCameraBadge ? (
        <View
          style={[
            styles.cameraBadge,
            {
              width: dims.badge,
              height: dims.badge,
              borderRadius: dims.badge / 2
            }
          ]}
        >
          <Ionicons name="camera-outline" size={Math.round(dims.badge * 0.55)} color="#3B2115" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center'
  },
  circle: {
    backgroundColor: '#3B2115',
    borderWidth: 1.5,
    borderColor: '#C9A968',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden'
  },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    backgroundColor: '#C9A968',
    borderWidth: 2,
    borderColor: '#FAF8F3',
    alignItems: 'center',
    justifyContent: 'center'
  }
});
