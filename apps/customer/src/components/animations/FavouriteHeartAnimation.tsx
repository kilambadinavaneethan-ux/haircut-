import React, { useEffect, useRef } from 'react';
import { Animated, StyleProp, StyleSheet, TouchableOpacity, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@quickcut/ui';
import {
  ANIMATION_COLORS,
  ANIMATION_DURATIONS,
  ANIMATION_SPRINGS,
  triggerTrimlyHaptic
} from './animationConfig';
import { GoldenParticles } from './GoldenParticles';

export interface FavouriteHeartAnimationProps {
  isFavourite: boolean;
  onPress: () => void;
  size?: number;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  animationsActive?: boolean;
  sparklesActive?: boolean;
  hapticsEnabled?: boolean;
}

/**
 * Upgraded favourite heart button (300–500 ms):
 * - Smooth crossfade deep red fill transition (#C62828) on add.
 * - Golden expanding ring + sparkles + light haptic when enabled.
 * - Soft shrink on remove.
 * - Rapid-tap guard prevents duplicate toggles within 260 ms.
 * - Stops animations cleanly on unmount.
 */
export function FavouriteHeartAnimation({
  isFavourite,
  onPress,
  size = 20,
  style,
  accessibilityLabel,
  animationsActive = true,
  sparklesActive = true,
  hapticsEnabled = true
}: FavouriteHeartAnimationProps) {
  const theme = useTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const fillOpacity = useRef(new Animated.Value(isFavourite ? 1 : 0)).current;
  const ringScale = useRef(new Animated.Value(0.4)).current;
  const ringOpacity = useRef(new Animated.Value(0)).current;
  const [burstKey, setBurstKey] = React.useState(0);
  const lastTapRef = useRef(0);
  const activeAnimRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    const anim = Animated.timing(fillOpacity, {
      toValue: isFavourite ? 1 : 0,
      duration: animationsActive ? 180 : 0,
      useNativeDriver: true
    });
    anim.start();
    return () => {
      anim.stop();
    };
  }, [animationsActive, fillOpacity, isFavourite]);

  useEffect(() => {
    return () => {
      activeAnimRef.current?.stop();
    };
  }, []);

  const handlePress = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 260) return; // rapid-tap protection
    lastTapRef.current = now;

    const adding = !isFavourite;

    if (animationsActive) {
      activeAnimRef.current?.stop();
      if (adding) {
        triggerTrimlyHaptic('light', hapticsEnabled);
        setBurstKey(k => k + 1);
        ringScale.setValue(0.45);
        ringOpacity.setValue(0.95);
        const anim = Animated.parallel([
          Animated.sequence([
            Animated.timing(scale, {
              toValue: 0.78,
              duration: 90,
              useNativeDriver: true
            }),
            Animated.spring(scale, {
              toValue: 1.24,
              ...ANIMATION_SPRINGS.pop
            }),
            Animated.spring(scale, {
              toValue: 1,
              ...ANIMATION_SPRINGS.gentle
            })
          ]),
          Animated.parallel([
            Animated.timing(ringScale, {
              toValue: 1.85,
              duration: ANIMATION_DURATIONS.favouriteAddMs,
              useNativeDriver: true
            }),
            Animated.timing(ringOpacity, {
              toValue: 0,
              duration: ANIMATION_DURATIONS.favouriteAddMs,
              useNativeDriver: true
            })
          ])
        ]);
        activeAnimRef.current = anim;
        anim.start();
      } else {
        triggerTrimlyHaptic('soft', hapticsEnabled);
        const anim = Animated.sequence([
          Animated.timing(scale, {
            toValue: 0.82,
            duration: Math.round(ANIMATION_DURATIONS.favouriteRemoveMs * 0.45),
            useNativeDriver: true
          }),
          Animated.spring(scale, {
            toValue: 1,
            ...ANIMATION_SPRINGS.gentle
          })
        ]);
        activeAnimRef.current = anim;
        anim.start();
      }
    } else if (hapticsEnabled) {
      triggerTrimlyHaptic(adding ? 'light' : 'soft', true);
    }

    onPress();
  };

  return (
    <TouchableOpacity
      onPress={handlePress}
      activeOpacity={0.82}
      accessibilityRole="button"
      accessibilityLabel={
        accessibilityLabel ?? (isFavourite ? 'Remove from favourites' : 'Save to favourites')
      }
      accessibilityState={{ selected: isFavourite }}
      hitSlop={8}
      style={[
        styles.button,
        {
          backgroundColor: theme.colors.surface,
          borderColor: isFavourite ? ANIMATION_COLORS.gold : theme.colors.borderSubtle
        },
        style
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.ring,
          {
            borderColor: ANIMATION_COLORS.gold,
            opacity: ringOpacity,
            transform: [{ scale: ringScale }]
          }
        ]}
      />
      {burstKey > 0 && sparklesActive ? (
        <GoldenParticles key={burstKey} active count={6} spread={26} duration={390} />
      ) : null}
      <Animated.View style={[styles.iconBox, { transform: [{ scale }] }]}>
        <Ionicons name="heart-outline" size={size} color={theme.colors.textSecondary} />
        <Animated.View style={[styles.fillOverlay, { opacity: fillOpacity }]}>
          <Ionicons name="heart" size={size} color={ANIMATION_COLORS.heartRed} />
        </Animated.View>
      </Animated.View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible'
  },
  ring: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.5
  },
  iconBox: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  fillOverlay: {
    position: 'absolute'
  }
});
