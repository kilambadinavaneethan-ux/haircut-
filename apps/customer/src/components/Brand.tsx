import React from 'react';
import { Image, View } from 'react-native';
import type { TrimlyLogoProps } from '@quickcut/ui';
const symbol = require('../../assets/branding/trimly-logo-transparent.png');
const icon = require('../../assets/trimly-logo.png');
const mono = require('../../assets/trimly-notification-icon.png');
export function TrimlyLogo({
  size = 48,
  variant = 'transparent',
  opacity = variant === 'watermark' ? 0.14 : 1,
  backgroundColor,
  borderRadius = variant === 'appIcon' ? size * 0.23 : 0,
  accessibilityLabel = 'Trimmly',
  style,
  imageStyle,
  tintColor
}: TrimlyLogoProps) {
  return (
    <View
      style={[
        { width: size, height: size, backgroundColor, borderRadius, opacity, overflow: 'hidden' },
        style
      ]}
    >
      <Image
        source={variant === 'appIcon' ? icon : variant === 'monochrome' ? mono : symbol}
        fadeDuration={0}
        resizeMode="contain"
        accessible={variant !== 'watermark' && !!accessibilityLabel}
        accessibilityLabel={accessibilityLabel}
        style={[{ width: '100%', height: '100%', tintColor }, imageStyle]}
      />
    </View>
  );
}
export function Wordmark({ width = 164, light = true }: { width?: number; light?: boolean }) {
  return (
    <Image
      source={
        light
          ? require('../../assets/branding/wordmark.png')
          : require('../../assets/branding/wordmark-light.png')
      }
      style={{ width, maxWidth: '100%', aspectRatio: 1006 / 320 }}
      fadeDuration={0}
      resizeMode="contain"
      accessibilityLabel="Trimmly"
    />
  );
}
