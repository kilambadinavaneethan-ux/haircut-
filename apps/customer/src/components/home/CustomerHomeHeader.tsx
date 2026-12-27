import React, { useEffect, useState } from 'react';
import { StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { Language } from '@quickcut/shared';
import { AppText, useTheme } from '@quickcut/ui';
import { customerHomeT, SEARCH_PLACEHOLDERS, TRIMLY_COLORS } from '../../constants/homeRedesign';
import { CustomerAvatar } from '../CustomerAvatar';
import { AnimatedHamburgerButton } from '../navigation';

interface CustomerHomeHeaderProps {
  area: string;
  cityDistrict: string;
  initials: string;
  customerName?: string;
  photoUri?: string | null;
  hasActiveNotification?: boolean;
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

export function CustomerHomeHeader({
  area,
  cityDistrict,
  initials,
  customerName,
  photoUri,
  hasActiveNotification = false,
  searchQuery,
  activeFilterCount,
  language = 'en',
  onBack,
  isMenuOpen = false,
  menuAnimationsActive = true,
  menuHapticsEnabled = true,
  onPressMenu,
  onPressLocation,
  onPressNotifications,
  onPressProfile,
  onChangeSearchQuery,
  onOpenFilters,
  onOpenMapView
}: CustomerHomeHeaderProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [placeholderIdx, setPlaceholderIdx] = useState(0);

  useEffect(() => {
    if (searchQuery.trim().length > 0) return;
    const timer = setInterval(() => {
      setPlaceholderIdx(prev => (prev + 1) % SEARCH_PLACEHOLDERS.length);
    }, 3200);
    return () => clearInterval(timer);
  }, [searchQuery]);

  const currentPlaceholder = SEARCH_PLACEHOLDERS[placeholderIdx] ?? SEARCH_PLACEHOLDERS[0];

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: Math.max(insets.top, 10) + 6,
          backgroundColor: theme.mode === 'dark' ? '#241914' : TRIMLY_COLORS.darkBrown
        }
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.leftRow}>
          {onPressMenu ? (
            <AnimatedHamburgerButton
              isOpen={isMenuOpen}
              onPress={onPressMenu}
              animationsActive={menuAnimationsActive}
              hapticsEnabled={menuHapticsEnabled}
            />
          ) : null}

          {onBack ? (
            <TouchableOpacity
              onPress={onBack}
              style={styles.backBtn}
              hitSlop={8}
              accessibilityLabel="Back to Trimly Apps"
            >
              <Ionicons name="arrow-back" size={18} color={TRIMLY_COLORS.gold} />
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            onPress={onPressLocation}
            style={styles.locationBtn}
            activeOpacity={0.8}
            accessibilityLabel={customerHomeT('choose_your_location', language)}
          >
            <View style={styles.pinCircle}>
              <Ionicons name="location" size={16} color={TRIMLY_COLORS.gold} />
            </View>
            <View style={styles.locationTextCol}>
              <View style={styles.areaRow}>
                <AppText
                  variant="subheading"
                  weight="800"
                  numberOfLines={1}
                  style={{ color: TRIMLY_COLORS.white }}
                >
                  {area || 'Choose Location'}
                </AppText>
                <Ionicons name="chevron-down" size={15} color={TRIMLY_COLORS.gold} />
              </View>
              {cityDistrict ? (
                <AppText
                  variant="micro"
                  numberOfLines={1}
                  style={[styles.cityText, { color: '#DCCCB8' }]}
                >
                  {cityDistrict}
                </AppText>
              ) : null}
            </View>
          </TouchableOpacity>
        </View>

        <View style={styles.rightRow}>
          <TouchableOpacity
            onPress={onPressNotifications}
            style={styles.iconBtn}
            activeOpacity={0.8}
            accessibilityLabel="Notifications"
          >
            <Ionicons name="notifications-outline" size={20} color={TRIMLY_COLORS.white} />
            {hasActiveNotification ? <View style={styles.notifyDot} /> : null}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={onPressProfile}
            activeOpacity={0.8}
            accessibilityLabel="Profile"
          >
            <CustomerAvatar name={customerName || initials} photoUri={photoUri} size="sm" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Rounded search bar + filter + Map View */}
      <View style={styles.searchRow}>
        <View
          style={[
            styles.searchInputWrap,
            {
              backgroundColor: theme.mode === 'dark' ? '#2B221E' : TRIMLY_COLORS.white,
              borderColor: theme.mode === 'dark' ? '#49372C' : 'transparent',
              borderWidth: theme.mode === 'dark' ? 1 : 0
            }
          ]}
        >
          <Ionicons name="search" size={18} color={theme.colors.textSecondary} />
          <TextInput
            value={searchQuery}
            onChangeText={onChangeSearchQuery}
            placeholder={currentPlaceholder}
            placeholderTextColor={theme.colors.placeholder}
            style={[styles.searchInput, { color: theme.colors.text }]}
            returnKeyType="search"
            autoCorrect={false}
          />
          {searchQuery.length > 0 ? (
            <TouchableOpacity onPress={() => onChangeSearchQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            onPress={onOpenFilters}
            style={[
              styles.filterIconBtn,
              {
                backgroundColor: theme.mode === 'dark' ? '#332721' : TRIMLY_COLORS.cream,
                borderColor: theme.mode === 'dark' ? '#49372C' : 'transparent',
                borderWidth: theme.mode === 'dark' ? 1 : 0
              }
            ]}
            hitSlop={6}
            accessibilityLabel="Filters"
          >
            <Ionicons
              name="options-outline"
              size={18}
              color={theme.mode === 'dark' ? '#E4BA68' : TRIMLY_COLORS.darkBrown}
            />
            {activeFilterCount > 0 ? (
              <View
                style={[
                  styles.filterBadge,
                  {
                    backgroundColor:
                      theme.mode === 'dark' ? '#E4BA68' : TRIMLY_COLORS.darkBrown
                  }
                ]}
              >
                <AppText
                  variant="micro"
                  weight="800"
                  style={{ color: theme.mode === 'dark' ? '#21130D' : TRIMLY_COLORS.white }}
                >
                  {activeFilterCount}
                </AppText>
              </View>
            ) : null}
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          onPress={onOpenMapView}
          style={styles.mapToggleBtn}
          activeOpacity={0.85}
          accessibilityLabel={customerHomeT('map_view', language)}
        >
          <MaterialIcons name="my-location" size={18} color={TRIMLY_COLORS.gold} />
          <AppText variant="micro" weight="700" style={{ color: TRIMLY_COLORS.white }}>
            {language === 'ta' ? 'வரைபடம்' : 'Map'}
          </AppText>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: TRIMLY_COLORS.darkBrown,
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
    gap: 12
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  leftRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: TRIMLY_COLORS.darkBrownDeep,
    alignItems: 'center',
    justifyContent: 'center'
  },
  locationBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  pinCircle: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: TRIMLY_COLORS.darkBrownCard,
    borderWidth: 1,
    borderColor: TRIMLY_COLORS.goldBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  locationTextCol: {
    flex: 1
  },
  areaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  cityText: {
    marginTop: 1
  },
  rightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: TRIMLY_COLORS.darkBrownCard,
    borderWidth: 1,
    borderColor: 'rgba(201, 169, 104, 0.28)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  notifyDot: {
    position: 'absolute',
    top: 8,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: TRIMLY_COLORS.gold
  },
  avatarBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: TRIMLY_COLORS.gold,
    borderWidth: 2,
    borderColor: '#F3DFB4',
    alignItems: 'center',
    justifyContent: 'center'
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  searchInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: TRIMLY_COLORS.white,
    borderRadius: 14,
    paddingHorizontal: 12,
    minHeight: 46
  },
  searchInput: {
    flex: 1,
    color: TRIMLY_COLORS.textPrimary,
    fontSize: 14,
    paddingVertical: 0
  },
  filterIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: TRIMLY_COLORS.cream,
    alignItems: 'center',
    justifyContent: 'center'
  },
  filterBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: TRIMLY_COLORS.darkBrown,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3
  },
  mapToggleBtn: {
    minHeight: 46,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: TRIMLY_COLORS.darkBrownCard,
    borderWidth: 1,
    borderColor: TRIMLY_COLORS.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2
  }
});
