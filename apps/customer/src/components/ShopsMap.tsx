import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  StyleSheet,
  Text,
  View,
  useWindowDimensions
} from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE, Region } from 'react-native-maps';
import Ionicons from '@expo/vector-icons/Ionicons';
import { MAP_STYLE_DARK } from '../mapStyleDark';
import { theme } from '../theme';
import {
  Coordinates,
  ShopWithQueueInfo,
  hasValidCoordinates,
  isShopOpenNow
} from '../utils/geo';
import { ShopCard } from './ShopCard';

export type { ShopWithQueueInfo } from '../utils/geo';

// For Play Store / standalone builds, add your Google Maps API key in apps/customer/app.json
// under `expo.android.config.googleMaps.apiKey` (Expo Go works without an API key).

interface ShopsMapProps {
  mapRef: React.RefObject<MapView | null>;
  shops: ShopWithQueueInfo[];
  selectedShopId: string | null;
  userLocation: Coordinates | null;
  distancesMap: Record<string, number>;
  topPadding: number;
  bottomInset: number;
  onMapReady: () => void;
  onSelectShop: (shopId: string) => void;
  onPressDirections: (shop: ShopWithQueueInfo) => void;
  onPressJoinQueue: (shop: ShopWithQueueInfo) => void;
}

interface ShopMarkerProps {
  shop: ShopWithQueueInfo;
  isSelected: boolean;
  isDimmed: boolean;
  onPress: () => void;
}

const DEFAULT_FALLBACK_REGION: Region = {
  latitude: 20.5937,
  longitude: 78.9629,
  latitudeDelta: 18,
  longitudeDelta: 18
};

const CARD_GAP = 12;
const CAROUSEL_SIDE_PADDING = 16;

function ShopMarker({ shop, isSelected, isDimmed, onPress }: ShopMarkerProps) {
  const [tracksViewChanges, setTracksViewChanges] = useState(true);

  useEffect(() => {
    setTracksViewChanges(true);
    const timer = setTimeout(() => setTracksViewChanges(false), 250);
    return () => clearTimeout(timer);
  }, [isSelected, isDimmed]);

  if (!hasValidCoordinates(shop)) return null;

  return (
    <Marker
      coordinate={{ latitude: shop.latitude, longitude: shop.longitude }}
      onPress={onPress}
      anchor={{ x: 0.5, y: isSelected ? 0.94 : 0.5 }}
      zIndex={isSelected ? 20 : isDimmed ? 1 : 10}
      tracksViewChanges={tracksViewChanges}
    >
      <View
        style={[
          styles.markerWrap,
          isSelected && styles.markerWrapSelected,
          isDimmed && styles.markerDimmed
        ]}
      >
        <View style={[styles.markerCircle, isSelected && styles.markerCircleSelected]}>
          <Ionicons
            name="cut"
            size={isSelected ? 18 : 15}
            color={isSelected ? theme.accent : theme.textPrimary}
          />
        </View>
        {isSelected && <View style={styles.markerTail} />}
      </View>
    </Marker>
  );
}

function UserPositionMarker({ coordinate }: { coordinate: Coordinates }) {
  const [tracksViewChanges, setTracksViewChanges] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setTracksViewChanges(false), 250);
    return () => clearTimeout(timer);
  }, []);

  return (
    <Marker
      coordinate={coordinate}
      anchor={{ x: 0.5, y: 0.5 }}
      zIndex={30}
      tracksViewChanges={tracksViewChanges}
    >
      <View style={styles.userMarkerCircle}>
        <Ionicons name="person" size={14} color={theme.textPrimary} />
      </View>
    </Marker>
  );
}

