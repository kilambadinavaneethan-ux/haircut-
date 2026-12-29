import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Location from 'expo-location';
import { AppText, useTheme } from '@quickcut/ui';
import { MANUAL_LOCATIONS } from '../../constants/customer';
import {
  searchLocationsByQuery,
  type SavedDiscoveryLocation
} from '../../services/customerDiscoveryLocationService';
import type { ShopWithQueueInfo } from '../../utils/geo';
import { CustomerAvatar } from '../CustomerAvatar';

interface Props {
  query: string;
  onQuery: (value: string) => void;
  onChoose: (location: SavedDiscoveryLocation) => void;
  onSalon: (id: string) => void;
  results: ShopWithQueueInfo[];
  shops: ShopWithQueueInfo[];
  recent: readonly SavedDiscoveryLocation[];
  onBack: () => void;
  onProfile: () => void;
  name?: string;
  photo?: string | null;
  onPhotoError?: () => void;
  searchRequest: number;
}

export function MapSearch(p: Props) {
  const input = useRef<React.ElementRef<typeof TextInput>>(null);
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  const [focused, setFocused] = useState(false);
  const [places, setPlaces] = useState<SavedDiscoveryLocation[]>([]);
  const term = p.query.trim();
  useEffect(() => {
    if (p.searchRequest) input.current?.focus();
  }, [p.searchRequest]);
  useEffect(() => {
    setPlaces([]);
    if (!focused || term.length < 2) return;
    let ignore = false;
    const timer = setTimeout(() => {
      searchLocationsByQuery(Location, term, p.shops)
        .then(hits => {
          if (!ignore) setPlaces(hits);
        })
        .catch(() => {});
    }, 400);
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [focused, term, p.shops]);
  const presets = MANUAL_LOCATIONS.filter(v =>
    v.label.toLowerCase().includes(term.toLowerCase())
  ).map(({ label, latitude, longitude }): SavedDiscoveryLocation => ({
    area: label,
    latitude,
    longitude,
    cityDistrict: 'India',
    fullAddress: label,
    source: 'manual',
    updatedAt: Date.now()
  }));
  const suggestions = [
    ...p.recent.filter(s => s.area.toLowerCase().includes(term.toLowerCase())),
    ...presets,
    ...places
  ];
  function done() {
    input.current?.blur();
    Keyboard.dismiss();
    setFocused(false);
  }
  const surface = { backgroundColor: colors.mapControls };
  return (
    <View style={{ zIndex: 10 }}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => (focused ? done() : p.onBack())}
          style={[styles.button, surface]}
        >
          <Ionicons name="arrow-back" color={colors.text} size={21} />
        </Pressable>
        <View style={[styles.field, surface]}>
          <Ionicons name="search" color={colors.textMuted} size={19} />
          <TextInput
            ref={input}
            style={{ flex: 1, color: colors.text, fontSize: 14, paddingVertical: 0 }}
            value={p.query}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onSubmitEditing={done}
            placeholder="Search salons, services or stylists"
            accessibilityLabel="Search salons, services, stylists or cities"
            placeholderTextColor={colors.textMuted}
            autoCorrect={false}
            returnKeyType="search"
            onChangeText={p.onQuery}
          />
          {!!p.query && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={10}
              onPress={() => p.onQuery('')}
            >
              <Ionicons name="close-circle" color={colors.textMuted} size={20} />
            </Pressable>
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Profile"
          onPress={() => {
            done();
            p.onProfile();
          }}
          style={[styles.button, surface]}
        >
          <CustomerAvatar
            name={p.name}
            photoUri={p.photo}
            onImageError={p.onPhotoError}
            size="sm"
          />
        </Pressable>
      </View>
      {focused && (
        <ScrollView
          keyboardShouldPersistTaps="always"
          style={[styles.dropdown, surface, { maxHeight: Math.max(112, height * 0.32) }]}
        >
          {term.length > 0 &&
            p.results.slice(0, 3).map(shop => (
              <Pressable
                key={shop.id}
                style={styles.item}
                onPress={() => {
                  done();
                  p.onSalon(shop.id);
                }}
              >
                <Ionicons name="cut" color={colors.text} size={18} />
                <AppText numberOfLines={1} style={{ flex: 1 }}>
                  {shop.name}
                </AppText>
              </Pressable>
            ))}
          {suggestions.slice(0, 9).map((loc, i) => (
            <Pressable
              key={loc.latitude + '-' + i}
              style={styles.item}
              onPress={() => {
                done();
                p.onChoose(loc);
              }}
            >
              <Ionicons name="location-outline" color={colors.text} size={18} />
              <AppText numberOfLines={1} style={{ flex: 1 }}>
                {loc.area} · {loc.cityDistrict}
              </AppText>
            </Pressable>
          ))}
          <Pressable style={styles.item} onPress={done}>
            <AppText style={{ fontWeight: '700' }}>Show {p.results.length} local results</AppText>
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowOpacity: 0.14,
    shadowRadius: 8
  },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 12,
    gap: 6,
    elevation: 4,
    shadowOpacity: 0.14,
    shadowRadius: 8
  },
  dropdown: {
    marginTop: 6,
    borderRadius: 20,
    elevation: 10,
    shadowOpacity: 0.15,
    shadowRadius: 12
  },
  item: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    minHeight: 46,
    paddingHorizontal: 16
  }
});
