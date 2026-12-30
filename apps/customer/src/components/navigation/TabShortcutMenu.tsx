import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Language } from '@quickcut/shared';
import { AppText, type IoniconName, useTheme } from '@quickcut/ui';
import type { CustomerTabKey } from '../../constants/customer';

export interface TabShortcutAction {
  key: string;
  labelEn: string;
  labelTa: string;
  icon: IoniconName;
  onPress: () => void;
}

export interface TabShortcutMenuProps {
  visible: boolean;
  tabKey: CustomerTabKey | null;
  shortcuts: readonly TabShortcutAction[];
  anchorBottomOffset: number;
  language: Language;
  animationsEnabled?: boolean;
  onClose: () => void;
}

const TAB_TITLES: Record<CustomerTabKey, { en: string; ta: string }> = {
  home: { en: 'Home Shortcuts', ta: 'முகப்பு குறுக்குவழிகள்' },
  live_queue: { en: 'Queue Shortcuts', ta: 'வரிசை குறுக்குவழிகள்' },
  history: { en: 'History Shortcuts', ta: 'வரலாறு குறுக்குவழிகள்' },
  profile: { en: 'Profile Shortcuts', ta: 'சுயவிவர குறுக்குவழிகள்' }
};

/**
 * 08 — Hold for Shortcuts floating contextual menu.
 * Opens above the tab bar with scale (0.90 -> 1), fade, and staggered item entrance.
 */
export function TabShortcutMenu({
  visible,
  tabKey,
  shortcuts,
  anchorBottomOffset,
  language,
  animationsEnabled = true,
  onClose
}: TabShortcutMenuProps) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';
  const scale = useRef(new Animated.Value(0.9)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(12)).current;

  useEffect(() => {
    if (!visible) return;
    if (!animationsEnabled) {
      scale.setValue(1);
      opacity.setValue(1);
      translateY.setValue(0);
      return;
    }
    scale.setValue(0.9);
    opacity.setValue(0);
    translateY.setValue(12);
    Animated.parallel([
      Animated.timing(scale, {
        toValue: 1,
        duration: 210,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 190,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 210,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true
      })
    ]).start();
  }, [visible, animationsEnabled, scale, opacity, translateY]);

  if (!visible || !tabKey || shortcuts.length === 0) return null;

  const menuBg = isDark ? '#211B18' : '#FAF7F2';
  const menuBorder = isDark ? '#49372C' : '#D9BE87';
  const iconColor = isDark ? '#E4BA68' : '#3B2118';
  const textColor = isDark ? '#FFF8EF' : '#211A17';
  const dividerColor = isDark ? '#352A23' : '#EAE2D6';

  const alignStyle =
    tabKey === 'home'
      ? { left: 16 }
      : tabKey === 'profile'
        ? { right: 16 }
        : { alignSelf: 'center' as const };

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Close shortcut menu"
      >
        <Animated.View
          style={[
            styles.menuCard,
            alignStyle,
            {
              bottom: anchorBottomOffset + 12,
              backgroundColor: menuBg,
              borderColor: menuBorder,
              opacity,
              transform: [{ translateY }, { scale }]
            },
            theme.shadows.lg
          ]}
        >
          <View style={[styles.headerRow, { borderBottomColor: dividerColor }]}>
            <AppText variant="micro" weight="800" style={{ color: iconColor, letterSpacing: 0.5 }}>
              {(language === 'ta' ? TAB_TITLES[tabKey].ta : TAB_TITLES[tabKey].en).toUpperCase()}
            </AppText>
            <TouchableOpacity onPress={onClose} hitSlop={8} accessibilityLabel="Close shortcuts">
              <Ionicons name="close" size={16} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.listScroll} bounces={false}>
            {shortcuts.map((item, idx) => (
              <TouchableOpacity
                key={item.key}
                activeOpacity={0.78}
                onPress={() => {
                  onClose();
                  item.onPress();
                }}
                accessibilityRole="menuitem"
                accessibilityLabel={language === 'ta' ? item.labelTa : item.labelEn}
                style={[
                  styles.itemRow,
                  idx < shortcuts.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: dividerColor
                  }
                ]}
              >
                <Ionicons name={item.icon} size={18} color={iconColor} />
                <AppText
                  variant="body"
                  weight="600"
                  style={[styles.itemLabel, { color: textColor }]}
                >
                  {language === 'ta' ? item.labelTa : item.labelEn}
                </AppText>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 16, 15, 0.48)',
    justifyContent: 'flex-end'
  },
  menuCard: {
    position: 'absolute',
    width: 244,
    maxWidth: '88%',
    maxHeight: '58%',
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden'
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  listScroll: {
    flexGrow: 0
  },
  itemRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14
  },
  itemLabel: {
    flex: 1,
    fontSize: 14
  }
});
