import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { extractSalonInitials, SALON_LOGO_COLORS } from '@quickcut/shared';
import { AppText } from './AppText';

export interface SalonLogoProps {
  name?: string | null;
  uri?: string | null;
  size?: number;
}

export function SalonLogo({ name, uri, size = 48 }: SalonLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [uri]);

  const showImage = Boolean(uri) && !imgFailed;
  const initials = extractSalonInitials(name);
  const fontSize = Math.max(11, Math.round(size * 0.36));

  return (
    <View
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2
        }
      ]}
    >
      {showImage ? (
        <Image
          source={{ uri: uri! }}
          style={{
            width: size - 3,
            height: size - 3,
            borderRadius: (size - 3) / 2
          }}
          resizeMode="cover"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <AppText
          variant="caption"
          weight="800"
          style={{
            color: SALON_LOGO_COLORS.gold,
            fontSize,
            lineHeight: Math.round(fontSize * 1.25)
          }}
        >
          {initials}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    backgroundColor: SALON_LOGO_COLORS.background,
    borderWidth: 1.5,
    borderColor: SALON_LOGO_COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden'
  }
});
