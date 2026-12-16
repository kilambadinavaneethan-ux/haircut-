import React, { useRef } from 'react';
import { Animated, StyleProp, StyleSheet, TouchableOpacity, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@quickcut/ui';

interface FavouriteHeartButtonProps {
  isFavourite: boolean;
  onPress: () => void;
  size?: number;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function FavouriteHeartButton({
  isFavourite,
  onPress,
  size = 20,
  style,
  accessibilityLabel
}: FavouriteHeartButtonProps) {
  const theme = useTheme();
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const handlePress = () => {
    Animated.sequence([
      Animated.timing(scaleAnim, {
        toValue: 1.24,
        duration: 95,
        useNativeDriver: true
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 5,
        useNativeDriver: true
      })
    ]).start();
    onPress();
  };

  return (
    <TouchableOpacity
      onPress={handlePress}
      activeOpacity={0.8}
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
          borderColor: isFavourite ? theme.colors.status.danger.border : theme.colors.borderSubtle
        },
        style
      ]}
    >
      <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
        <Ionicons
          name={isFavourite ? 'heart' : 'heart-outline'}
          size={size}
          color={isFavourite ? theme.colors.status.danger.solid : theme.colors.textSecondary}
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
    justifyContent: 'center'
  }
});
