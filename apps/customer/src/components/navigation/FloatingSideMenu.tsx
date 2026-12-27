import React, { useRef } from 'react';
import { Animated, Modal, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Language } from '@quickcut/shared';
import { AppText, showConfirmDialog } from '@quickcut/ui';
import { triggerTrimlyHaptic } from '../animations/animationConfig';
import {
  FLOATING_MENU_COLORS,
  FLOATING_MENU_LAYOUT,
  FLOATING_MENU_SECTIONS,
  type FloatingMenuItemKey
} from './customerMenuConfig';
import { FloatingMenuHeader } from './FloatingMenuHeader';
import { FloatingMenuOverlay } from './FloatingMenuOverlay';
import { FloatingMenuSection } from './FloatingMenuSection';

export interface FloatingSideMenuProps {
  visible: boolean;
  isOpen: boolean;
  panelWidth: number;
  translateX: Animated.AnimatedInterpolation<number>;
  scale: Animated.AnimatedInterpolation<number>;
  backdropOpacity: Animated.AnimatedInterpolation<number>;
  panHandlers: Record<string, unknown>;
  activeKey: FloatingMenuItemKey | null;
  customerName: string;
  customerCode?: string | null;
  photoUri?: string | null;
  versionLabel: string;
  badges: Partial<Record<FloatingMenuItemKey, string | null>>;
  language: Language;
  animationsActive: boolean;
  hapticsEnabled: boolean;
  onClose: () => void;
  onSelectItem: (key: FloatingMenuItemKey) => void;
  onViewProfile: () => void;
  onLogout: () => void | Promise<void>;
}

/**
 * Style No. 8 Floating Side Navigation Panel (Customer App ONLY).
 * Floats cleanly inside all four safe-area edges with 28dp rounded corners,
 * golden hairline border, chocolate-brown theme, interactive drag-to-close,
 * smart dynamic badges, and Trimly-themed logout confirmation.
 */
export function FloatingSideMenu({
  visible,
  isOpen,
  panelWidth,
  translateX,
  scale,
  backdropOpacity,
  panHandlers,
  activeKey,
  customerName,
  customerCode,
  photoUri,
  versionLabel,
  badges,
  language,
  animationsActive,
  hapticsEnabled,
  onClose,
  onSelectItem,
  onViewProfile,
  onLogout
}: FloatingSideMenuProps) {
  const insets = useSafeAreaInsets();
  const navLockRef = useRef(false);

  if (!visible) return null;

  const handleSelect = (key: FloatingMenuItemKey) => {
    if (navLockRef.current) return;
    navLockRef.current = true;
    setTimeout(() => {
      navLockRef.current = false;
    }, 350);
    onSelectItem(key);
  };

  const handleLogoutPress = () => {
    triggerTrimlyHaptic('light', hapticsEnabled);
    showConfirmDialog({
      title: language === 'ta' ? 'டிரிம்லியிலிருந்து வெளியேறவா?' : 'Log out of Trimly?',
      message:
        language === 'ta'
          ? 'உங்கள் கணக்கை அணுக மீண்டும் உள்நுழைய வேண்டும்.'
          : "You'll need to sign in again to access your account.",
      confirmLabel: language === 'ta' ? 'வெளியேறு' : 'Log Out',
      cancelLabel: language === 'ta' ? 'ரத்து' : 'Cancel',
      destructive: true,
      onConfirm: async () => {
        onClose();
        await onLogout();
      }
    });
  };

  let runningIndex = 0;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <FloatingMenuOverlay opacity={backdropOpacity} onPressClose={onClose} />

        <Animated.View
          {...panHandlers}
          accessibilityViewIsModal
          style={[
            styles.panel,
            {
              width: panelWidth,
              top: Math.max(insets.top, 8) + FLOATING_MENU_LAYOUT.outerMargin,
              bottom: Math.max(insets.bottom, 8) + FLOATING_MENU_LAYOUT.outerMargin,
              left: FLOATING_MENU_LAYOUT.outerMargin,
              transform: [{ translateX }, { scale }]
            }
          ]}
        >
          <FloatingMenuHeader
            customerName={customerName}
            customerCode={customerCode}
            photoUri={photoUri}
            language={language}
            hapticsEnabled={hapticsEnabled}
            onPressClose={onClose}
            onPressViewProfile={() => {
              onClose();
              onViewProfile();
            }}
          />

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            {FLOATING_MENU_SECTIONS.map((section, idx) => {
              const startIndex = runningIndex;
              runningIndex += section.items.length;
              return (
                <FloatingMenuSection
                  key={section.id}
                  section={section}
                  startIndex={startIndex}
                  activeKey={activeKey}
                  isOpen={isOpen}
                  badges={badges}
                  language={language}
                  animationsActive={animationsActive}
                  hapticsEnabled={hapticsEnabled}
                  showTopDivider={idx > 0}
                  onSelectItem={handleSelect}
                />
              );
            })}
          </ScrollView>

          <View style={styles.footer}>
            <View style={styles.footerDivider} />
            <TouchableOpacity
              onPress={handleLogoutPress}
              activeOpacity={0.82}
              style={styles.logoutBtn}
              accessibilityRole="button"
              accessibilityLabel="Log out of Trimly"
            >
              <Ionicons name="log-out-outline" size={19} color={FLOATING_MENU_COLORS.gold} />
              <AppText variant="body" weight="700" style={{ color: FLOATING_MENU_COLORS.white }}>
                {language === 'ta' ? 'வெளியேறு' : 'Logout'}
              </AppText>
            </TouchableOpacity>
            <AppText variant="micro" align="center" style={styles.versionText}>
              Trimly {versionLabel}
            </AppText>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1
  },
  panel: {
    position: 'absolute',
    backgroundColor: FLOATING_MENU_COLORS.panelBg,
    borderRadius: FLOATING_MENU_LAYOUT.borderRadius,
    borderWidth: 1,
    borderColor: FLOATING_MENU_COLORS.goldBorder,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.38,
    shadowRadius: 24,
    elevation: 16
  },
  scrollContent: {
    paddingBottom: 14,
    gap: 6
  },
  footer: {
    paddingHorizontal: 18,
    paddingBottom: 14,
    gap: 8
  },
  footerDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: FLOATING_MENU_COLORS.divider
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 46,
    borderRadius: 16,
    backgroundColor: FLOATING_MENU_COLORS.panelDeep,
    borderWidth: 1,
    borderColor: FLOATING_MENU_COLORS.goldBorder
  },
  versionText: {
    color: FLOATING_MENU_COLORS.mutedText,
    opacity: 0.85
  }
});
