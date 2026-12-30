import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { type AnimationProps, clampRealProgress, useLinearLoop } from './shared';

// 01. Bouncing Ball
export function BouncingBall({
  size,
  goldColor,
  primaryColor,
  active,
  reducedMotion
}: AnimationProps) {
  const phase = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active || reducedMotion) {
      phase.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(phase, {
          toValue: 1,
          duration: 420,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true
        }),
        Animated.timing(phase, {
          toValue: 0,
          duration: 420,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true
        })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [active, phase, reducedMotion]);

  const ball = Math.max(10, Math.round(size * 0.34));
  const travel = Math.round(size * 0.42);
  const translateY = phase.interpolate({ inputRange: [0, 1], outputRange: [0, -travel] });
  const scaleX = phase.interpolate({ inputRange: [0, 0.12, 1], outputRange: [1.14, 0.96, 1] });
  const scaleY = phase.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0.86, 1.04, 1] });
  const shadowScale = phase.interpolate({ inputRange: [0, 1], outputRange: [1.05, 0.45] });
  const shadowOpacity = phase.interpolate({ inputRange: [0, 1], outputRange: [0.3, 0.08] });

  return (
    <View style={[styles.center, { width: size, height: size }]}>
      <Animated.View
        style={{
          position: 'absolute',
          bottom: Math.round(size * 0.14),
          width: ball * 1.05,
          height: Math.max(4, Math.round(ball * 0.24)),
          borderRadius: ball,
          backgroundColor: primaryColor,
          opacity: shadowOpacity,
          transform: [{ scaleX: shadowScale }]
        }}
      />
      <Animated.View
        style={{
          position: 'absolute',
          bottom: Math.round(size * 0.16),
          width: ball,
          height: ball,
          borderRadius: ball / 2,
          backgroundColor: goldColor,
          borderWidth: Math.max(1, Math.round(ball * 0.1)),
          borderColor: primaryColor,
          transform: [{ translateY }, { scaleX }, { scaleY }]
        }}
      />
    </View>
  );
}

// 02. Spinner Arc
export function SpinnerArc({ size, goldColor, trackColor, active, reducedMotion }: AnimationProps) {
  const rot = useLinearLoop(860, active, reducedMotion, 0.25);
  const spin = rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const stroke = Math.max(2, Math.round(size * 0.11));

  return (
    <Animated.View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: stroke,
        borderColor: trackColor,
        borderTopColor: goldColor,
        borderRightColor: goldColor,
        transform: [{ rotate: spin }]
      }}
    />
  );
}

// 03. Bouncing Dots
export function BouncingDots({
  size,
  goldColor,
  primaryColor,
  active,
  reducedMotion
}: AnimationProps) {
  const d0 = useRef(new Animated.Value(0)).current;
  const d1 = useRef(new Animated.Value(0)).current;
  const d2 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const vals = [d0, d1, d2];
    if (!active || reducedMotion) {
      vals.forEach(v => v.setValue(0));
      return;
    }
    const loops = vals.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 140),
          Animated.timing(v, {
            toValue: 1,
            duration: 280,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true
          }),
          Animated.timing(v, {
            toValue: 0,
            duration: 280,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true
          }),
          Animated.delay((2 - i) * 140)
        ])
      )
    );
    loops.forEach(l => l.start());
    return () => loops.forEach(l => l.stop());
  }, [active, d0, d1, d2, reducedMotion]);

  const dot = Math.max(5, Math.round(size * 0.22));
  const gap = Math.max(4, Math.round(size * 0.12));
  const lift = Math.max(4, Math.round(size * 0.22));
  const colors = [primaryColor, goldColor, primaryColor];

  return (
    <View style={[styles.rowCenter, { height: size, gap }]}>
      {[d0, d1, d2].map((v, i) => (
        <Animated.View
          key={`bd-${i}`}
          style={{
            width: dot,
            height: dot,
            borderRadius: dot / 2,
            backgroundColor: colors[i],
            transform: [
              {
                translateY: v.interpolate({
                  inputRange: [0, 1],
                  outputRange: [lift / 2, -lift / 2]
                })
              }
            ]
          }}
        />
      ))}
    </View>
  );
}

