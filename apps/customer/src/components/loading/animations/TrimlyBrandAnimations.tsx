import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { TrimlyLogo } from '../../Brand';
import { type AnimationProps, useLinearLoop } from './shared';

// 21. Scissors Cutting (Exclusive Trimmly Animation)
export function ScissorsCutting({
  size,
  goldColor,
  primaryColor,
  active,
  reducedMotion
}: AnimationProps) {
  const snip = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active || reducedMotion) {
      snip.setValue(0.35);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(snip, {
          toValue: 1,
          duration: 300,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true
        }),
        Animated.timing(snip, {
          toValue: 0,
          duration: 240,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true
        }),
        Animated.delay(120)
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [active, reducedMotion, snip]);

  const bladeLen = Math.round(size * 0.56);
  const bladeH = Math.max(4, Math.round(size * 0.085));
  const ringSize = Math.max(10, Math.round(size * 0.24));
  const pivot = Math.max(6, Math.round(size * 0.1));

  const upperRot = snip.interpolate({ inputRange: [0, 1], outputRange: ['-8deg', '-28deg'] });
  const lowerRot = snip.interpolate({ inputRange: [0, 1], outputRange: ['8deg', '28deg'] });

  return (
    <View style={[styles.center, { width: size, height: size }]}>
      <Animated.View
        style={{
          position: 'absolute',
          flexDirection: 'row',
          alignItems: 'center',
          transform: [{ rotate: upperRot }]
        }}
      >
        <View
          style={{
            width: ringSize,
            height: ringSize,
            borderRadius: ringSize / 2,
            borderWidth: Math.max(2, Math.round(bladeH * 0.65)),
            borderColor: goldColor
          }}
        />
        <View
          style={{
            width: bladeLen,
            height: bladeH,
            borderTopRightRadius: bladeH,
            borderBottomRightRadius: 2,
            backgroundColor: goldColor,
            marginLeft: -2
          }}
        />
      </Animated.View>

      <Animated.View
        style={{
          position: 'absolute',
          flexDirection: 'row',
          alignItems: 'center',
          transform: [{ rotate: lowerRot }]
        }}
      >
        <View
          style={{
            width: ringSize,
            height: ringSize,
            borderRadius: ringSize / 2,
            borderWidth: Math.max(2, Math.round(bladeH * 0.65)),
            borderColor: primaryColor
          }}
        />
        <View
          style={{
            width: bladeLen,
            height: bladeH,
            borderTopRightRadius: 2,
            borderBottomRightRadius: bladeH,
            backgroundColor: goldColor,
            marginLeft: -2
          }}
        />
      </Animated.View>

      <View
        style={{
          position: 'absolute',
          width: pivot,
          height: pivot,
          borderRadius: pivot / 2,
          backgroundColor: primaryColor,
          borderWidth: 1.5,
          borderColor: goldColor,
          marginLeft: -Math.round(size * 0.1)
        }}
      />
    </View>
  );
}

// 22. Moving Salon Comb (Exclusive Trimmly Animation)
export function MovingComb({
  size,
  goldColor,
  primaryColor,
  active,
  reducedMotion
}: AnimationProps) {
  const sweep = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active || reducedMotion) {
      sweep.setValue(0.5);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(sweep, {
          toValue: 1,
          duration: 850,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true
        }),
        Animated.timing(sweep, {
          toValue: 0,
          duration: 850,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true
        })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [active, reducedMotion, sweep]);

  const combW = Math.round(size * 0.88);
  const combSpineH = Math.max(6, Math.round(size * 0.12));
  const toothH = Math.max(10, Math.round(size * 0.24));
  const toothW = Math.max(2, Math.round(combW / 15));
  const shiftX = sweep.interpolate({
    inputRange: [0, 1],
    outputRange: [-size * 0.12, size * 0.12]
  });
  const tilt = sweep.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ['-6deg', '0deg', '6deg']
  });

  return (
    <View style={[styles.center, { width: Math.round(size * 1.15), height: size }]}>
      <Animated.View
        style={{
          width: combW,
          alignItems: 'center',
          transform: [{ translateX: shiftX }, { rotate: tilt }]
        }}
      >
        <View
          style={{
            width: combW,
            height: combSpineH,
            borderRadius: combSpineH / 2,
            backgroundColor: goldColor
          }}
        />
        <View
          style={{
            width: combW - 4,
            flexDirection: 'row',
            justifyContent: 'space-between',
            marginTop: -1
          }}
        >
          {Array.from({ length: 9 }).map((_, i) => (
            <View
              key={`th-${i}`}
              style={{
                width: toothW,
                height: toothH,
                borderBottomLeftRadius: 2,
                borderBottomRightRadius: 2,
                backgroundColor: i < 4 ? goldColor : primaryColor
              }}
            />
          ))}
        </View>
      </Animated.View>
    </View>
  );
}

