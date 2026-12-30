import React from 'react';
import {
  Image,
  type ImageSourcePropType,
  type ImageStyle,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle
} from 'react-native';

const TRIMLY_TRANSPARENT_LOGO: ImageSourcePropType = require('../assets/trimly-logo-transparent.png');
const TRIMLY_APP_ICON: ImageSourcePropType = require('../assets/trimly-icon.png');
const TRIMLY_MONOCHROME_LOGO: ImageSourcePropType = require('../assets/trimly-notification-icon.png');

export const TRIMLY_BRAND_BG = '#381B15';

export type TrimlyLogoVariant = 'transparent' | 'appIcon' | 'watermark' | 'monochrome';

export interface TrimlyLogoProps {
  /** Square display size in dp. Defaults to 48. */
  size?: number;
  /** Which official Trimmly logo asset variant to display. */
  variant?: TrimlyLogoVariant;
  /** Optional container background color (e.g. '#381B15' behind the transparent logo). */
  backgroundColor?: string;
  /** Optional opacity override (defaults to 0.14 for watermark, 1 for others). */
  opacity?: number;
  /** Optional border radius when backgroundColor is provided or variant is 'appIcon'. */
  borderRadius?: number;
  /** Accessibility label for screen readers. Defaults to 'Trimmly'. */
  accessibilityLabel?: string;
  /** Optional tint color (useful for the monochrome silhouette variant). */
  tintColor?: string;
  /** Optional container style. */
  style?: StyleProp<ViewStyle>;
  /** Optional image style. */
  imageStyle?: StyleProp<ImageStyle>;
}

/**
 * Reusable official Trimmly brand logo component backed by the centralized
 * master assets synced into packages/ui/src/assets via `npm run brand:generate`.
 *
 * Variants:
 * - transparent: Golden T-scissors on transparent background (use on dark brown surfaces).
 * - appIcon:     Golden T-scissors on solid #381B15 dark brown background (for light surfaces / cards).
 * - watermark:   Subtle low-opacity transparent golden T-scissors for cards like Trimmly Wallet.
 * - monochrome:  White silhouette on transparent background (notifications / monochrome contexts).
 */
export function TrimlyLogo({
  size = 48,
  variant = 'transparent',
  backgroundColor,
  opacity,
  borderRadius,
  accessibilityLabel = 'Trimmly',
  tintColor,
  style,
  imageStyle
}: TrimlyLogoProps) {
  const source: ImageSourcePropType =
    variant === 'appIcon'
      ? TRIMLY_APP_ICON
      : variant === 'monochrome'
        ? TRIMLY_MONOCHROME_LOGO
        : TRIMLY_TRANSPARENT_LOGO;

  const resolvedOpacity = opacity ?? (variant === 'watermark' ? 0.14 : 1);
  const resolvedRadius =
    borderRadius ?? (variant === 'appIcon' ? Math.round(size * 0.22) : undefined);

  const img = (
    <Image
      source={source}
      style={[
        {
          width: size,
          height: size,
          opacity: resolvedOpacity,
          borderRadius: backgroundColor ? undefined : resolvedRadius,
          tintColor
        },
        imageStyle
      ]}
      resizeMode="contain"
      accessibilityRole={variant === 'watermark' ? undefined : 'image'}
      accessibilityLabel={variant === 'watermark' ? undefined : accessibilityLabel}
      accessible={variant !== 'watermark'}
    />
  );

  if (!backgroundColor) {
    if (style) {
      return (
        <View
          pointerEvents={variant === 'watermark' ? 'none' : undefined}
          style={[styles.wrap, style]}
        >
          {img}
        </View>
      );
    }
    return img;
  }

  return (
    <View
      pointerEvents={variant === 'watermark' ? 'none' : undefined}
      style={[
        styles.wrap,
        {
          width: size,
          height: size,
          backgroundColor,
          borderRadius: resolvedRadius ?? 0,
          overflow: 'hidden'
        },
        style
      ]}
    >
      <Image
        source={source}
        style={[
          {
            width: Math.round(size * 0.78),
            height: Math.round(size * 0.78),
            opacity: resolvedOpacity,
            tintColor
          },
          imageStyle
        ]}
        resizeMode="contain"
        accessibilityRole={variant === 'watermark' ? undefined : 'image'}
        accessibilityLabel={variant === 'watermark' ? undefined : accessibilityLabel}
        accessible={variant !== 'watermark'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center'
  }
});
