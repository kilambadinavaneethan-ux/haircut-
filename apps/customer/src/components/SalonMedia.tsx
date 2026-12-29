import React, { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { type Barber, resolveSalonMediaDisplay } from '@quickcut/shared';
import { Avatar, SalonLogo, type SalonCoverPhoto as Cover } from '@quickcut/ui';

type CoverProps = React.ComponentProps<typeof Cover>;

// Use the same approval rules as shared UI. A stylised monogram is deliberately
// distinct from real salon photography, including after a network failure.
export function SalonCoverPhoto({
  name,
  logoUrl,
  logoPath,
  logoStatus,
  coverUrl,
  coverPath,
  coverStatus,
  height = 144,
  logoSize = 48,
  showOverlappingLogo = true,
  borderRadius = 0,
  children,
  style
}: CoverProps) {
  const [failed, setFailed] = useState<string | null>(null);
  const media = resolveSalonMediaDisplay(
    {
      logo_url: logoUrl,
      logo_path: logoPath,
      logo_status: logoStatus,
      cover_photo_url: coverUrl,
      cover_photo_path: coverPath,
      cover_photo_status: coverStatus
    },
    { coverFailed: !!failed && failed === coverUrl }
  );
  const bg = ['#EDDDCF', '#E2DBEB', '#DDE8DF', '#F5DEC9'][(name?.charCodeAt(0) || 0) % 4];
  return (
    <View style={style}>
      <View style={{ height, overflow: 'hidden', borderRadius, backgroundColor: bg }}>
        {media.coverUrl ? (
          <Image
            resizeMode="cover"
            source={{ uri: media.coverUrl }}
            accessibilityLabel={name ?? undefined}
            style={StyleSheet.absoluteFill}
            onError={() => setFailed(coverUrl ?? null)}
          />
        ) : (
          <View pointerEvents="none" style={styles.art}>
            <View style={[styles.arc, { left: -100, top: -120 }]} />
            <View style={[styles.arc, { right: -100, bottom: -144 }]} />
            <View style={styles.ring}>
              <SalonLogo name={name} uri={media.logoUrl} size={Math.min(72, height * 0.46)} />
            </View>
          </View>
        )}
        {media.coverUrl ? (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.gradient]} />
        ) : null}
        {children}
      </View>
      {showOverlappingLogo && media.showOverlappingLogo ? (
        <View pointerEvents="none" style={[styles.logo, { bottom: -Math.round(0.4 * logoSize) }]}>
          <SalonLogo name={name} uri={media.logoUrl} size={logoSize} />
        </View>
      ) : null}
    </View>
  );
}

export function ProfessionalAvatar({
  stylist,
  size = 'md'
}: {
  stylist: Barber;
  size?: 'sm' | 'md' | 'lg';
}) {
  const uri = (stylist as Barber & { avatar_url?: string | null }).avatar_url;
  const [failed, setFailed] = useState<string | null>(null);
  const name = stylist.display_name || stylist.name;
  const d = size === 'sm' ? 42 : size === 'md' ? 52 : 68;
  if (!uri || uri === failed || !/^https:\/\//i.test(uri))
    return <Avatar name={name} size={size} variant="ink" />;
  return (
    <Image
      accessibilityLabel={name}
      source={{ uri }}
      onError={() => setFailed(uri)}
      style={{ width: d, height: d, borderRadius: d / 2 }}
    />
  );
}

const styles = StyleSheet.create({
  art: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  arc: {
    position: 'absolute',
    width: 244,
    height: 244,
    borderRadius: 122,
    borderColor: '#ffffff68',
    borderWidth: 24
  },
  ring: { padding: 6, backgroundColor: '#ffffffAA', borderRadius: 80 },
  logo: {
    position: 'absolute',
    left: 14,
    padding: 2,
    backgroundColor: '#FFF9F2',
    borderRadius: 68
  },
  gradient: {
    experimental_backgroundImage:
      'linear-gradient(180deg, rgba(22,12,9,0.32) 0%, rgba(22,12,9,0.02) 60%, rgba(22,12,9,0.20) 100%)'
  }
});
