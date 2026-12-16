import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { BRAND } from '@quickcut/shared';
import { AppText } from '@quickcut/ui';
import { TRIMLY_COLORS } from '../../constants/homeRedesign';

const TRIMLY_LOGO_SOURCE = require('../../../assets/trimly-logo-transparent.png');
const SPLASH_BG = '#381B15';

interface TrimlySplashScreenProps {
  onComplete: () => void;
}

export function TrimlySplashScreen({ onComplete }: TrimlySplashScreenProps) {
  const containerOpacity = useRef(new Animated.Value(1)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.8)).current;
  const textOpacityAnim = useRef(new Animated.Value(0)).current;
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(enabled => {
        if (active) setReducedMotion(Boolean(enabled));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    if (reducedMotion) {
      logoOpacity.setValue(1);
      scaleAnim.setValue(1);
      textOpacityAnim.setValue(1);
      const timer = setTimeout(() => {
        if (!cancelled) onComplete();
      }, 450);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }

    const sequence = Animated.sequence([
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 380,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true
        }),
        Animated.timing(scaleAnim, {
          toValue: 1,
          duration: 460,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true
        })
      ]),
      Animated.timing(textOpacityAnim, {
        toValue: 1,
        duration: 240,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true
      }),
      Animated.delay(220),
      Animated.timing(containerOpacity, {
        toValue: 0,
        duration: 240,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true
      })
    ]);

    sequence.start(() => {
      if (!cancelled) {
        onComplete();
      }
    });

    return () => {
      cancelled = true;
      sequence.stop();
    };
  }, [containerOpacity, logoOpacity, onComplete, reducedMotion, scaleAnim, textOpacityAnim]);

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <Animated.View style={[styles.container, { opacity: containerOpacity }]}>
        <Animated.View
          style={[
            styles.logoContainer,
            {
              opacity: logoOpacity,
              transform: [{ scale: scaleAnim }]
            }
          ]}
        >
          <Image
            source={TRIMLY_LOGO_SOURCE}
            style={styles.logoImage}
            resizeMode="contain"
            accessibilityLabel={BRAND.name}
          />
        </Animated.View>

        <Animated.View style={[styles.brandTextWrap, { opacity: textOpacityAnim }]}>
          <AppText
            variant="display"
            weight="800"
            style={[styles.brandTitle, { color: TRIMLY_COLORS.white }]}
          >
            {BRAND.name}
          </AppText>
          <AppText
            variant="caption"
            weight="600"
            style={[styles.tagline, { color: TRIMLY_COLORS.gold }]}
          >
            {BRAND.tagline}
          </AppText>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: SPLASH_BG
  },
  container: {
    flex: 1,
    backgroundColor: SPLASH_BG,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24
  },
  logoContainer: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  logoImage: {
    width: 144,
    height: 144
  },
  brandTextWrap: {
    marginTop: 18,
    alignItems: 'center',
    gap: 6
  },
  brandTitle: {
    fontSize: 32,
    letterSpacing: 1.2
  },
  tagline: {
    letterSpacing: 0.8
  }
});
