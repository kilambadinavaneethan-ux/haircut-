import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { AppText } from '@quickcut/ui';
import { type AnimationProps, clampRealProgress, useLinearLoop } from './shared';

// 11. Dot Grid Wave (3x3)
export function DotGridWave({
  size,
  goldColor,
  primaryColor,
  active,
  reducedMotion
}: AnimationProps) {
  const clock = useLinearLoop(1200, active, reducedMotion, 0.2);
  const dot = Math.max(5, Math.round(size * 0.2));
  const gap = Math.max(3, Math.round(size * 0.1));

  return (
    <View style={{ width: dot * 3 + gap * 2, gap }}>
      {[0, 1, 2].map(r => (
        <View key={`dgr-${r}`} style={{ flexDirection: 'row', gap }}>
          {[0, 1, 2].map(c => {
            const offset = ((r + c) / 4) * 0.5;
            const scale = clock.interpolate({
              inputRange: [0, offset, Math.min(1, offset + 0.25), 1],
              outputRange: [0.55, 1.05, 0.55, 0.55],
              extrapolate: 'clamp'
            });
            const opacity = clock.interpolate({
              inputRange: [0, offset, Math.min(1, offset + 0.25), 1],
              outputRange: [0.35, 1, 0.35, 0.35],
              extrapolate: 'clamp'
            });
            return (
              <Animated.View
                key={`dg-${r}-${c}`}
                style={{
                  width: dot,
                  height: dot,
                  borderRadius: dot / 2,
                  backgroundColor: (r + c) % 2 === 0 ? primaryColor : goldColor,
                  opacity,
                  transform: [{ scale }]
                }}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}

// 12. Infinity Trail
export function InfinityTrail({
  size,
  goldColor,
  primaryColor,
  trackColor,
  active,
  reducedMotion
}: AnimationProps) {
  const t = useLinearLoop(1600, active, reducedMotion, 0.1);
  const width = Math.max(52, Math.round(size * 1.45));
  const height = Math.max(26, Math.round(size * 0.7));
  const bead = Math.max(6, Math.round(height * 0.28));
  const ampX = (width - bead * 1.6) / 2;
  const ampY = (height - bead * 1.6) / 2;

  const stops = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];
  const makeTrail = (phaseShift: number, scale: number, color: string) => {
    const outX = stops.map(s => Math.sin(((s + phaseShift) % 1) * Math.PI * 2) * ampX);
    const outY = stops.map(s => Math.sin(((s + phaseShift) % 1) * Math.PI * 4) * ampY);
    return (
      <Animated.View
        key={`inf-${phaseShift}`}
        style={{
          position: 'absolute',
          width: bead * scale,
          height: bead * scale,
          borderRadius: bead,
          backgroundColor: color,
          transform: [
            { translateX: t.interpolate({ inputRange: stops, outputRange: outX }) },
            { translateY: t.interpolate({ inputRange: stops, outputRange: outY }) }
          ]
        }}
      />
    );
  };

  return (
    <View style={[styles.center, { width, height }]}>
      <View
        style={{
          position: 'absolute',
          width: Math.round(width * 0.5),
          height: Math.round(height * 0.72),
          borderRadius: height,
          borderWidth: 1.5,
          borderColor: trackColor,
          left: 2
        }}
      />
      <View
        style={{
          position: 'absolute',
          width: Math.round(width * 0.5),
          height: Math.round(height * 0.72),
          borderRadius: height,
          borderWidth: 1.5,
          borderColor: trackColor,
          right: 2
        }}
      />
      {makeTrail(0.92, 0.62, trackColor)}
      {makeTrail(0.96, 0.82, primaryColor)}
      {makeTrail(0, 1, goldColor)}
    </View>
  );
}

// 13. Flipping Square
export function FlippingSquare({
  size,
  goldColor,
  primaryColor,
  active,
  reducedMotion
}: AnimationProps) {
  const t = useLinearLoop(1200, active, reducedMotion, 0);
  const sq = Math.round(size * 0.62);
  const rotateX = t.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ['0deg', '180deg', '180deg']
  });
  const rotateY = t.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ['0deg', '0deg', '180deg']
  });

  return (
    <View style={[styles.center, { width: size, height: size }]}>
      <Animated.View
        style={{
          width: sq,
          height: sq,
          borderRadius: Math.max(4, Math.round(sq * 0.16)),
          backgroundColor: goldColor,
          borderWidth: Math.max(2, Math.round(size * 0.06)),
          borderColor: primaryColor,
          transform: [{ perspective: 240 }, { rotateX }, { rotateY }]
        }}
      />
    </View>
  );
}

// 14. Gradient Ring
export function GradientRing({
  size,
  goldColor,
  goldLightColor,
  primaryColor,
  active,
  reducedMotion
}: AnimationProps) {
  const rot = useLinearLoop(1050, active, reducedMotion, 0.1);
  const spin = rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const stroke = Math.max(3, Math.round(size * 0.12));

  return (
    <Animated.View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: stroke,
        borderTopColor: primaryColor,
        borderRightColor: goldColor,
        borderBottomColor: goldLightColor,
        borderLeftColor: 'transparent',
        transform: [{ rotate: spin }]
      }}
    />
  );
}

// 15. Typing Dots
export function TypingDots({
  size,
  goldColor,
  primaryColor,
  active,
  reducedMotion
}: AnimationProps) {
  const t = useLinearLoop(1200, active, reducedMotion, 0.3);
  const dot = Math.max(5, Math.round(size * 0.2));
  const gap = Math.max(4, Math.round(size * 0.14));

  return (
    <View style={[styles.rowCenter, { height: size, gap }]}>
      {[0, 0.22, 0.44].map((offset, i) => (
        <Animated.View
          key={`td-${i}`}
          style={{
            width: dot,
            height: dot,
            borderRadius: dot / 2,
            backgroundColor: i === 1 ? goldColor : primaryColor,
            opacity: t.interpolate({
              inputRange: [0, offset, Math.min(1, offset + 0.3), 1],
              outputRange: [0.28, 1, 0.28, 0.28],
              extrapolate: 'clamp'
            })
          }}
        />
      ))}
    </View>
  );
}

// 16. Spoke Spinner
export function SpokeSpinner({
  size,
  goldColor,
  primaryColor,
  active,
  reducedMotion
}: AnimationProps) {
  const rot = useLinearLoop(960, active, reducedMotion, 0);
  const spin = rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const spokeW = Math.max(2, Math.round(size * 0.1));
  const spokeH = Math.max(5, Math.round(size * 0.27));

  return (
    <Animated.View
      style={[styles.center, { width: size, height: size, transform: [{ rotate: spin }] }]}
    >
      {Array.from({ length: 8 }).map((_, i) => (
        <View
          key={`sp-${i}`}
          style={[
            StyleSheet.absoluteFill,
            styles.center,
            { transform: [{ rotate: `${i * 45}deg` }] }
          ]}
        >
          <View
            style={{
              position: 'absolute',
              top: 0,
              width: spokeW,
              height: spokeH,
              borderRadius: spokeW / 2,
              backgroundColor: i % 2 === 0 ? primaryColor : goldColor,
              opacity: 0.2 + (i / 7) * 0.8
            }}
          />
        </View>
      ))}
    </Animated.View>
  );
}

// 17. Percentage Progress Bar (determinate only — uses real progress)
export function PercentageBar({
  size,
  goldColor,
  primaryColor,
  trackColor,
  textColor,
  progress
}: AnimationProps) {
  const pct = Math.round(clampRealProgress(progress));
  const width = Math.max(120, Math.round(size * 2.5));
  const height = Math.max(8, Math.round(size * 0.16));

  return (
    <View style={{ width, gap: 6, alignItems: 'center' }}>
      <View
        style={{
          width,
          height,
          borderRadius: height / 2,
          backgroundColor: trackColor,
          overflow: 'hidden'
        }}
      >
        <View
          style={{
            width: `${pct}%`,
            height: '100%',
            borderRadius: height / 2,
            backgroundColor: goldColor
          }}
        />
      </View>
      <AppText variant="caption" weight="800" style={{ color: textColor }}>
        {pct}%
      </AppText>
    </View>
  );
}

// 18. Chasing Squares (2x2 clockwise)
export function ChasingSquares({
  size,
  goldColor,
  primaryColor,
  active,
  reducedMotion
}: AnimationProps) {
  const clock = useLinearLoop(1100, active, reducedMotion, 0.25);
  const sq = Math.max(8, Math.round(size * 0.36));
  const gap = Math.max(4, Math.round(size * 0.1));
  const order = [0, 1, 3, 2]; // clockwise TL, TR, BR, BL

  return (
    <View style={{ width: sq * 2 + gap, flexDirection: 'row', flexWrap: 'wrap', gap }}>
      {[0, 1, 2, 3].map(idx => {
        const step = order.indexOf(idx) * 0.25;
        const opacity = clock.interpolate({
          inputRange: [0, step, Math.min(1, step + 0.18), 1],
          outputRange: [0.22, 1, 0.22, 0.22],
          extrapolate: 'clamp'
        });
        return (
          <Animated.View
            key={`cs-${idx}`}
            style={{
              width: sq,
              height: sq,
              borderRadius: Math.max(3, Math.round(sq * 0.2)),
              backgroundColor: idx % 2 === 0 ? primaryColor : goldColor,
              opacity
            }}
          />
        );
      })}
    </View>
  );
}

// 19. Text Shimmer
export function TextShimmer({
  size,
  goldColor,
  primaryColor,
  darkMode,
  active,
  reducedMotion
}: AnimationProps) {
  const pulse = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    if (!active || reducedMotion) {
      pulse.setValue(0.95);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 700,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true
        }),
        Animated.timing(pulse, {
          toValue: 0.42,
          duration: 700,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true
        })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse, reducedMotion]);

  const fontSize = Math.max(18, Math.round(size * 0.42));

  return (
    <Animated.View style={{ opacity: pulse, alignItems: 'center' }}>
      <AppText
        variant="display"
        weight="800"
        style={{
          fontSize,
          lineHeight: fontSize + 6,
          letterSpacing: 1.4,
          color: darkMode ? goldColor : primaryColor
        }}
      >
        Trimmly
      </AppText>
      <View
        style={{
          width: Math.round(fontSize * 2.1),
          height: 2.5,
          borderRadius: 2,
          backgroundColor: goldColor,
          marginTop: 2
        }}
      />
    </Animated.View>
  );
}

