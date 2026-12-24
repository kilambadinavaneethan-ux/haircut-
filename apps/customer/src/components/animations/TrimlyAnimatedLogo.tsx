import React, { useEffect, useRef } from 'react';
import { Animated, type StyleProp, type ViewStyle } from 'react-native';
import { TrimlyLogo, type TrimlyLogoVariant } from '@quickcut/ui';
import { ANIMATION_SPRINGS } from './animationConfig';

export interface TrimlyAnimatedLogoProps {
  size?: number;
  variant?: TrimlyLogoVariant;
  animate?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/**
 * Animates the EXACT original uploaded golden T-shaped scissors logo
 * without distorting, cropping, or redrawing its silhouette.
 */
export function TrimlyAnimatedLogo({
  size = 44,
  variant = 'transparent',
  animate = true,
  style,
  accessibilityLabel = 'Trimly'
}: TrimlyAnimatedLogoProps) {
  const scale = useRef(new Animated.Value(animate ? 0.78 : 1)).current;
  const opacity = useRef(new Animated.Value(animate ? 0 : 1)).current;

  useEffect(() => {
    if (!animate) {
      scale.setValue(1);
      opacity.setValue(1);
      return;
    }
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 280,
        useNativeDriver: true
      }),
      Animated.spring(scale, {
        toValue: 1,
        ...ANIMATION_SPRINGS.gentle
      })
    ]).start();
  }, [animate, opacity, scale]);

  return (
    <Animated.View style={[style, { opacity, transform: [{ scale }] }]}>
      <TrimlyLogo
        variant={variant}
        size={size}
        accessibilityLabel={accessibilityLabel}
      />
    </Animated.View>
  );
}
