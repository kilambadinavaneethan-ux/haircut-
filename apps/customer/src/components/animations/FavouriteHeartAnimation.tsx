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
 * - On add: gentle press-down -> deep red fill -> spring pop -> golden expanding ring + sparkles + light haptic.
 * - On remove: gentle shrink -> outline state + soft haptic.
 * - Rapid-tap guard prevents accidental duplicate toggles within 260 ms.
 * - Does NOT replay animations on normal screen refresh.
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
  const ringScale = useRef(new Animated.Value(0.4)).current;
  const ringOpacity = useRef(new Animated.Value(0)).current;
  const [burstKey, setBurstKey] = React.useState(0);
  const lastTapRef = useRef(0);
  const prevFavRef = useRef(isFavourite);

  // Sync without replaying burst on refresh/mount
  useEffect(() => {
    prevFavRef.current = isFavourite;
  }, [isFavourite]);

  const handlePress = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 260) return; // rapid-tap protection
    lastTapRef.current = now;

    const adding = !isFavourite;

    if (animationsActive) {
      if (adding) {
        triggerTrimlyHaptic('light', hapticsEnabled);
        setBurstKey(k => k + 1);
        ringScale.setValue(0.45);
        ringOpacity.setValue(0.95);
        Animated.parallel([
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
        ]).start();
      } else {
        triggerTrimlyHaptic('soft', hapticsEnabled);
        Animated.sequence([
          Animated.timing(scale, {
            toValue: 0.82,
            duration: Math.round(ANIMATION_DURATIONS.favouriteRemoveMs * 0.45),
            useNativeDriver: true
          }),
          Animated.spring(scale, {
            toValue: 1,
            ...ANIMATION_SPRINGS.gentle
          })
        ]).start();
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
      <Animated.View style={{ transform: [{ scale }] }}>
        <Ionicons
          name={isFavourite ? 'heart' : 'heart-outline'}
          size={size}
          color={isFavourite ? ANIMATION_COLORS.heartRed : theme.colors.textSecondary}
        />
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
  }
});
