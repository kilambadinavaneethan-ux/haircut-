import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { BRAND } from '@quickcut/shared';
import { useTrimlyAnimationsOptional } from '../animations/AnimationProvider';

const monogram = require('../../../assets/onboarding/trimly-mark.png');
const lockup = require('../../../assets/onboarding/trimly-lockup.png');
const END = 1500;

interface TrimlySplashScreenProps {
  ready: boolean;
  returning: boolean | null;
  onComplete: () => void;
}

// The transparent 2036 x 887 artwork includes both the mark and the lettering.
// Frame only the lettering so its shape, texture and spacing are the original.
function Wordmark({ width }: { width: number }) {
  const unit = width / 1144;
  return (
    <View style={{ width, height: unit * 324, overflow: 'hidden' }}>
      <Image
        source={lockup}
        fadeDuration={0}
        accessible={false}
        style={{
          position: 'absolute',
          left: -710 * unit,
          top: -321 * unit,
          width: 2036 * unit,
          height: 887 * unit
        }}
      />
    </View>
  );
}

function GoldenMark({ size, clock }: { size: number; clock: Animated.Value }) {
  // Moving a clipped copy and its image equally in opposite directions keeps
  // the highlight registered with the silhouette, including its cutouts.
  const sweep = clock.interpolate({
    inputRange: [350, 750],
    outputRange: [-size * 0.18, size],
    extrapolate: 'clamp'
  });
  return (
    <View style={{ width: size, height: size }}>
      <Image source={monogram} accessible={false} fadeDuration={0} style={styles.mark} />
      <Animated.View style={[styles.glint, { transform: [{ translateX: sweep }] }]}>
        <Animated.Image
          source={monogram}
          accessible={false}
          fadeDuration={0}
          style={{
            width: size,
            height: size,
            tintColor: '#FFF6DD',
            opacity: 0.48,
            transform: [{ translateX: Animated.multiply(sweep, -1) }]
          }}
        />
      </Animated.View>
    </View>
  );
}

export function TrimlySplashScreen({ ready, returning, onComplete }: TrimlySplashScreenProps) {
  const { width, height } = useWindowDimensions();
  const preferences = useTrimlyAnimationsOptional();
  const reduce = Boolean(
    preferences?.systemReducedMotion || preferences?.animationsActive === false
  );
  const clock = useRef(new Animated.Value(reduce ? END : 0)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const [finished, setFinished] = useState(reduce);
  const returningRef = useRef(returning);
  const complete = useRef(onComplete);
  const didFinish = useRef(false);
  useEffect(() => {
    returningRef.current = returning;
    complete.current = onComplete;
  }, [returning, onComplete]);

  useEffect(() => {
    if (reduce) {
      clock.setValue(END);
      setFinished(true);
      return;
    }
    if (finished) return;
    const reveal = Animated.timing(clock, {
      toValue: 350,
      duration: 350,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
      isInteraction: false
    });
    let tail: Animated.CompositeAnimation | undefined;
    let active = true;
    reveal.start(result => {
      if (!active || !result.finished) return;
      // Session restoration and the installation flag resolve alongside the first stage.
      tail = Animated.timing(clock, {
        toValue: END,
        duration: returningRef.current ? 270 : END - 350,
        easing: Easing.linear,
        useNativeDriver: true,
        isInteraction: false
      });
      tail.start(result => {
        if (active && result.finished) setFinished(true);
      });
    });
    return () => {
      active = false;
      reveal.stop();
      tail?.stop();
    };
  }, [clock, reduce, finished]);

  useEffect(() => {
    if (!ready || !finished || didFinish.current) return;
    const done = () => {
      if (didFinish.current) return;
      didFinish.current = true;
      complete.current();
    };
    if (reduce) {
      done();
      return;
    }
    const fade = Animated.timing(opacity, {
      toValue: 0,
      duration: 170,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: true,
      isInteraction: false
    });
    fade.start(result => {
      if (result.finished) done();
    });
    return () => fade.stop();
  }, [ready, finished, opacity, reduce]);

  const size = Math.min(208, width * 0.49, height * 0.32);
  const stage = (start: number, end: number, from = 0, to = 1) =>
    clock.interpolate({
      inputRange: [start, end],
      outputRange: [from, to],
      extrapolate: 'clamp'
    });
  return (
    <Animated.View
      accessible
      accessibilityLabel={`${BRAND.name}. ${BRAND.tagline}`}
      style={[styles.root, { opacity }]}
    >
      <StatusBar style="light" />
      <View style={styles.light} />
      <Animated.View
        style={{ opacity: stage(0, 350), transform: [{ scale: stage(0, 350, 0.85, 1) }] }}
      >
        <GoldenMark clock={clock} size={size} />
      </Animated.View>
      <Animated.View
        style={{
          opacity: stage(750, 1100),
          marginTop: -size * 0.07,
          transform: [{ translateY: stage(750, 1100, 10, 0) }]
        }}
      >
        <Wordmark width={size * 0.99} />
      </Animated.View>
      <Animated.View style={{ opacity: stage(1100, 1500), marginTop: 14 }}>
        <Text style={styles.tagline}>{BRAND.tagline}</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    zIndex: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
    backgroundColor: '#3D2118',
    experimental_backgroundImage: 'linear-gradient(180deg, #24110C 0%, #3D2118 50%, #542D20 100%)'
  },
  light: {
    ...StyleSheet.absoluteFill,
    experimental_backgroundImage:
      'radial-gradient(circle at 50% 43%, rgba(231,187,104,0.19) 0%, rgba(231,187,104,0) 45%)'
  },
  mark: { width: '100%', height: '100%' },
  glint: {
    position: 'absolute',
    top: 0,
    left: 0,
    height: '100%',
    width: '13%',
    overflow: 'hidden'
  },
  tagline: {
    color: '#F5D79A',
    fontWeight: '500',
    fontSize: 16,
    letterSpacing: 1.1,
    textAlign: 'center'
  }
});