// 04. Pulse Rings
export function PulseRings({
  size,
  goldColor,
  primaryColor,
  active,
  reducedMotion
}: AnimationProps) {
  const r1 = useLinearLoop(1800, active, reducedMotion, 0.3);
  const r2 = useRef(new Animated.Value(0.65)).current;

  useEffect(() => {
    if (!active || reducedMotion) {
      r2.setValue(0.65);
      return;
    }
    r2.setValue(0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(900),
        Animated.timing(r2, {
          toValue: 1,
          duration: 1800,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true
        })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [active, r2, reducedMotion]);

  const core = Math.max(10, Math.round(size * 0.28));

  return (
    <View style={[styles.center, { width: size, height: size }]}>
      {[r1, r2].map((anim, i) => (
        <Animated.View
          key={`pr-${i}`}
          style={{
            position: 'absolute',
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: Math.max(1.5, size * 0.04),
            borderColor: goldColor,
            opacity: anim.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.85, 0.45, 0] }),
            transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.25, 1] }) }]
          }}
        />
      ))}
      <View
        style={{
          width: core,
          height: core,
          borderRadius: core / 2,
          backgroundColor: primaryColor,
          borderWidth: 2,
          borderColor: goldColor
        }}
      />
    </View>
  );
}

// 05. Indeterminate Progress Bar
export function IndeterminateBar({
  size,
  goldColor,
  goldLightColor,
  trackColor,
  active,
  reducedMotion
}: AnimationProps) {
  const progress = useLinearLoop(1250, active, reducedMotion, 0.35);
  const width = Math.max(96, Math.round(size * 2.2));
  const height = Math.max(5, Math.round(size * 0.12));
  const runnerW = Math.round(width * 0.42);
  const tx = progress.interpolate({ inputRange: [0, 1], outputRange: [-runnerW, width] });

  return (
    <View
      style={{
        width,
        height,
        borderRadius: height / 2,
        backgroundColor: trackColor,
        overflow: 'hidden'
      }}
    >
      <Animated.View
        style={{
          width: runnerW,
          height,
          borderRadius: height / 2,
          backgroundColor: goldColor,
          transform: [{ translateX: tx }],
          borderRightWidth: 6,
          borderRightColor: goldLightColor
        }}
      />
    </View>
  );
}

// 06. Skeleton Shimmer
export function SkeletonShimmer({ size, darkMode, active, reducedMotion }: AnimationProps) {
  const shift = useLinearLoop(1400, active, reducedMotion, 0.3);
  const width = Math.max(110, Math.round(size * 2.2));
  const base = darkMode ? '#3A2217' : '#EFE9DF';
  const sheen = darkMode ? 'rgba(230, 197, 129, 0.2)' : 'rgba(255, 255, 255, 0.72)';
  const tx = shift.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.6, width * 1.1] });

  return (
    <View style={{ width, gap: Math.max(6, Math.round(size * 0.12)) }}>
      {[1, 0.78, 0.56].map((ratio, i) => (
        <View
          key={`sk-${i}`}
          style={{
            width: Math.round(width * ratio),
            height: Math.max(8, Math.round(size * 0.16)),
            borderRadius: 6,
            backgroundColor: base,
            overflow: 'hidden'
          }}
        >
          <Animated.View
            style={{
              width: Math.round(width * 0.45),
              height: '100%',
              backgroundColor: sheen,
              transform: [{ translateX: tx }]
            }}
          />
        </View>
      ))}
    </View>
  );
}

// 07. Orbit
export function Orbit({
  size,
  goldColor,
  primaryColor,
  trackColor,
  active,
  reducedMotion
}: AnimationProps) {
  const rot = useLinearLoop(1350, active, reducedMotion, 0.2);
  const spin = rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const sat = Math.max(5, Math.round(size * 0.2));
  const core = Math.max(8, Math.round(size * 0.26));

  return (
    <View style={[styles.center, { width: size, height: size }]}>
      <View
        style={{
          position: 'absolute',
          width: size - 4,
          height: size - 4,
          borderRadius: size / 2,
          borderWidth: 1,
          borderColor: trackColor
        }}
      />
      <View
        style={{ width: core, height: core, borderRadius: core / 2, backgroundColor: primaryColor }}
      />
      <Animated.View
        style={[StyleSheet.absoluteFill, styles.center, { transform: [{ rotate: spin }] }]}
      >
        <View
          style={{
            position: 'absolute',
            top: 0,
            width: sat,
            height: sat,
            borderRadius: sat / 2,
            backgroundColor: goldColor
          }}
        />
        <View
          style={{
            position: 'absolute',
            bottom: 0,
            width: Math.round(sat * 0.72),
            height: Math.round(sat * 0.72),
            borderRadius: sat / 2,
            backgroundColor: primaryColor
          }}
        />
      </Animated.View>
    </View>
  );
}

