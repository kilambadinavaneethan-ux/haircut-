import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Platform,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Vibration,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Language } from '@quickcut/shared';
import { AppText, useTheme, useResponsiveLayout } from '@quickcut/ui';
import { customerHomeT, SEARCH_PLACEHOLDERS, TRIMLY_COLORS } from '../../constants/homeRedesign';
import { formatUnreadBadge } from '../../utils/notificationCenter';
import { CustomerAvatar } from '../CustomerAvatar';
import { AnimatedHamburgerButton } from '../navigation';

interface CustomerHomeHeaderProps {
  part: 'identity' | 'search';
  area: string;
  cityDistrict: string;
  initials: string;
  customerName?: string;
  photoUri?: string | null;
  hasActiveNotification?: boolean;
  unreadNotificationCount?: number;
  newNotificationTick?: number;
  searchQuery: string;
  activeFilterCount: number;
  language?: Language;
  onBack?: () => void;
  isMenuOpen?: boolean;
  menuAnimationsActive?: boolean;
  menuHapticsEnabled?: boolean;
  onPressMenu?: () => void;
  onPressLocation: () => void;
  onPressNotifications: () => void;
  onPressProfile: () => void;
  onChangeSearchQuery: (val: string) => void;
  onOpenFilters: () => void;
  onOpenMapView: () => void;
}

// Keep one persistent search field while the identity row scrolls out of view.
export function CustomerHomeHeader(props: CustomerHomeHeaderProps) {
  return props.part === 'identity' ? <Identity {...props} /> : <Search {...props} />;
}

