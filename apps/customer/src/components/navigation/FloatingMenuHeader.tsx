import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Language } from '@quickcut/shared';
import { AppText, TrimlyLogo } from '@quickcut/ui';
import { CustomerAvatar } from '../CustomerAvatar';
import { triggerTrimlyHaptic } from '../animations/animationConfig';
import { FLOATING_MENU_COLORS } from './customerMenuConfig';

export interface FloatingMenuHeaderProps {
  customerName: string;
  customerCode?: string | null;
  photoUri?: string | null;
  language: Language;
  hapticsEnabled?: boolean;
  onPressClose: () => void;
  onPressViewProfile: () => void;
}

export function FloatingMenuHeader({
  customerName,
  customerCode,
  photoUri,
  language,
  hapticsEnabled = true,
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
          <TrimlyLogo variant="transparent" size={28} accessibilityLabel="Trimly" />
          <AppText variant="subheading" weight="800" style={{ color: FLOATING_MENU_COLORS.white }}>
            Trimly
          </AppText>
        </View>
        <TouchableOpacity
          onPress={onPressClose}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Close menu"
          style={styles.closeBtn}
        >
          <Ionicons name="close" size={18} color={FLOATING_MENU_COLORS.gold} />
        </TouchableOpacity>
      </View>

      <View style={styles.profileCard}>
        <View style={styles.avatarRing}>
          <CustomerAvatar name={customerName || 'T'} photoUri={photoUri} size="lg" />
        </View>
        <View style={styles.profileInfo}>
          <AppText
            variant="subheading"
            weight="800"
            numberOfLines={1}
            style={{ color: FLOATING_MENU_COLORS.white }}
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
              <AppText variant="micro" weight="700" style={{ color: FLOATING_MENU_COLORS.goldLight }}>
                {customerCode}
              </AppText>
              <Ionicons
                name={copied ? 'checkmark-circle' : 'copy-outline'}
                size={13}
                color={FLOATING_MENU_COLORS.gold}
              />
              {copied ? (
                <AppText variant="micro" style={{ color: FLOATING_MENU_COLORS.gold }}>
                  {language === 'ta' ? 'நகலெடுக்கப்பட்டது' : 'Copied'}
                </AppText>
              ) : null}
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            onPress={onPressViewProfile}
            activeOpacity={0.8}
            style={styles.viewProfileRow}
            accessibilityRole="button"
          >
            <AppText variant="caption" weight="700" style={{ color: FLOATING_MENU_COLORS.gold }}>
              {language === 'ta' ? 'சுயவிவரத்தைக் காண்க →' : 'View Profile →'}
            </AppText>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 14,
    gap: 16
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  brandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: FLOATING_MENU_COLORS.panelDeep,
    borderWidth: 1,
    borderColor: FLOATING_MENU_COLORS.goldBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: FLOATING_MENU_COLORS.panelDeep,
    borderRadius: 18,
    padding: 12,
    borderWidth: 1,
    borderColor: FLOATING_MENU_COLORS.divider
  },
  avatarRing: {
    borderRadius: 999,
    padding: 2,
    borderWidth: 1.5,
    borderColor: FLOATING_MENU_COLORS.gold
  },
  profileInfo: {
    flex: 1,
    minWidth: 0,
    gap: 3
  },
  idRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5
  },
  viewProfileRow: {
    marginTop: 2,
    alignSelf: 'flex-start'
  }
});
