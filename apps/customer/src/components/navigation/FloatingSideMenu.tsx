import React, { useRef, useState } from 'react';
import {
  Animated,
  Modal,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Language } from '@quickcut/shared';
import { AppText, showConfirmDialog, type ThemePreference, usePreferences, useTheme } from '@quickcut/ui';
import { triggerTrimlyHaptic } from '../animations/animationConfig';
import {
  FLOATING_MENU_LAYOUT,
  FLOATING_MENU_SECTIONS,
  type FloatingMenuItemKey
} from './customerMenuConfig';
import {
  DRAWER_THEMES,
  type DrawerActiveBookingInfo,
  type DrawerWalletSummary,
  FloatingActiveBookingCard,
  FloatingQuickPreferenceSheet,
  FloatingQuickShortcuts,
  FloatingWalletCard
} from './FloatingDrawerExtras';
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
  walletSummary?: DrawerWalletSummary;
  hasActiveQueue?: boolean;
  upcomingCount?: number;
  favouriteCount?: number;
  activeBooking?: DrawerActiveBookingInfo | null;
  language: Language;
  animationsActive: boolean;
  hapticsEnabled: boolean;
  onClose: () => void;
  onSelectItem: (key: FloatingMenuItemKey) => void;
  onViewProfile: () => void;
  onLogout: () => void | Promise<void>;
}

/**
 * Upgraded Trimly Customer Floating Side Drawer:
 *  - Fixed Header (logo, theme toggle, close) + Profile Card
 *  - Scrollable Content (Mini Wallet, Quick Shortcuts, Active Booking, Collapsible Sections)
 *  - Fixed Footer (Logout + live version)
 *  - Theme-aware Light (#FAF8F4/#FFFFFF) & Dark (#1C1512/#2B1D18) palettes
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
  walletSummary,
  hasActiveQueue = false,
  upcomingCount = 0,
  favouriteCount = 0,
  activeBooking = null,
  language,
  animationsActive,
  hapticsEnabled,
  onClose,
  onSelectItem,
  onViewProfile,
  onLogout
}: FloatingSideMenuProps) {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { display, change } = usePreferences();
  const palette = theme.mode === 'dark' ? DRAWER_THEMES.dark : DRAWER_THEMES.light;
  const navLockRef = useRef(false);

  // My Activity expanded by default; Wallet & Preferences collapsible (persists during session)
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({
    activity: true,
    wallet: false,
    preferences: false
  });
  const [prefSheet, setPrefSheet] = useState<'appearance' | 'language' | null>(null);

  if (!visible) return null;

  const handleSelect = (key: FloatingMenuItemKey) => {
    if (key === 'appearance') {
      setPrefSheet('appearance');
      return;
    }
    if (key === 'language') {
      setPrefSheet('language');
      return;
    }
    if (navLockRef.current) return;
    navLockRef.current = true;
    setTimeout(() => {
      navLockRef.current = false;
    }, 320);
    onSelectItem(key);
  };

  const handleToggleTheme = () => {
    triggerTrimlyHaptic('light', hapticsEnabled);
    const next: ThemePreference = theme.mode === 'dark' ? 'light' : 'dark';
    change({ themePreference: next });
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
              backgroundColor: palette.drawerBg,
              borderColor: palette.border,
              top: Math.max(insets.top, 8) + FLOATING_MENU_LAYOUT.outerMargin,
              bottom: Math.max(insets.bottom, 8) + FLOATING_MENU_LAYOUT.outerMargin,
              left: FLOATING_MENU_LAYOUT.outerMargin,
              transform: [{ translateX }, { scale }]
            }
          ]}
        >
          {/* Fixed Brand Header + Compact Profile Card */}
          <FloatingMenuHeader
            customerName={customerName}
            customerCode={customerCode}
            photoUri={photoUri}
            language={language}
            hapticsEnabled={hapticsEnabled}
            palette={palette}
            onPressToggleTheme={handleToggleTheme}
            onPressClose={onClose}
            onPressViewProfile={() => {
              onClose();
              onViewProfile();
            }}
          />

          {/* Scrollable Body */}
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            {walletSummary ? (
              <FloatingWalletCard
                wallet={walletSummary}
                palette={palette}
                language={language}
                onPressWallet={() => handleSelect('wallet')}
              />
            ) : null}

            <FloatingQuickShortcuts
              palette={palette}
              language={language}
              hasActiveQueue={hasActiveQueue}
              upcomingCount={upcomingCount}
              favouriteCount={favouriteCount}
              onPressQueue={() => handleSelect('live_queue')}
              onPressBookings={() => handleSelect('bookings')}
              onPressFavourites={() => handleSelect('favourites')}
            />

            <FloatingActiveBookingCard
              booking={activeBooking}
              palette={palette}
              language={language}
              onPress={() => handleSelect(activeBooking?.kind === 'queue' ? 'live_queue' : 'bookings')}
            />

            {FLOATING_MENU_SECTIONS.map((section, idx) => {
              const startIndex = runningIndex;
              runningIndex += section.items.length;
              const isExpanded = Boolean(expandedMap[section.id]);
              return (
                <FloatingMenuSection
                  key={section.id}
                  section={section}
                  startIndex={startIndex}
                  activeKey={activeKey}
                  isOpen={isOpen}
                  expanded={isExpanded}
                  onToggleExpand={() =>
                    setExpandedMap(prev => ({ ...prev, [section.id]: !prev[section.id] }))
                  }
                  badges={badges}
                  language={language}
                  animationsActive={animationsActive}
                  hapticsEnabled={hapticsEnabled}
                  palette={palette}
                  showTopDivider={idx > 0}
                  onSelectItem={handleSelect}
                />
              );
            })}
          </ScrollView>

          {/* Fixed Footer */}
          <View style={[styles.footer, { borderTopColor: palette.divider, backgroundColor: palette.drawerBg }]}>
            <TouchableOpacity
              onPress={handleLogoutPress}
              activeOpacity={0.82}
              style={[
                styles.logoutBtn,
                { backgroundColor: palette.cardBg, borderColor: palette.border }
              ]}
              accessibilityRole="button"
              accessibilityLabel="Log out of Trimly"
            >
              <Ionicons name="log-out-outline" size={18} color={palette.gold} />
              <AppText variant="body" weight="700" style={{ color: palette.textPrimary }}>
                {language === 'ta' ? 'வெளியேறு' : 'Logout'}
              </AppText>
            </TouchableOpacity>
            <AppText variant="micro" align="center" style={{ color: palette.textSecondary }}>
              Trimly {versionLabel}
            </AppText>
          </View>
        </Animated.View>

        <FloatingQuickPreferenceSheet
          mode={prefSheet}
          themePreference={display.themePreference}
          language={language}
          onClose={() => setPrefSheet(null)}
          onSelectTheme={next => change({ themePreference: next })}
          onSelectLanguage={next => change({ language: next })}
        />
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
    borderRadius: FLOATING_MENU_LAYOUT.borderRadius,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.32,
    shadowRadius: 22,
    elevation: 16
  },
  scrollContent: {
    paddingBottom: 20,
    gap: 2
  },
  footer: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1
  }
});
