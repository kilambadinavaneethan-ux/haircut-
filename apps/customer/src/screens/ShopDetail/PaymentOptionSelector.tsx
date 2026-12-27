import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Platform,
  StyleSheet,
  TouchableOpacity,
  Vibration,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type BookingPaymentMode,
  type DualPaymentBreakdown,
  formatCompactRupees,
  type Language
} from '@quickcut/shared';
import { AppText, useTheme } from '@quickcut/ui';

export const FULL_ONLINE_UNAVAILABLE_COPY =
  'Full online payment is currently unavailable at this salon.';

interface PaymentOptionSelectorProps {
  selectedMode: BookingPaymentMode;
  onSelectMode: (mode: BookingPaymentMode) => void;
  payAtSalonBreakdown: DualPaymentBreakdown;
  fullOnlineBreakdown: DualPaymentBreakdown;
  payAtSalonEnabled?: boolean;
  fullOnlineEnabled?: boolean;
  fullOnlineDisabledReason?: string | null;
  language?: Language;
}

interface CompactRadioCardProps {
  selected: boolean;
  enabled: boolean;
  icon: 'storefront-outline' | 'card-outline';
  title: string;
  subtitle: string;
  amountNowLabel: string;
  disabledReason?: string | null;
  isDark: boolean;
  reducedMotion: boolean;
  onPress: () => void;
}

function CompactRadioCard({
  selected,
  enabled,
  icon,
  title,
  subtitle,
  amountNowLabel,
  disabledReason,
  isDark,
  reducedMotion,
  onPress
}: CompactRadioCardProps) {
  const theme = useTheme();
  const dotScale = useRef(new Animated.Value(selected ? 1 : 0)).current;
  const cardScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reducedMotion) {
      dotScale.setValue(selected ? 1 : 0);
      return;
    }
    Animated.spring(dotScale, {
      toValue: selected ? 1 : 0,
      useNativeDriver: true,
      speed: 24,
      bounciness: 4
    }).start();
  }, [selected, reducedMotion, dotScale]);

  const handlePress = () => {
    if (!enabled) return;
    if (!reducedMotion) {
      Animated.sequence([
        Animated.timing(cardScale, { toValue: 0.985, duration: 60, useNativeDriver: true }),
        Animated.spring(cardScale, {
          toValue: 1,
          useNativeDriver: true,
          speed: 28,
          bounciness: 2
        })
      ]).start();
    }
    if (Platform.OS !== 'web') {
      try {
        Vibration.vibrate(8);
      } catch {
        // Ignore unsupported vibration hardware
      }
    }
    onPress();
  };

  const backgroundColor = !enabled
    ? theme.colors.surfaceMuted
    : selected
      ? isDark
        ? '#2B1C14'
        : '#FBF4E6'
      : theme.colors.surface;

  const borderColor = !enabled
    ? theme.colors.border
    : selected
      ? theme.colors.accent
      : theme.colors.border;

  const amountColor = !enabled
    ? theme.colors.textMuted
    : selected
      ? isDark
        ? theme.colors.accent
        : theme.colors.ink
      : theme.colors.text;

  return (
    <Animated.View style={{ transform: [{ scale: cardScale }] }}>
      <TouchableOpacity
        activeOpacity={enabled ? 0.85 : 1}
        disabled={!enabled}
        onPress={handlePress}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected, disabled: !enabled }}
        accessibilityLabel={`${title}, ${amountNowLabel}. ${enabled ? subtitle : disabledReason ?? ''}`}
        style={[
          styles.card,
          {
            backgroundColor,
            borderColor,
            borderWidth: selected && enabled ? 1.8 : 1,
            opacity: enabled ? 1 : 0.78
          }
        ]}
      >
        <View style={styles.row}>
          <View style={styles.left}>
            <View
              style={[
                styles.radioOuter,
                {
                  borderColor:
                    selected && enabled ? theme.colors.accent : theme.colors.borderStrong
                }
              ]}
            >
              <Animated.View
                style={[
                  styles.radioInner,
                  {
                    backgroundColor: theme.colors.accent,
                    transform: [{ scale: dotScale }],
                    opacity: dotScale
                  }
                ]}
              />
            </View>

            <View
              style={[
                styles.iconWrap,
                {
                  backgroundColor:
                    selected && enabled
                      ? isDark
                        ? 'rgba(228,186,104,0.16)'
                        : 'rgba(228,186,104,0.22)'
                      : theme.colors.surfaceMuted
                }
              ]}
            >
              <Ionicons
                name={icon}
                size={16}
                color={
                  !enabled
                    ? theme.colors.textMuted
                    : selected
                      ? isDark
                        ? theme.colors.accent
                        : theme.colors.ink
                      : theme.colors.textSecondary
                }
              />
            </View>

            <View style={styles.titleCol}>
              <AppText
                variant="caption"
                weight="800"
                color={enabled ? 'primary' : 'secondary'}
                numberOfLines={1}
              >
                {title}
              </AppText>
              <AppText variant="micro" color="secondary" numberOfLines={2}>
                {enabled ? subtitle : disabledReason || FULL_ONLINE_UNAVAILABLE_COPY}
              </AppText>
            </View>
          </View>

          <AppText
            variant="caption"
            weight="800"
            style={[styles.amountNow, { color: amountColor }]}
          >
            {amountNowLabel}
          </AppText>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

