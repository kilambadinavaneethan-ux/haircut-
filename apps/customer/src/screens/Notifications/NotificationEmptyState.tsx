import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Language } from '@quickcut/shared';
import { AppText, Button, useTheme } from '@quickcut/ui';

interface NotificationEmptyStateProps {
  language: Language;
  filtered?: boolean;
  onExploreSalons: () => void;
  onClearFilter?: () => void;
  animationsEnabled?: boolean;
}

export function NotificationEmptyState({
  language,
  filtered = false,
  onExploreSalons,
  onClearFilter,
  animationsEnabled = true
}: NotificationEmptyStateProps) {
  const theme = useTheme();
  const isTa = language === 'ta';
  const floatY = useRef(new Animated.Value(0)).current;
  const sparkle = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    if (!animationsEnabled) {
      floatY.setValue(0);
      sparkle.setValue(0.8);
      return;
    }
    const bellLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatY, {
          toValue: -6,
          duration: 1400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true
        }),
        Animated.timing(floatY, {
          toValue: 0,
          duration: 1400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true
        })
      ])
    );
    const sparkleLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(sparkle, {
          toValue: 1,
          duration: 1100,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true
        }),
        Animated.timing(sparkle, {
          toValue: 0.35,
          duration: 1100,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true
        })
      ])
    );
    bellLoop.start();
    sparkleLoop.start();
    return () => {
      bellLoop.stop();
      sparkleLoop.stop();
    };
  }, [animationsEnabled, floatY, sparkle]);

  return (
    <View style={styles.container}>
      <View style={styles.iconStage}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.sparkleDot,
            styles.sparkleTopLeft,
            { backgroundColor: '#E4BA68', opacity: sparkle }
          ]}
        />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.sparkleDotSm,
            styles.sparkleTopRight,
            { backgroundColor: '#F3D79A', opacity: sparkle }
          ]}
        />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.sparkleDotSm,
            styles.sparkleBottom,
            { backgroundColor: '#E4BA68', opacity: sparkle }
          ]}
        />
        <Animated.View
          style={[
            styles.bellCircle,
            {
              backgroundColor: theme.mode === 'dark' ? '#3B2118' : '#FDF6E7',
              borderColor: 'rgba(228, 186, 104, 0.6)',
              transform: [{ translateY: floatY }]
            }
          ]}
        >
          <Ionicons name="notifications-outline" size={38} color="#E4BA68" />
        </Animated.View>
      </View>

      <AppText variant="heading" weight="800" color="primary" align="center">
        {filtered
          ? isTa
            ? 'இந்தப் பிரிவில் அறிவிப்புகள் இல்லை'
            : 'No notifications here'
          : isTa
            ? 'நீங்கள் அனைத்தையும் பார்த்துவிட்டீர்கள்!'
            : "You're all caught up!"}
      </AppText>

      <AppText variant="caption" color="secondary" align="center" style={styles.subtitle}>
        {filtered
          ? isTa
            ? 'மற்ற அறிவிப்புகளைப் பார்க்க "அனைத்தும்" பிரிவுக்கு மாறவும்.'
            : 'Switch back to All to view your other updates.'
          : isTa
            ? 'உங்கள் வரிசை அறிவிப்புகள், முன்பதிவுகள், கட்டணங்கள் மற்றும் வெகுமதிகள் இங்கே தோன்றும்.'
            : 'Your queue updates, appointments, payments and rewards will appear here.'}
      </AppText>

      <View style={styles.ctaWrap}>
        {filtered && onClearFilter ? (
          <Button
            label={isTa ? 'அனைத்தையும் பார்' : 'Show All'}
            variant="outline"
            onPress={onClearFilter}
          />
        ) : (
          <Button
            label={isTa ? 'சலூன்களைத் தேடு' : 'Explore Salons'}
            variant="accent"
            icon="compass-outline"
            onPress={onExploreSalons}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingVertical: 48,
    gap: 10
  },
  iconStage: {
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8
  },
  bellCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center'
  },
  sparkleDot: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5
  },
  sparkleDotSm: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 3
  },
  sparkleTopLeft: { top: 14, left: 14 },
  sparkleTopRight: { top: 22, right: 12 },
  sparkleBottom: { bottom: 16, right: 20 },
  subtitle: {
    maxWidth: 280,
    lineHeight: 20
  },
  ctaWrap: {
    marginTop: 10
  }
});