export function ShopsMap({
  mapRef,
  shops,
  selectedShopId,
  userLocation,
  distancesMap,
  topPadding,
  bottomInset,
  onMapReady,
  onSelectShop,
  onPressDirections,
  onPressJoinQueue
}: ShopsMapProps) {
  const { width: screenWidth } = useWindowDimensions();
  const flatListRef = useRef<FlatList<ShopWithQueueInfo> | null>(null);
  const lastSwipedIdRef = useRef<string | null>(null);

  const cardWidth = Math.round(screenWidth * 0.85);
  const snapInterval = cardWidth + CARD_GAP;

  const mappableShops = useMemo(
    () => shops.filter((shop) => hasValidCoordinates(shop)),
    [shops]
  );

  const bottomBarOffset = Math.max(bottomInset, 10) + 74;
  const mapBottomPadding = mappableShops.length > 0 ? bottomBarOffset + 195 : bottomBarOffset + 20;

  const initialRegion = useMemo<Region>(() => {
    if (userLocation) {
      return {
        latitude: userLocation.latitude,
        longitude: userLocation.longitude,
        latitudeDelta: 0.03,
        longitudeDelta: 0.03
      };
    }
    const first = mappableShops[0];
    if (first && hasValidCoordinates(first)) {
      return {
        latitude: first.latitude,
        longitude: first.longitude,
        latitudeDelta: 0.06,
        longitudeDelta: 0.06
      };
    }
    return DEFAULT_FALLBACK_REGION;
  }, []);

  const animateToShop = (shop: ShopWithQueueInfo) => {
    if (!hasValidCoordinates(shop)) return;
    mapRef.current?.animateToRegion(
      {
        latitude: shop.latitude,
        longitude: shop.longitude,
        latitudeDelta: 0.025,
        longitudeDelta: 0.025
      },
      350
    );
  };

  useEffect(() => {
    if (!selectedShopId || mappableShops.length === 0) return;
    if (lastSwipedIdRef.current === selectedShopId) {
      lastSwipedIdRef.current = null;
      return;
    }
    const idx = mappableShops.findIndex((s) => s.id === selectedShopId);
    if (idx >= 0) {
      flatListRef.current?.scrollToIndex({
        index: idx,
        animated: true,
        viewPosition: 0
      });
    }
  }, [selectedShopId, mappableShops]);

  const handleMarkerPress = (shop: ShopWithQueueInfo, index: number) => {
    lastSwipedIdRef.current = shop.id;
    onSelectShop(shop.id);
    flatListRef.current?.scrollToIndex({
      index,
      animated: true,
      viewPosition: 0
    });
    animateToShop(shop);
  };

  const handleMomentumScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (mappableShops.length === 0) return;
    const offsetX = e.nativeEvent.contentOffset.x;
    const rawIndex = Math.round(offsetX / snapInterval);
    const clampedIndex = Math.max(0, Math.min(mappableShops.length - 1, rawIndex));
    const targetShop = mappableShops[clampedIndex];
    if (targetShop) {
      lastSwipedIdRef.current = targetShop.id;
      onSelectShop(targetShop.id);
      animateToShop(targetShop);
    }
  };

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        provider={PROVIDER_GOOGLE}
        customMapStyle={MAP_STYLE_DARK}
        initialRegion={initialRegion}
        mapPadding={{
          top: topPadding,
          right: 16,
          bottom: mapBottomPadding,
          left: 16
        }}
        toolbarEnabled={false}
        showsCompass={false}
        rotateEnabled={false}
        pitchEnabled={false}
        showsUserLocation={false}
        showsMyLocationButton={false}
        onMapReady={onMapReady}
      >
        {userLocation && <UserPositionMarker coordinate={userLocation} />}

        {mappableShops.map((shop, index) => {
          const isSelected = shop.id === selectedShopId;
          const isDimmed = !isShopOpenNow(shop);
          return (
            <ShopMarker
              key={shop.id}
              shop={shop}
              isSelected={isSelected}
              isDimmed={isDimmed}
              onPress={() => handleMarkerPress(shop, index)}
            />
          );
        })}
      </MapView>

      {/* Bottom Horizontal Snap Carousel */}
      {mappableShops.length > 0 ? (
        <View
          pointerEvents="box-none"
          style={[styles.carouselContainer, { bottom: bottomBarOffset }]}
        >
          <FlatList
            ref={flatListRef}
            horizontal
            data={mappableShops}
            keyExtractor={(item) => item.id}
            showsHorizontalScrollIndicator={false}
            snapToInterval={snapInterval}
            snapToAlignment="start"
            decelerationRate="fast"
            contentContainerStyle={styles.carouselContent}
            ItemSeparatorComponent={() => <View style={{ width: CARD_GAP }} />}
            getItemLayout={(_data, index) => ({
              length: snapInterval,
              offset: snapInterval * index,
              index
            })}
            onMomentumScrollEnd={handleMomentumScrollEnd}
            onScrollToIndexFailed={() => undefined}
            renderItem={({ item }) => (
              <ShopCard
                shop={item}
                distanceKm={distancesMap[item.id] ?? null}
                isSelected={item.id === selectedShopId}
                cardWidth={cardWidth}
                onPressCard={(pressed) => {
                  onSelectShop(pressed.id);
                  animateToShop(pressed);
                }}
                onPressDirections={onPressDirections}
                onPressJoinQueue={onPressJoinQueue}
              />
            )}
          />
        </View>
      ) : (
        <View
          pointerEvents="box-none"
          style={[styles.emptyOverlay, { bottom: bottomBarOffset }]}
        >
          <View style={styles.emptyCard}>
            <Ionicons name="storefront-outline" size={22} color={theme.accent} />
            <Text style={styles.emptyTitle}>No matching shops on map</Text>
            <Text style={styles.emptySubtitle}>
              Try clearing your filters or switch to List view.
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.background
  },
  markerWrap: {
    alignItems: 'center',
    padding: 2
  },
  markerWrapSelected: {
    paddingBottom: 3
  },
  markerDimmed: {
    opacity: 0.45
  },
  markerCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: theme.surface,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadow.md
  },
  markerCircleSelected: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2.5,
    borderColor: theme.accent,
    backgroundColor: theme.surface2
  },
  markerTail: {
    width: 0,
    height: 0,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderTopWidth: 9,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: theme.accent,
    marginTop: -1
  },
  userMarkerCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: theme.surface,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadow.md
  },
  carouselContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 15
  },
  carouselContent: {
    paddingHorizontal: CAROUSEL_SIDE_PADDING
  },
  emptyOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 15
  },
  emptyCard: {
    backgroundColor: theme.surface,
    borderRadius: theme.radii.xl,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 16,
    alignItems: 'center',
    gap: 4,
    ...theme.shadow.lg
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.textPrimary
  },
  emptySubtitle: {
    fontSize: 12,
    color: theme.textMuted,
    textAlign: 'center'
  }
});
