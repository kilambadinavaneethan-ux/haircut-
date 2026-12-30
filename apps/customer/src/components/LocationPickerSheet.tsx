import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Language } from '@quickcut/shared';
import { AppText, useTheme } from '@quickcut/ui';
import { MANUAL_LOCATIONS } from '../constants/customer';
import { customerHomeT, TRIMLY_COLORS } from '../constants/homeRedesign';
import { TrimlyButtonLoader, TrimlyLoader } from './loading';
import {
  type SavedDiscoveryLocation,
  searchLocationsByQuery
} from '../services/customerDiscoveryLocationService';
import type { ShopWithQueueInfo } from '../utils/geo';

interface LocationPickerSheetProps {
  visible: boolean;
  language?: Language;
  currentLocation: SavedDiscoveryLocation | null;
  recentLocations: readonly SavedDiscoveryLocation[];
  shops: readonly ShopWithQueueInfo[];
  locatingCurrent?: boolean;
  onClose: () => void;
  onUseCurrentLocation: () => void;
  onSelectLocation: (loc: SavedDiscoveryLocation) => void;
  onSelectOnMap?: () => void;
  onClearRecent: () => void;
}

export function LocationPickerSheet({
  visible,
  language = 'en',
  currentLocation,
  recentLocations,
  shops,
  locatingCurrent = false,
  onClose,
  onUseCurrentLocation,
  onSelectLocation,
  onSelectOnMap,
  onClearRecent
}: LocationPickerSheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SavedDiscoveryLocation[]>([]);

  useEffect(() => {
    if (!visible) {
      setQuery('');
      setResults([]);
      setSearching(false);
    }
  }, [visible]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      void searchLocationsByQuery(Location, trimmed, shops)
        .then(found => {
          if (!cancelled) setResults(found);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 260);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, shops]);

  const filteredPresets = query.trim()
    ? MANUAL_LOCATIONS.filter(p => p.label.toLowerCase().includes(query.trim().toLowerCase()))
    : MANUAL_LOCATIONS;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <TouchableOpacity style={styles.backdropDismiss} activeOpacity={1} onPress={onClose} />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.kavWrap}
        >
          <View
            accessibilityViewIsModal
            style={[
              styles.sheet,
              {
                backgroundColor: theme.colors.background,
                paddingBottom: Math.max(insets.bottom, 16) + 8
              }
            ]}
          >
            <View style={[styles.handle, { backgroundColor: theme.colors.borderStrong }]} />
            <View style={styles.headerRow}>
              <AppText variant="heading" weight="800" style={{ color: theme.colors.text }}>
                {customerHomeT('choose_your_location', language)}
              </AppText>
              <TouchableOpacity
                onPress={onClose}
                style={[
                  styles.closeBtn,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
                ]}
                activeOpacity={0.7}
              >
                <Ionicons name="close" size={20} color={theme.colors.text} />
              </TouchableOpacity>
            </View>

            <View
              style={[
                styles.searchBox,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
              ]}
            >
              <Ionicons name="search" size={18} color={theme.colors.textSecondary} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search area, city, district, or PIN code"
                placeholderTextColor={theme.colors.textMuted}
                style={[styles.searchInput, { color: theme.colors.text }]}
                returnKeyType="search"
                autoCorrect={false}
              />
              {query.length > 0 ? (
                <TouchableOpacity onPress={() => setQuery('')} hitSlop={8}>
                  <Ionicons name="close-circle" size={18} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              ) : null}
            </View>

            <View
              style={[
                styles.quickActions,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
              ]}
            >
              <TouchableOpacity
                style={styles.actionRow}
                onPress={onUseCurrentLocation}
                disabled={locatingCurrent}
                activeOpacity={0.8}
              >
                <View style={[styles.actionIconWrap, { backgroundColor: theme.colors.accentSoft }]}>
                  {locatingCurrent ? (
                    <TrimlyButtonLoader size={18} color={theme.colors.ink} />
                  ) : (
                    <Ionicons name="locate" size={18} color={theme.colors.ink} />
                  )}
                </View>
                <View style={styles.actionTextWrap}>
                  <AppText variant="body" weight="700" style={{ color: theme.colors.ink }}>
                    {customerHomeT('use_current_location', language)}
                  </AppText>
                  {currentLocation?.source === 'gps' ? (
                    <AppText
                      variant="caption"
                      style={{ color: theme.colors.textSecondary }}
                      numberOfLines={1}
                    >
                      {currentLocation.area}
                      {currentLocation.cityDistrict ? `, ${currentLocation.cityDistrict}` : ''}
                    </AppText>
                  ) : null}
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
              </TouchableOpacity>

              {onSelectOnMap ? (
                <TouchableOpacity
                  style={[
                    styles.actionRow,
                    styles.actionRowBorder,
                    { borderTopColor: theme.colors.border }
                  ]}
                  onPress={onSelectOnMap}
                  activeOpacity={0.8}
                >
                  <View
                    style={[styles.actionIconWrap, { backgroundColor: theme.colors.accentSoft }]}
                  >
                    <Ionicons name="map-outline" size={18} color={theme.colors.ink} />
                  </View>
                  <View style={styles.actionTextWrap}>
                    <AppText variant="body" weight="700" style={{ color: theme.colors.ink }}>
                      {customerHomeT('select_on_map', language)}
                    </AppText>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              ) : null}
            </View>

            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.scrollContent}
              automaticallyAdjustKeyboardInsets
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {searching ? (
                <View style={styles.searchingRow}>
                  <TrimlyLoader type="inline" context="location" size={24} showMessage={false} />
                  <AppText variant="caption" style={{ color: theme.colors.textSecondary }}>
                    Searching locations...
                  </AppText>
                </View>
              ) : null}

              {results.length > 0 ? (
                <View style={styles.section}>
                  <AppText
                    variant="caption"
                    weight="700"
                    style={{ color: theme.colors.textSecondary }}
                  >
                    SEARCH RESULTS
                  </AppText>
                  {results.map((item, idx) => (
                    <TouchableOpacity
                      key={`${item.area}-${item.latitude}-${idx}`}
                      style={[
                        styles.locationRow,
                        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
                      ]}
                      onPress={() => onSelectLocation(item)}
                      activeOpacity={0.75}
                    >
                      <Ionicons name="location-outline" size={18} color={theme.colors.ink} />
                      <View style={styles.locationTextCol}>
                        <AppText variant="body" weight="600" style={{ color: theme.colors.text }}>
                          {item.area}
                        </AppText>
                        <AppText
                          variant="caption"
                          style={{ color: theme.colors.textSecondary }}
                          numberOfLines={1}
                        >
                          {item.cityDistrict || item.fullAddress}
                        </AppText>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}

              {recentLocations.length > 0 && query.trim().length < 2 ? (
                <View style={styles.section}>
                  <View style={styles.sectionHeader}>
                    <AppText
                      variant="caption"
                      weight="700"
                      style={{ color: theme.colors.textSecondary }}
                    >
                      {customerHomeT('recent_locations', language).toUpperCase()}
                    </AppText>
                    <TouchableOpacity onPress={onClearRecent} hitSlop={8}>
                      <AppText variant="caption" weight="700" style={{ color: theme.colors.ink }}>
                        {customerHomeT('clear_recent', language)}
                      </AppText>
                    </TouchableOpacity>
                  </View>
                  {recentLocations.map((item, idx) => (
                    <TouchableOpacity
                      key={`recent-${item.area}-${idx}`}
                      style={[
                        styles.locationRow,
                        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
                      ]}
                      onPress={() =>
                        onSelectLocation({ ...item, source: 'manual', updatedAt: Date.now() })
                      }
                      activeOpacity={0.75}
                    >
                      <Ionicons name="time-outline" size={18} color={theme.colors.textSecondary} />
                      <View style={styles.locationTextCol}>
                        <AppText variant="body" weight="600" style={{ color: theme.colors.text }}>
                          {item.area}
                        </AppText>
                        {item.cityDistrict ? (
                          <AppText
                            variant="caption"
                            style={{ color: theme.colors.textSecondary }}
                            numberOfLines={1}
                          >
                            {item.cityDistrict}
                          </AppText>
                        ) : null}
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}

              {filteredPresets.length > 0 ? (
                <View style={styles.section}>
                  <AppText
                    variant="caption"
                    weight="700"
                    style={{ color: theme.colors.textSecondary }}
                  >
                    POPULAR CITIES
                  </AppText>
                  <View style={styles.presetWrap}>
                    {filteredPresets.map(preset => {
                      const [area, region] = preset.label.split(',').map(s => s.trim());
                      return (
                        <TouchableOpacity
                          key={preset.id}
                          style={[
                            styles.presetChip,
                            {
                              backgroundColor: theme.colors.surface,
                              borderColor: theme.colors.border
                            }
                          ]}
                          onPress={() =>
                            onSelectLocation({
                              area: area || preset.label,
                              cityDistrict: region || '',
                              fullAddress: preset.label,
                              latitude: preset.latitude,
                              longitude: preset.longitude,
                              source: 'manual',
                              updatedAt: Date.now()
                            })
                          }
                          activeOpacity={0.8}
                        >
                          <Ionicons name="business-outline" size={14} color={theme.colors.ink} />
                          <AppText
                            variant="caption"
                            weight="600"
                            style={{ color: theme.colors.text }}
                          >
                            {preset.label}
                          </AppText>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ) : null}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(33, 28, 24, 0.56)',
    justifyContent: 'flex-end'
  },
  backdropDismiss: {
    flex: 1
  },
  kavWrap: {
    width: '100%',
    flexShrink: 1,
    justifyContent: 'flex-end'
  },
  sheet: {
    backgroundColor: TRIMLY_COLORS.cream,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 24,
    maxHeight: '84%'
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D6CBBF',
    marginBottom: 12
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: TRIMLY_COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: TRIMLY_COLORS.border
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: TRIMLY_COLORS.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: TRIMLY_COLORS.border,
    paddingHorizontal: 12,
    height: 46,
    marginBottom: 12
  },
  searchInput: {
    flex: 1,
    color: TRIMLY_COLORS.textPrimary,
    fontSize: 14
  },
  quickActions: {
    backgroundColor: TRIMLY_COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: TRIMLY_COLORS.border,
    overflow: 'hidden',
    marginBottom: 14
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12
  },
  actionRowBorder: {
    borderTopWidth: 1,
    borderTopColor: TRIMLY_COLORS.border
  },
  actionIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: TRIMLY_COLORS.goldSoft,
    alignItems: 'center',
    justifyContent: 'center'
  },
  actionTextWrap: {
    flex: 1
  },
  scroll: {
    maxHeight: 340
  },
  scrollContent: {
    gap: 14,
    paddingBottom: 12
  },
  searchingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6
  },
  section: {
    gap: 8
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: TRIMLY_COLORS.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: TRIMLY_COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  locationTextCol: {
    flex: 1
  },
  presetWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  presetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: TRIMLY_COLORS.white,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: TRIMLY_COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 8
  }
});