function Identity({
  area,
  cityDistrict,
  initials,
  customerName,
  photoUri,
  hasActiveNotification = false,
  unreadNotificationCount = 0,
  newNotificationTick = 0,
  language = 'en',
  onBack,
  isMenuOpen = false,
  menuAnimationsActive = true,
  menuHapticsEnabled = true,
  onPressMenu,
  onPressLocation,
  onPressNotifications,
  onPressProfile
}: CustomerHomeHeaderProps) {
  const { gutter, compact, fontScale } = useResponsiveLayout();
  const ta = language === 'ta';
  const [hour, setHour] = useState(() => new Date().getHours());
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    function schedule() {
      const now = new Date();
      setHour(now.getHours());
      const next = new Date(now);
      next.setHours(now.getHours() + 1, 0, 0, 0);
      timeout = setTimeout(schedule, next.getTime() - now.getTime());
    }
    schedule();
    return () => clearTimeout(timeout);
  }, []);
  const [greeting, subtext] = ta
    ? hour < 12
      ? ['காலை வணக்கம்', 'புதிய தோற்றத்திற்குத் தயாரா?']
      : hour < 17
        ? ['மதிய வணக்கம்', 'உங்களுக்கான ஸ்டைலைத் தேர்வு செய்யுங்கள்.']
        : ['மாலை வணக்கம்', 'உங்களுக்காகச் சிறிது நேரம் ஒதுக்கலாமா?']
    : hour < 12
      ? ['Good morning', 'Ready for a fresh look?']
      : hour < 17
        ? ['Good afternoon', 'Find your perfect style today.']
        : ['Good evening', 'Time for a little self-care?'];
  const name = customerName?.includes('@') ? undefined : customerName?.trim().split(/\s+/)[0];
  const entrance = useRef(new Animated.Value(menuAnimationsActive ? 0 : 1)).current;
  const bellRotate = useRef(new Animated.Value(0)).current;
  const lastBellTickRef = useRef(newNotificationTick);
  useEffect(() => {
    if (!menuAnimationsActive) {
      entrance.setValue(1);
      return;
    }
    const anim = Animated.timing(entrance, {
      toValue: 1,
      duration: 230,
      useNativeDriver: true,
      isInteraction: false
    });
    anim.start();
    return () => anim.stop();
  }, [entrance, menuAnimationsActive]);
  useEffect(() => {
    const shouldRing = newNotificationTick > lastBellTickRef.current;
    lastBellTickRef.current = newNotificationTick;
    bellRotate.setValue(0);
    if (!shouldRing || !menuAnimationsActive) return;
    const animation = Animated.sequence([
      Animated.timing(bellRotate, { toValue: 1, duration: 75, useNativeDriver: true }),
      Animated.timing(bellRotate, { toValue: -1, duration: 95, useNativeDriver: true }),
      Animated.timing(bellRotate, { toValue: 0.6, duration: 85, useNativeDriver: true }),
      Animated.timing(bellRotate, { toValue: 0, duration: 80, useNativeDriver: true })
    ]);
    animation.start();
    return () => animation.stop();
  }, [newNotificationTick, menuAnimationsActive, bellRotate]);

  const badgeText = formatUnreadBadge(unreadNotificationCount);
  const location = customerHomeT('choose_your_location', language);
  const notifications = ta ? 'அறிவிப்புகள்' : 'Notifications';
  return (
    <View style={{ paddingHorizontal: gutter, paddingTop: 4, gap: 6 }}>
      <View style={styles.topRow}>
        {onPressMenu ? (
          <AnimatedHamburgerButton
            isOpen={isMenuOpen}
            onPress={onPressMenu}
            animationsActive={menuAnimationsActive}
            hapticsEnabled={menuHapticsEnabled}
          />
        ) : null}
        <TouchableOpacity
          onPress={onPressLocation}
          style={styles.locationBtn}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={[location, area, cityDistrict].filter(Boolean).join(', ')}
        >
          <Ionicons name="location" size={compact ? 16 : 19} color={TRIMLY_COLORS.gold} />
          <View style={styles.locationTextCol}>
            <View style={styles.areaRow}>
              <AppText
                variant={compact ? 'body' : 'subheading'}
                weight="700"
                numberOfLines={compact || fontScale > 1.2 ? 2 : 1}
                style={{ color: TRIMLY_COLORS.white, flexShrink: 1 }}
              >
                {area || location}
              </AppText>
              <Ionicons name="chevron-down" size={15} color={TRIMLY_COLORS.gold} />
            </View>
            {cityDistrict ? (
              <AppText
                variant="micro"
                numberOfLines={compact || fontScale > 1.2 ? 2 : 1}
                style={styles.cityText}
              >
                {cityDistrict}
              </AppText>
            ) : null}
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => {
            if (menuHapticsEnabled && Platform.OS !== 'web') {
              try {
                Vibration.vibrate(8);
              } catch {
                /* No vibrator. */
              }
            }
            onPressNotifications();
          }}
          style={styles.hit}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={
            badgeText
              ? ta
                ? notifications + ', ' + badgeText + ' படிக்காதவை'
                : notifications + ', ' + badgeText + ' unread'
              : notifications
          }
        >
          <Animated.View
            style={[
              styles.bell,
              {
                transform: [
                  {
                    rotate: bellRotate.interpolate({
                      inputRange: [-1, 0, 1],
                      outputRange: ['-16deg', '0deg', '16deg']
                    })
                  }
                ]
              }
            ]}
          >
            <Ionicons name="notifications-outline" size={22} color={TRIMLY_COLORS.gold} />
          </Animated.View>
          {badgeText ? (
            <View style={styles.notifyBadge}>
              <AppText
                variant="micro"
                maxFontSizeMultiplier={1.4}
                weight="800"
                style={styles.notifyBadgeText}
              >
                {badgeText}
              </AppText>
            </View>
          ) : hasActiveNotification ? (
            <View style={styles.notifyDot} />
          ) : null}
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onPressProfile}
          activeOpacity={0.8}
          style={styles.hit}
          accessibilityRole="button"
          accessibilityLabel={ta ? 'சுயவிவரம்' : 'Profile'}
        >
          <CustomerAvatar name={customerName || initials} photoUri={photoUri} size="sm" />
        </TouchableOpacity>
      </View>
      <View style={styles.topRow}>
        <Animated.View
          style={{
            flex: 1,
            opacity: entrance,
            transform: [
              { translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [5, 0] }) }
            ]
          }}
        >
          <AppText variant="heading" weight="700" style={styles.greeting}>
            {greeting}
            {name ? ', ' + name : ''}
          </AppText>
          <AppText variant="caption" style={styles.subtitle}>
            {subtext}
          </AppText>
        </Animated.View>
        {__DEV__ && onBack ? (
          <TouchableOpacity accessibilityRole="button" onPress={onBack} style={styles.devLink}>
            <AppText variant="micro" weight="600" align="center" style={styles.subtitle}>
              {ta ? '← செயலிகள்' : '← All apps'}
            </AppText>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const TAMIL_QUERIES = [
  'முடி வெட்டு',
  'தாடி திருத்தம்',
  'முகப் பராமரிப்பு',
  'மணப்பெண் அலங்காரம்',
  'அருகில் சலூன்',
  'ஸ்டைலிஸ்ட் தேடு'
] as const;

function Search({
  language = 'en',
  searchQuery,
  activeFilterCount,
  onChangeSearchQuery,
  onOpenFilters,
  onOpenMapView,
  menuAnimationsActive = true,
  isMenuOpen
}: CustomerHomeHeaderProps) {
  const theme = useTheme();
  const { gutter, fontScale } = useResponsiveLayout();
  const [focused, setFocused] = useState(false);
  const [front, setFront] = useState(AppState.currentState === 'active');
  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  const fade = useRef(new Animated.Value(1)).current;
  const tamil = language === 'ta';
  const hints = tamil ? TAMIL_QUERIES : SEARCH_PLACEHOLDERS;
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => setFront(state === 'active'));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (
      searchQuery ||
      focused ||
      isMenuOpen ||
      !menuAnimationsActive ||
      !front ||
      fontScale > 1.4
    ) {
      fade.setValue(1);
      return;
    }
    const timer = setInterval(() => {
      setPlaceholderIdx(prev => (prev + 1) % hints.length);
      fade.setValue(0);
      Animated.timing(fade, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
        isInteraction: false
      }).start();
    }, 4300);
    return () => {
      clearInterval(timer);
      fade.stopAnimation();
    };
  }, [searchQuery, focused, front, isMenuOpen, menuAnimationsActive, fade, hints, fontScale]);
  const search = tamil ? 'தேடு' : 'Search';
  const filter = tamil ? 'வடிகட்டிகள்' : 'Filters';
  const searchBackground = theme.mode === 'dark' ? '#2B221E' : theme.colors.surface;
  const mapBackground = theme.mode === 'dark' ? '#241914' : TRIMLY_COLORS.white;
  const icon = theme.mode === 'dark' ? TRIMLY_COLORS.gold : TRIMLY_COLORS.darkBrown;
  return (
    <View style={[styles.searchRow, { paddingHorizontal: gutter }]}>
      <View
        style={[styles.searchInputWrap, theme.shadows.sm, { backgroundColor: searchBackground }]}
      >
        <Ionicons name="search" size={19} color={theme.colors.textSecondary} />
        <Animated.View style={{ flex: 1, opacity: focused || searchQuery ? 1 : fade }}>
          <TextInput
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            accessibilityLabel={
              tamil ? 'சலூன், சேவை அல்லது ஸ்டைலிஸ்ட் தேடு' : 'Search salons, services or stylists'
            }
            value={searchQuery}
            onChangeText={onChangeSearchQuery}
            placeholder={focused || fontScale > 1.4 ? search : hints[placeholderIdx % hints.length]}
            placeholderTextColor={theme.colors.placeholder}
            style={[styles.searchInput, { color: theme.colors.text }]}
            returnKeyType="search"
            autoCorrect={false}
          />
        </Animated.View>
        {searchQuery.length > 0 ? (
          <TouchableOpacity
            style={styles.hit}
            accessibilityRole="button"
            accessibilityLabel={tamil ? 'தேடலை அழி' : 'Clear search'}
            onPress={() => onChangeSearchQuery('')}
          >
            <Ionicons name="close-circle" size={19} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          onPress={onOpenFilters}
          style={styles.hit}
          accessibilityRole="button"
          accessibilityLabel={activeFilterCount ? filter + ', ' + activeFilterCount : filter}
        >
          <Ionicons name="options-outline" size={21} color={icon} />
          {activeFilterCount > 0 ? (
            <View style={styles.notifyBadge}>
              <AppText
                variant="micro"
                weight="800"
                maxFontSizeMultiplier={1.4}
                style={styles.notifyBadgeText}
              >
                {activeFilterCount}
              </AppText>
            </View>
          ) : null}
        </TouchableOpacity>
      </View>
      <TouchableOpacity
        onPress={onOpenMapView}
        style={[styles.hit, styles.mapButton, theme.shadows.sm, { backgroundColor: mapBackground }]}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={customerHomeT('map_view', language)}
      >
        <Ionicons name="map-outline" size={21} color={icon} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  devLink: { minWidth: 48, minHeight: 48, maxWidth: '30%', justifyContent: 'center' },
  hit: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  bell: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,.09)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  locationBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  locationTextCol: { flex: 1, minWidth: 0 },
  areaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  cityText: { color: '#F6E6D7', marginTop: 1 },
  greeting: { color: TRIMLY_COLORS.white },
  subtitle: { color: '#FFF0DB' },
  notifyDot: {
    position: 'absolute',
    top: 8,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: TRIMLY_COLORS.gold
  },
  notifyBadge: {
    position: 'absolute',
    top: 1,
    right: 0,
    minWidth: 17,
    minHeight: 17,
    borderRadius: 12,
    backgroundColor: TRIMLY_COLORS.gold,
    borderWidth: 1,
    borderColor: TRIMLY_COLORS.darkBrown,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3
  },
  notifyBadgeText: { color: TRIMLY_COLORS.darkBrownDeep, fontSize: 10, lineHeight: 12 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  searchInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 32,
    paddingLeft: 15,
    paddingRight: 2,
    minHeight: 48
  },
  searchInput: { minHeight: 48, fontSize: 14, paddingLeft: 8, paddingVertical: 4 },
  mapButton: { borderRadius: 24 }
});