export function PaymentOptionSelector({
  selectedMode,
  onSelectMode,
  payAtSalonBreakdown,
  fullOnlineBreakdown,
  payAtSalonEnabled = true,
  fullOnlineEnabled = false,
  fullOnlineDisabledReason = FULL_ONLINE_UNAVAILABLE_COPY,
  language = 'en'
}: PaymentOptionSelectorProps) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(v => {
        if (alive && v) setReducedMotion(true);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const formatNowLabel = (paise: number) => {
    const nowText = language === 'ta' ? 'இப்போது' : 'now';
    return `${formatCompactRupees(paise)} ${nowText}`;
  };

  const payAtSalonAmount = formatCompactRupees(payAtSalonBreakdown.payAtSalonPaise);
  const payAtSalonSubtitle =
    language === 'ta'
      ? `${payAtSalonAmount} தொகையை நேரடியாக சலூனில் செலுத்தவும்.`
      : `Pay ${payAtSalonAmount} directly at the salon.`;

  const fullOnlineSubtitle =
    language === 'ta'
      ? 'சலூனில் செலுத்த எதுவும் இல்லை.'
      : 'Nothing to pay at the salon.';

  const sanitizedDisabledReason =
    fullOnlineDisabledReason && /bank verification|merchant|kyc/i.test(fullOnlineDisabledReason)
      ? FULL_ONLINE_UNAVAILABLE_COPY
      : fullOnlineDisabledReason || FULL_ONLINE_UNAVAILABLE_COPY;

  return (
    <View style={styles.container} accessibilityRole="radiogroup">
      <AppText variant="body" weight="700" color="primary">
        {language === 'ta' ? 'கட்டண விருப்பத்தைத் தேர்ந்தெடுக்கவும்' : 'Choose payment option'}
      </AppText>

      <CompactRadioCard
        selected={selectedMode === 'pay_at_salon' && payAtSalonEnabled}
        enabled={payAtSalonEnabled}
        icon="storefront-outline"
        title={language === 'ta' ? 'சலூனில் செலுத்துக' : 'Pay at Salon'}
        subtitle={payAtSalonSubtitle}
        amountNowLabel={formatNowLabel(payAtSalonBreakdown.payOnlineNowPaise)}
        disabledReason={
          payAtSalonEnabled
            ? null
            : language === 'ta'
              ? 'சலூனில் செலுத்தும் வசதி தற்போது கிடைக்கவில்லை.'
              : 'Pay at Salon is currently unavailable.'
        }
        isDark={isDark}
        reducedMotion={reducedMotion}
        onPress={() => onSelectMode('pay_at_salon')}
      />

      <CompactRadioCard
        selected={selectedMode === 'pay_full_online' && fullOnlineEnabled}
        enabled={fullOnlineEnabled}
        icon="card-outline"
        title={language === 'ta' ? 'முழு ஆன்லைன் கட்டணம்' : 'Pay Full Online'}
        subtitle={fullOnlineSubtitle}
        amountNowLabel={
          fullOnlineEnabled
            ? formatNowLabel(fullOnlineBreakdown.payOnlineNowPaise)
            : language === 'ta'
              ? 'கிடைக்கவில்லை'
              : 'Unavailable'
        }
        disabledReason={sanitizedDisabledReason}
        isDark={isDark}
        reducedMotion={reducedMotion}
        onPress={() => onSelectMode('pay_full_online')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8
  },
  card: {
    minHeight: 60,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: 'center'
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  left: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9
  },
  radioOuter: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  radioInner: {
    width: 9,
    height: 9,
    borderRadius: 5
  },
  iconWrap: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center'
  },
  titleCol: {
    flex: 1,
    gap: 1
  },
  amountNow: {
    textAlign: 'right',
    flexShrink: 0
  }
});
