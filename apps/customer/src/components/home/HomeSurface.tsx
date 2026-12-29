import React, { forwardRef, useState, useEffect, useImperativeHandle, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import type { PromoBannerAction } from '../../constants/homeRedesign';
import { homeGradient } from '../../theme/homeSurface';
import { useTheme } from '@quickcut/ui';

export type HomeSurfaceHandle = { activate: (next: PromoBannerAction) => void };
interface Props {
  height: number;
  headerHeight: number;
  offset: Animated.Value;
  motion: boolean;
}
export const HomeSurface = forwardRef<HomeSurfaceHandle, Props>(function HomeSurface(
  { height, headerHeight, offset, motion },
  ref
) {
  const { mode } = useTheme();
  const [current, setCurrent] = useState<PromoBannerAction>('nearby');
  const [target, setTarget] = useState<PromoBannerAction>('nearby');
  const [incoming, setIncoming] = useState<PromoBannerAction | null>(null);
  const alpha = useRef(new Animated.Value(0)).current;
  useImperativeHandle(ref, () => ({ activate: setTarget }), []);
  // A fast fling can cross several cards. Finish the current dissolve and
  // coalesce any intervening changes to the most recent destination.
  useEffect(() => {
    if (!motion) {
      setCurrent('nearby');
      setIncoming(null);
      return;
    }
    if (!incoming && target !== current) {
      alpha.setValue(0);
      setIncoming(target);
    }
  }, [target, current, motion, alpha, incoming]);
  useEffect(() => {
    if (!incoming || !motion) return;
    const fade = Animated.timing(alpha, {
      toValue: 1,
      duration: 460,
      useNativeDriver: true,
      isInteraction: false
    });
    fade.start(({ finished }) => {
      if (finished) {
        setCurrent(incoming);
        setIncoming(null);
      }
    });
    return () => fade.stop();
  }, [incoming, motion, alpha]);
  const layer = (action: PromoBannerAction) => ({
    experimental_backgroundImage: homeGradient(mode, action, headerHeight, height)
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.backdrop,
        {
          height,
          transform: [
            {
              translateY: offset.interpolate({
                inputRange: [0, height],
                outputRange: [0, -height],
                extrapolate: 'clamp'
              })
            }
          ]
        }
      ]}
    >
      <View style={[StyleSheet.absoluteFill, layer(motion ? current : 'nearby')]} />
      {motion && incoming && (
        <Animated.View style={[StyleSheet.absoluteFill, layer(incoming), { opacity: alpha }]} />
      )}
    </Animated.View>
  );
});
const styles = StyleSheet.create({ backdrop: { position: 'absolute', left: 0, right: 0, top: 0 } });
