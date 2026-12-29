import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { photos } from '../../components/Editorial';
import type { Language } from '@quickcut/shared';
import { AppText, Button } from '@quickcut/ui';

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
  const isTa = language === 'ta';
  const reveal = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!animationsEnabled) {
      reveal.setValue(1);
      return;
    }
    reveal.setValue(0);
    const action = Animated.timing(reveal, {
      toValue: 1,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true
    });
    action.start();
    return () => action.stop();
  }, [animationsEnabled, reveal]);
  return (
    <View style={styles.container}>
      <Animated.Image
        source={photos.tools}
        accessible={false}
        resizeMode="cover"
        style={{
          width: '100%',
          maxWidth: 320,
          aspectRatio: 1.72,
          borderRadius: 22,
          opacity: reveal,
          marginBottom: 10,
          transform: [
            { translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }
          ]
        }}
      />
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
    paddingVertical: 22,
    gap: 10
  },
  subtitle: {
    maxWidth: 280,
    lineHeight: 20
  },
  ctaWrap: {
    marginTop: 10
  }
});
