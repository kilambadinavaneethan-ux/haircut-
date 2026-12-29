import React from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useTheme } from '@quickcut/ui';
import { CustomerHomeHeader } from './CustomerHomeHeader';
import { homeSurfaces } from '../../theme/homeSurface';
type HeaderProps = Omit<React.ComponentProps<typeof CustomerHomeHeader>, 'part'>;
interface Props {
  header: HeaderProps;
  identityHeight: number;
  inset: number;
  offset: Animated.Value;
  onMeasureIdentity: (n: number) => void;
  onMeasureSearch: (n: number) => void;
  motion: boolean;
}
// A single search input stays mounted through collapse so focus and native selection survive.
export function HomeChrome({
  header,
  inset,
  identityHeight,
  offset,
  onMeasureIdentity,
  onMeasureSearch,
  motion
}: Props) {
  const { mode } = useTheme();
  const h = Math.max(identityHeight, 1);
  const translateY = offset.interpolate({
    inputRange: [0, h],
    outputRange: [0, -h],
    extrapolate: 'clamp'
  });
  const appearance = (a: number, b: number) =>
    offset.interpolate({
      inputRange: [motion ? h * 0.14 : h - 1, h],
      outputRange: [a, b],
      extrapolate: 'clamp'
    });
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.chrome, { paddingTop: inset, transform: [{ translateY }] }]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: homeSurfaces[mode].nearby[0], opacity: appearance(0, 1) }
        ]}
      />
      <Animated.View
        onLayout={e => {
          const height = Math.ceil(e.nativeEvent.layout.height);
          if (height > 0) onMeasureIdentity(height);
        }}
        style={{ opacity: appearance(1, 0) }}
      >
        <CustomerHomeHeader {...header} part="identity" />
      </Animated.View>
      <View
        onLayout={e => {
          const height = Math.ceil(e.nativeEvent.layout.height);
          if (height > 0) onMeasureSearch(height);
        }}
      >
        <CustomerHomeHeader {...header} part="search" />
      </View>
    </Animated.View>
  );
}
const styles = StyleSheet.create({
  chrome: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 2 }
});