// 23. Rotating Trimmly Logo (Uses exact original golden T-scissors logo!)
export function RotatingTrimlyLogo({ size, goldColor, active, reducedMotion }: AnimationProps) {
  const rot = useLinearLoop(2600, active, reducedMotion, 0);
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!active || reducedMotion) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1.07,
          duration: 850,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true
        }),
        Animated.timing(pulse, {
          toValue: 0.96,
          duration: 850,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true
        })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse, reducedMotion]);

  const spin = rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return (
    <View style={[styles.center, { width: size, height: size }]}>
      <Animated.View
        style={{
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 2,
          borderColor: 'rgba(201, 169, 104, 0.25)',
          borderTopColor: goldColor,
          transform: [{ rotate: spin }]
        }}
      />
      <Animated.View style={{ transform: [{ scale: pulse }] }}>
        <TrimlyLogo
          variant="transparent"
          size={Math.round(size * 0.68)}
          accessibilityLabel="Trimmly"
        />
      </Animated.View>
    </View>
  );
}

// 24. Rotating Barber Pole (Trimmly brown, cream & gold stripes)
export function BarberPole({
  size,
  goldColor,
  primaryColor,
  active,
  reducedMotion
}: AnimationProps) {
  const scroll = useLinearLoop(1200, active, reducedMotion, 0);
  const poleW = Math.max(22, Math.round(size * 0.42));
  const poleH = Math.max(48, Math.round(size * 0.86));
  const capH = Math.max(6, Math.round(poleH * 0.12));
  const stripeH = Math.round(poleH * 0.22);
  const shiftY = scroll.interpolate({ inputRange: [0, 1], outputRange: [0, -stripeH * 2] });

  return (
    <View style={[styles.center, { width: size, height: size }]}>
      <View
        style={{
          width: poleW + 8,
          height: capH,
          borderRadius: 4,
          backgroundColor: goldColor,
          borderWidth: 1,
          borderColor: primaryColor
        }}
      />
      <View
        style={{
          width: poleW,
          height: poleH - capH * 2,
          backgroundColor: '#FAF8F3',
          borderLeftWidth: 2,
          borderRightWidth: 2,
          borderColor: primaryColor,
          overflow: 'hidden'
        }}
      >
        <Animated.View style={{ transform: [{ translateY: shiftY }] }}>
          {Array.from({ length: 8 }).map((_, i) => (
            <View
              key={`bp-${i}`}
              style={{
                width: poleW * 2.2,
                height: stripeH,
                marginLeft: -poleW * 0.6,
                backgroundColor: i % 3 === 0 ? primaryColor : i % 3 === 1 ? goldColor : '#FAF8F3',
                transform: [{ rotate: '-22deg' }]
              }}
            />
          ))}
        </Animated.View>
      </View>
      <View
        style={{
          width: poleW + 8,
          height: capH,
          borderRadius: 4,
          backgroundColor: goldColor,
          borderWidth: 1,
          borderColor: primaryColor
        }}
      />
    </View>
  );
}

// 25. Golden Trimmly Logo Reveal (Uses exact original golden T-scissors logo!)
export function GoldenLogoReveal({ size, goldLightColor, active, reducedMotion }: AnimationProps) {
  const reveal = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active || reducedMotion) {
      reveal.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(reveal, {
          toValue: 1,
          duration: 900,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true
        }),
        Animated.delay(550),
        Animated.timing(reveal, {
          toValue: 0.35,
          duration: 600,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true
        })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [active, reducedMotion, reveal]);

  const opacity = reveal.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] });
  const scale = reveal.interpolate({ inputRange: [0, 1], outputRange: [0.84, 1.04] });
  const sheenX = reveal.interpolate({ inputRange: [0, 1], outputRange: [-size * 0.9, size * 0.9] });

  return (
    <View
      style={[
        styles.center,
        { width: size, height: size, overflow: 'hidden', borderRadius: size * 0.22 }
      ]}
    >
      <Animated.View style={{ opacity, transform: [{ scale }] }}>
        <TrimlyLogo
          variant="transparent"
          size={Math.round(size * 0.88)}
          accessibilityLabel="Trimmly"
        />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          width: Math.round(size * 0.22),
          height: size * 1.4,
          backgroundColor: goldLightColor,
          opacity: 0.26,
          transform: [{ translateX: sheenX }, { rotate: '22deg' }]
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' }
});
