import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Language } from '@quickcut/shared';
import { AppText, TrimlyLogo } from '@quickcut/ui';
import { CustomerAvatar } from '../CustomerAvatar';
import { triggerTrimlyHaptic } from '../animations/animationConfig';
import { DRAWER_THEMES, type DrawerThemeTokens } from './FloatingDrawerExtras';

export interface FloatingMenuHeaderProps {
  customerName: string;
  customerCode?: string | null;
  photoUri?: string | null;
  language: Language;
  hapticsEnabled?: boolean;
  palette?: DrawerThemeTokens;
  onPressToggleTheme?: () => void;
  onPressClose: () => void;
  onPressViewProfile: () => void;
}

export function FloatingMenuHeader({
  customerName,
  customerCode,
  photoUri,
  language,
  hapticsEnabled = true,
  palette = DRAWER_THEMES.dark,
  onPressToggleTheme,
  onPressClose,
  onPressViewProfile
}: FloatingMenuHeaderProps) {
  const [copied, setCopied] = useState(false);

  const handleCopyId = async () => {
    if (!customerCode) return;
    triggerTrimlyHaptic('light', hapticsEnabled);
    try {
      await Clipboard.setStringAsync(customerCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard unavailability gracefully
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.brandRow}>
        <View style={styles.brandLeft}>
          <TrimlyLogo variant="transparent" size={26} accessibilityLabel="Trimly" />
          <AppText variant="subheading" weight="800" style={{ color: palette.textPrimary }}>
            Trimly
          </AppText>
        </View>
        <View style={styles.brandRight}>
          {onPressToggleTheme ? (
            <TouchableOpacity
              onPress={onPressToggleTheme}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={palette.isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              style={[
                styles.circleBtn,
                { backgroundColor: palette.cardBg, borderColor: palette.border }
              ]}
            >
              <Ionicons
                name={palette.isDark ? 'sunny-outline' : 'moon-outline'}
                size={16}
                color={palette.gold}
              />
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            onPress={onPressClose}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Close menu"
            style={[
              styles.circleBtn,
              { backgroundColor: palette.cardBg, borderColor: palette.border }
            ]}
          >
            <Ionicons name="close" size={18} color={palette.gold} />
          </TouchableOpacity>
        </View>
      </View>

      <TouchableOpacity
        onPress={onPressViewProfile}
        activeOpacity={0.86}
        accessibilityRole="button"
        accessibilityLabel="View Profile"
        style={[
          styles.profileCard,
          { backgroundColor: palette.cardBg, borderColor: palette.border }
        ]}
      >
        <TrimlyLogo variant="watermark" size={64} opacity={0.07} style={styles.watermark} />
        <View style={[styles.avatarRing, { borderColor: palette.gold }]}>
          <CustomerAvatar name={customerName || 'T'} photoUri={photoUri} size="md" />
        </View>
        <View style={styles.profileInfo}>
          <AppText
            variant="subheading"
            weight="800"
            numberOfLines={1}
            style={{ color: palette.textPrimary }}
          >
            {customerName || 'Trimly Customer'}
          </AppText>

          {customerCode ? (
            <TouchableOpacity
              onPress={() => void handleCopyId()}
              activeOpacity={0.75}
              style={styles.idRow}
              accessibilityRole="button"
              accessibilityLabel={`Copy customer ID ${customerCode}`}
            >
              <AppText variant="micro" weight="700" style={{ color: palette.goldLight }}>
                {customerCode}
              </AppText>
              <Ionicons
                name={copied ? 'checkmark-circle' : 'copy-outline'}
                size={13}
                color={palette.gold}
              />
              {copied ? (
                <AppText variant="micro" weight="700" style={{ color: palette.gold }}>
                  {language === 'ta' ? 'நகலெடுக்கப்பட்டது' : 'Copied'}
                </AppText>
              ) : null}
            </TouchableOpacity>
          ) : null}

          <AppText variant="caption" weight="700" style={{ color: palette.gold, marginTop: 1 }}>
            {language === 'ta' ? 'சுயவிவரத்தைக் காண்க →' : 'View Profile →'}
          </AppText>
        </View>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 10,
    gap: 12
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4
  },
  brandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  brandRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  circleBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    padding: 12,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative'
  },
  watermark: {
    position: 'absolute',
    right: -10,
    bottom: -10
  },
  avatarRing: {
    borderRadius: 999,
    padding: 2,
    borderWidth: 1.5
  },
  profileInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  idRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5
  }
});
