import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { IoniconName } from '@quickcut/ui';
import type { CustomerTabKey } from '../../constants/customer';

interface AnimatedNavigationIconProps {
  tabKey: CustomerTabKey;
  icon: IoniconName;
  activeIcon: IoniconName;
  active: boolean;
  size: number;
  color: string;
  activeColor?: string;
  inactiveColor?: string;
  activeProgress?: Animated.Value;
  animationsEnabled?: boolean;
  children?: React.ReactNode;
}

/**
 * 05 — Individual Animated Navigation Icons:
 *   - Home     : gentle scale-up + subtle bounce (280ms)
 *   - My Queue : subtle lift + ticket tilt (300ms)
 *   - History  : short controlled clock rotation (340ms)
 *   - Profile  : gentle scale + brief golden ring reveal (300ms)
 */
export function AnimatedNavigationIcon({
  tabKey,
  icon,
  activeIcon,
  active,
  size,
  color,
  activeColor,
  inactiveColor,
  activeProgress,
  animationsEnabled = true,
  children
}: AnimatedNavigationIconProps) {
  const scale = useRef(new Animated.Value(1)).current;
  const liftY = useRef(new Animated.Value(0)).current;
  const rotate = useRef(new Animated.Value(0)).current;
  const ringScale = useRef(new Animated.Value(0.6)).current;
  const ringOpacity = useRef(new Animated.Value(0)).current;
  const prevActiveRef = useRef(active);
  const runningRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    const justSelected = active && !prevActiveRef.current;
    prevActiveRef.current = active;

    if (!justSelected || !animationsEnabled) {
      if (!active) {
        runningRef.current?.stop();
        scale.setValue(1);
        liftY.setValue(0);
        rotate.setValue(0);
        ringOpacity.setValue(0);
      }
      return;
    }

    runningRef.current?.stop();

    let anim: Animated.CompositeAnimation;
    if (tabKey === 'home') {
      scale.setValue(0.86);
      anim = Animated.sequence([
        Animated.timing(scale, {
          toValue: 1.15,
          duration: 140,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true
        }),
        Animated.spring(scale, {
          toValue: 1,
          speed: 22,
          bounciness: 6,
          useNativeDriver: true
        })
      ]);
    } else if (tabKey === 'live_queue') {
      liftY.setValue(0);
      rotate.setValue(0);
      anim = Animated.parallel([
        Animated.sequence([
          Animated.timing(liftY, {
            toValue: -3.5,
            duration: 130,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true
          }),
          Animated.spring(liftY, { toValue: 0, speed: 24, bounciness: 5, useNativeDriver: true })
        ]),
        Animated.sequence([
          Animated.timing(rotate, { toValue: -1, duration: 95, useNativeDriver: true }),
          Animated.timing(rotate, { toValue: 0.6, duration: 105, useNativeDriver: true }),
          Animated.timing(rotate, { toValue: 0, duration: 100, useNativeDriver: true })
        ])
      ]);
    } else if (tabKey === 'history') {
      rotate.setValue(-1);
      anim = Animated.timing(rotate, {
        toValue: 0,
        duration: 340,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true
      });
    } else {
      // Profile: gentle scale + golden ring pulse
      scale.setValue(0.9);
      ringScale.setValue(0.65);
      ringOpacity.setValue(0.75);
      anim = Animated.parallel([
        Animated.spring(scale, { toValue: 1, speed: 24, bounciness: 5, useNativeDriver: true }),
        Animated.timing(ringScale, {
          toValue: 1.45,
          duration: 310,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true
        }),
        Animated.timing(ringOpacity, {
          toValue: 0,
          duration: 310,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true
        })
      ]);
    }

    runningRef.current = anim;
    anim.start();
    return () => {
      anim.stop();
    };
  }, [active, tabKey, animationsEnabled, scale, liftY, rotate, ringScale, ringOpacity]);

  const rotateDeg =
    tabKey === 'history'
      ? rotate.interpolate({ inputRange: [-1, 0], outputRange: ['-42deg', '0deg'] })
      : rotate.interpolate({ inputRange: [-1, 0, 1], outputRange: ['-10deg', '0deg', '10deg'] });

  return (
    <View style={styles.wrap}>
      {tabKey === 'profile' ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.ring,
            {
              width: size + 10,
              height: size + 10,
              borderRadius: (size + 10) / 2,
              opacity: ringOpacity,
              transform: [{ scale: ringScale }]
            }
          ]}
        />
      ) : null}
      <Animated.View
        style={{
          width: size,
          height: size,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ scale }, { translateY: liftY }, { rotate: rotateDeg }]
        }}
      >
        {activeProgress && activeColor && inactiveColor ? (
          <>
            <Animated.View
              style={[
                StyleSheet.absoluteFill,
                {
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: activeProgress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [1, 0]
                  })
                }
              ]}
            >
              <Ionicons name={icon} size={size} color={inactiveColor} />
            </Animated.View>
            <Animated.View
              style={[
                StyleSheet.absoluteFill,
                {
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: activeProgress
                }
              ]}
            >
              <Ionicons name={activeIcon} size={size} color={activeColor} />
            </Animated.View>
          </>
        ) : (
          <Ionicons name={active ? activeIcon : icon} size={size} color={color} />
        )}
      </Animated.View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center'
  },
  ring: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: '#E4BA68'
  }
});