// 08. Equalizer Bars
export function EqualizerBars({
  size,
  goldColor,
  primaryColor,
  active,
  reducedMotion
}: AnimationProps) {
  const b0 = useRef(new Animated.Value(0.45)).current;
  const b1 = useRef(new Animated.Value(0.85)).current;
  const b2 = useRef(new Animated.Value(0.6)).current;
  const b3 = useRef(new Animated.Value(0.9)).current;

  useEffect(() => {
    const refs = [b0, b1, b2, b3];
    if (!active || reducedMotion) {
      refs[0].setValue(0.45);
      refs[1].setValue(0.85);
      refs[2].setValue(0.6);
      refs[3].setValue(0.75);
      return;
    }
    const durations = [380, 310, 440, 350];
    const loops = refs.map((r, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(r, {
            toValue: 1,
            duration: durations[i],
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true
          }),
          Animated.timing(r, {
            toValue: 0.25,
            duration: durations[i],
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true
          })
        ])
      )
    );
    loops.forEach(l => l.start());
    return () => loops.forEach(l => l.stop());
  }, [active, b0, b1, b2, b3, reducedMotion]);

  const barW = Math.max(4, Math.round(size * 0.14));
  const gap = Math.max(3, Math.round(size * 0.1));
  const colors = [primaryColor, goldColor, primaryColor, goldColor];

  return (
    <View style={[styles.rowCenter, { height: size, gap }]}>
      {[b0, b1, b2, b3].map((v, i) => (
        <Animated.View
          key={`eq-${i}`}
          style={{
            width: barW,
            height: Math.round(size * 0.8),
            borderRadius: barW / 2,
            backgroundColor: colors[i],
            transform: [{ scaleY: v }]
          }}
        />
      ))}
    </View>
  );
}

// 09. Square Morph
export function SquareMorph({
  size,
  goldColor,
  primaryColor,
  active,
  reducedMotion
}: AnimationProps) {
  const phase = useLinearLoop(1400, active, reducedMotion, 0);
  const sq = Math.round(size * 0.62);
  const rotate = phase.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ['0deg', '90deg', '180deg']
  });
  const scale = phase.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [1, 0.76, 1, 0.76, 1]
  });

  return (
    <View style={[styles.center, { width: size, height: size }]}>
      <Animated.View
        style={{
          width: sq,
          height: sq,
          borderRadius: Math.max(4, Math.round(sq * 0.22)),
          backgroundColor: primaryColor,
          borderWidth: Math.max(2, Math.round(size * 0.06)),
          borderColor: goldColor,
          transform: [{ rotate }, { scale }]
        }}
      />
    </View>
  );
}

// 10. Liquid Fill (determinate only — uses real progress)
export function LiquidFill({
  size,
  goldColor,
  goldLightColor,
  primaryColor,
  trackColor,
  active,
  reducedMotion,
  progress
}: AnimationProps) {
  const pct = clampRealProgress(progress);
  const wave = useLinearLoop(1800, active, reducedMotion, 0);
  const inner = Math.max(36, size);
  const fillScale = pct / 100;
  const shiftX = wave.interpolate({ inputRange: [0, 1], outputRange: [-inner * 0.2, inner * 0.2] });

  return (
    <View
      style={{
        width: inner,
        height: inner,
        borderRadius: inner / 2,
        borderWidth: 2.5,
        borderColor: primaryColor,
        backgroundColor: trackColor,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'flex-end'
      }}
    >
      <View
        style={{
          width: '100%',
          height: `${fillScale * 100}%`,
          backgroundColor: goldColor,
          overflow: 'hidden'
        }}
      >
        <Animated.View
          style={{
            position: 'absolute',
            top: -4,
            left: -inner * 0.25,
            width: inner * 1.5,
            height: 8,
            borderRadius: 4,
            backgroundColor: goldLightColor,
            transform: [{ translateX: shiftX }]
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  rowCenter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }
});