// 20. Battery Charge (determinate only — uses real progress)
export function BatteryCharge({
  size,
  goldColor,
  primaryColor,
  trackColor,
  textColor,
  progress
}: AnimationProps) {
  const pct = Math.round(clampRealProgress(progress));
  const bodyW = Math.max(62, Math.round(size * 1.4));
  const bodyH = Math.max(28, Math.round(size * 0.62));
  const activeSegments = Math.round((pct / 100) * 5);

  return (
    <View style={[styles.rowCenter, { gap: 4 }]}>
      <View
        style={{
          width: bodyW,
          height: bodyH,
          borderRadius: 7,
          borderWidth: 2,
          borderColor: primaryColor,
          backgroundColor: trackColor,
          padding: 3,
          flexDirection: 'row',
          gap: 3,
          alignItems: 'stretch'
        }}
      >
        {[0, 1, 2, 3, 4].map(i => (
          <View
            key={`bat-${i}`}
            style={{
              flex: 1,
              borderRadius: 3,
              backgroundColor: i < activeSegments ? goldColor : 'transparent'
            }}
          />
        ))}
      </View>
      <View
        style={{
          width: 4,
          height: Math.round(bodyH * 0.42),
          borderRadius: 2,
          backgroundColor: primaryColor
        }}
      />
      <AppText variant="micro" weight="800" style={{ color: textColor, marginLeft: 4 }}>
        {pct}%
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  rowCenter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }
});
