import React, { useState } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { TrimlyLogo } from './Brand';
import { useTheme } from '@quickcut/ui';
import { useTrimlyAnimationsOptional } from './animations/AnimationProvider';

// These are campaign illustrations. They must never identify a salon, person or review.
export const photos = {
  crop: require('../../assets/editorial/crop.webp') as number,
  barber: require('../../assets/editorial/barber.webp') as number,
  facial: require('../../assets/editorial/facial.webp') as number,
  bridal: require('../../assets/editorial/bridal.webp') as number,
  stylist: require('../../assets/editorial/stylist.webp') as number,
  beard: require('../../assets/editorial/beard.webp') as number,
  spa: require('../../assets/editorial/spa.webp') as number,
  colour: require('../../assets/editorial/colour.webp') as number,
  salon: require('../../assets/editorial/salon.webp') as number,
  low: require('../../assets/editorial/low.webp') as number,
  mid: require('../../assets/editorial/mid.webp') as number,
  high: require('../../assets/editorial/high.webp') as number,
  french: require('../../assets/editorial/french.webp') as number,
  classic: require('../../assets/editorial/classic.webp') as number,
  layer: require('../../assets/editorial/layer.webp') as number,
  curly: require('../../assets/editorial/curly.webp') as number,
  braid: require('../../assets/editorial/braid.webp') as number,
  tools: require('../../assets/editorial/tools.webp') as number
} as const;
export function servicePhoto(name: string) {
  if (/beard|shav|தாடி/i.test(name)) return photos.beard;
  if (/colo[u]?r|balayage|highlights|நிறம்/i.test(name)) return photos.colour;
  if (/bridal|make[ -]?up|ஒப்பனை/i.test(name)) return photos.bridal;
  if (/facial|skin|முகம்/i.test(name)) return photos.facial;
  if (/spa|wash|ஸ்பா/i.test(name)) return photos.spa;
  if (/styl|blow.?dry|layer/i.test(name)) return photos.layer;
  if (/hair.?cut|fade|crop|முடி/i.test(name)) return photos.crop;
  return undefined;
}
export function SalonImage({
  uri,
  style,
  label
}: {
  uri?: string | null;
  style?: StyleProp<ViewStyle>;
  label: string;
}) {
  const theme = useTheme();
  const motion = useTrimlyAnimationsOptional()?.animationsActive;
  const [failed, setFailed] = useState<string>();
  const [ready, setReady] = useState<string>();
  const safe = uri && /^https?:\/\//i.test(uri) && uri !== failed ? uri : undefined;
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={[
        {
          backgroundColor: theme.colors.surfaceMuted,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden'
        },
        style
      ]}
    >
      {(!safe || ready !== safe) && (
        <TrimlyLogo size={32} accessibilityLabel="" backgroundColor="#3D2118" borderRadius={10} />
      )}
      {safe && (
        <Image
          key={safe}
          style={StyleSheet.absoluteFill}
          source={{ uri: safe, cache: 'default' }}
          resizeMethod="resize"
          resizeMode="cover"
          fadeDuration={motion ? 180 : 0}
          onLoad={() => setReady(safe)}
          onError={() => setFailed(safe)}
        />
      )}
    </View>
  );
}
