import React from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import { FavouriteHeartAnimation, useTrimlyAnimationsOptional } from '../../components/animations';

interface FavouriteHeartButtonProps {
  isFavourite: boolean;
  onPress: () => void;
  size?: number;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/**
 * Drop-in upgrade for every favourite heart across Home, Discover,
 * Salon Details, Search Results, and Favourite Salons.
 */
export function FavouriteHeartButton({
  isFavourite,
  onPress,
  size = 20,
  style,
  accessibilityLabel
}: FavouriteHeartButtonProps) {
  const anim = useTrimlyAnimationsOptional();

  return (
    <FavouriteHeartAnimation
      isFavourite={isFavourite}
      onPress={onPress}
      size={size}
      style={[{ width: 48, height: 48, borderRadius: 24 }, style]}
      accessibilityLabel={accessibilityLabel}
      animationsActive={anim?.animationsActive ?? true}
      sparklesActive={anim?.sparklesActive ?? true}
      hapticsEnabled={anim?.preferences.hapticsEnabled ?? true}
    />
  );
}
