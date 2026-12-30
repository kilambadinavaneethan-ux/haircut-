import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState
} from 'react';
import {
  ScrollView,
  FlatList,
  Linking,
  NativeScrollEvent,
  NativeSyntheticEvent,
  StyleSheet,
  View
} from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  buildFreeMapCommandScript,
  buildFreeMapHtml,
  type FreeMapDiscoveryState,
  type FreeMapPinIcon,
  type FreeMapRegion,
  type FreeMapShopPin,
  OPENFREEMAP_DARK_STYLE_URL,
  OPENFREEMAP_LIBERTY_STYLE_URL,
  SALON_TYPE_COLORS
} from '@quickcut/shared';
import {
  useTabBarHeight,
  useResponsiveLayout,
  AppText,
  Button,
  Card,
  EmptyState,
  useTheme
} from '@quickcut/ui';
import {
  Coordinates,
  hasValidCoordinates,
  isMapViewSupported,
  isShopOpenNow,
  ShopWithQueueInfo
} from '../utils/geo';
import { ShopCard } from './ShopCard';

export type { ShopWithQueueInfo } from '../utils/geo';

export type MapRegion = FreeMapRegion;

export interface ShopsMapHandle {
  animateToRegion: (region: MapRegion, durationMs?: number) => void;
  fitToCoordinates: (
    coordinates: Coordinates[],
    options?: {
      edgePadding?: { top: number; right: number; bottom: number; left: number };
      animated?: boolean;
    }
  ) => void;
  pulseUserLocation: () => void;
}

interface ShopsMapProps {
  mapRef: React.RefObject<ShopsMapHandle | null>;
  shops: ShopWithQueueInfo[];
  selectedShopId: string | null;
  userLocation: Coordinates | null;
  distancesMap: Record<string, number>;
  distanceUnit?: 'km' | 'mi';
  hasActiveTicket?: boolean;
  activeTicketShopId?: string | null;
  onCarouselHeight?: (height: number) => void;
  topPadding: number;
  bottomInset: number;
  onMapReady: () => void;
  onUserPan?: () => void;
  onSelectShop: (shopId: string) => void;
  onPressCard?: (shop: ShopWithQueueInfo) => void;
  onPressDirections: (shop: ShopWithQueueInfo) => void;
  onPressJoinQueue: (shop: ShopWithQueueInfo) => void;
  onSwitchToList?: () => void;
}

const DEFAULT_FALLBACK_REGION: MapRegion = {
  latitude: 20.5937,
  longitude: 78.9629,
  latitudeDelta: 18,
  longitudeDelta: 18
};

const CARD_GAP = 12;
const CAROUSEL_SIDE_PADDING = 16;

export function ShopsMap({
  mapRef,
  shops,
  selectedShopId,
  userLocation,
  distancesMap,
  distanceUnit = 'km',
  hasActiveTicket = false,
  activeTicketShopId = null,
  onCarouselHeight,
  topPadding,
  bottomInset,
  onMapReady,
  onUserPan,
  onSelectShop,
  onPressCard,
  onPressDirections,
  onPressJoinQueue,
  onSwitchToList
}: ShopsMapProps) {
  const theme = useTheme();
  const mapSupported = isMapViewSupported();
  const { usableWidth: screenWidth, height, stack } = useResponsiveLayout();
  const flatListRef = useRef<FlatList<ShopWithQueueInfo> | null>(null);
  const lastSwipedIdRef = useRef<string | null>(null);

  const webViewRef = useRef<WebView<unknown> | null>(null);
  const webReadyRef = useRef(false);
  const pendingCameraScriptsRef = useRef<string[]>([]);
  const [mapError, setMapError] = useState<string | null>(null);

  const cardWidth = Math.min(430, Math.max(1, screenWidth - CAROUSEL_SIDE_PADDING * 2));
  const snapInterval = cardWidth + CARD_GAP;

  const mappableShops = useMemo(() => shops.filter(shop => hasValidCoordinates(shop)), [shops]);

  const bottomBarOffset = Math.max(bottomInset, 8) + useTabBarHeight();
  const [carouselHeight, setCarouselHeight] = useState(158);
  const maxCardHeight = Math.max(
    44,
    Math.min(height * 0.44, height - topPadding - bottomBarOffset - 78)
  );
  const mapBottomPadding = Math.min(
    Math.max(0, height - topPadding - 44),
    mappableShops.length > 0
      ? bottomBarOffset + Math.min(maxCardHeight, carouselHeight)
      : bottomBarOffset + 20
  );

  function resolveShopPinVisual(
    shop: ShopWithQueueInfo,
    open: boolean
  ): {
    icon: FreeMapPinIcon;
    color: string;
  } {
    if (!open) {
      return { icon: 'clock', color: theme.mode === 'dark' ? '#4A403A' : SALON_TYPE_COLORS.closed };
    }
    if (theme.mode === 'dark') {
      if (shop.salon_type === 'men') {
        return { icon: 'scissors', color: '#E4BA68' };
      }
      if (shop.salon_type === 'women') {
        return { icon: 'sparkles', color: '#F0CF89' };
      }
      return { icon: 'store', color: '#D9AE57' };
    }
    if (shop.salon_type === 'men') {
      return { icon: 'scissors', color: SALON_TYPE_COLORS.men };
    }
    if (shop.salon_type === 'women') {
      return { icon: 'sparkles', color: SALON_TYPE_COLORS.women };
    }
    return { icon: 'store', color: SALON_TYPE_COLORS.unisex };
  }

  const discoveryState = useMemo<FreeMapDiscoveryState>(
    () => ({
      shops: mappableShops.map((shop): FreeMapShopPin => {
        const open = isShopOpenNow(shop);
        const visual = resolveShopPinVisual(shop, open);
        return {
          id: shop.id,
          latitude: shop.latitude,
          longitude: shop.longitude,
          isSelected: shop.id === selectedShopId,
          isDimmed: !open,
          icon: visual.icon,
          color: visual.color
        };
      }),
      enableClustering: true,
      userLocation,
      padding: {
        top: topPadding,
        right: 16,
        bottom: mapBottomPadding,
        left: 16
      },
      attributionBottomOffset:
        mappableShops.length > 0 ? mapBottomPadding + 4 : bottomBarOffset + 84
    }),
    [
      mappableShops,
      selectedShopId,
      userLocation,
      topPadding,
      mapBottomPadding,
      bottomBarOffset,
      theme.mode
    ]
  );

  const latestDiscoveryStateRef = useRef<FreeMapDiscoveryState>(discoveryState);
  latestDiscoveryStateRef.current = discoveryState;

  const buildInitialHtml = () => {
    const selectedShop = selectedShopId
      ? mappableShops.find(s => s.id === selectedShopId)
      : undefined;
    const first = mappableShops[0];
    const initialRegion: MapRegion = selectedShop
      ? {
          latitude: selectedShop.latitude,
          longitude: selectedShop.longitude,
          latitudeDelta: 0.025,
          longitudeDelta: 0.025
        }
      : userLocation
        ? {
            latitude: userLocation.latitude,
            longitude: userLocation.longitude,
            latitudeDelta: 0.03,
            longitudeDelta: 0.03
          }
        : first && hasValidCoordinates(first)
          ? {
              latitude: first.latitude,
              longitude: first.longitude,
              latitudeDelta: 0.06,
              longitudeDelta: 0.06
            }
          : DEFAULT_FALLBACK_REGION;

    const mapTheme = {
      background: theme.colors.background,
      surface: theme.colors.surface,
      ink: theme.mode === 'dark' ? '#E4BA68' : theme.colors.ink,
      onInk: theme.mode === 'dark' ? '#21130D' : theme.colors.onInk,
      accent: theme.colors.accent,
      borderStrong: theme.colors.borderStrong,
      textMuted: theme.colors.textMuted,
      overlay: theme.colors.overlay,
      isDark: theme.mode === 'dark'
    };

    return buildFreeMapHtml({
      mode: 'discovery',
      initialRegion,
      initialDiscoveryState: latestDiscoveryStateRef.current,
      styleUrl: theme.mode === 'dark' ? OPENFREEMAP_DARK_STYLE_URL : OPENFREEMAP_LIBERTY_STYLE_URL,
      theme: mapTheme
    });
  };

  const [webHtml, setWebHtml] = useState<string>(buildInitialHtml);

  const runOrQueueCameraScript = useCallback((script: string) => {
    if (webReadyRef.current && webViewRef.current) {
      webViewRef.current.injectJavaScript(script);
    } else {
      pendingCameraScriptsRef.current.push(script);
    }
  }, []);

  const animateToRegion = useCallback(
    (region: MapRegion, durationMs = 350) => {
      runOrQueueCameraScript(buildFreeMapCommandScript('animateToRegion', { region, durationMs }));
    },
    [runOrQueueCameraScript]
  );

  const fitToCoordinates = useCallback(
    (
      coordinates: Coordinates[],
      options?: {
        edgePadding?: { top: number; right: number; bottom: number; left: number };
        animated?: boolean;
      }
    ) => {
      runOrQueueCameraScript(
        buildFreeMapCommandScript('fitToCoordinates', { coordinates, options })
      );
    },
    [runOrQueueCameraScript]
  );

  const pulseUserLocation = useCallback(() => {
    runOrQueueCameraScript(buildFreeMapCommandScript('pulseUserLocation', {}));
  }, [runOrQueueCameraScript]);

  useImperativeHandle(
    mapRef,
    () => ({
      animateToRegion,
      fitToCoordinates,
      pulseUserLocation
    }),
    [animateToRegion, fitToCoordinates, pulseUserLocation]
  );

  useEffect(() => {
    if (!webReadyRef.current || !webViewRef.current) return;
    webViewRef.current.injectJavaScript(buildFreeMapCommandScript('syncDiscovery', discoveryState));
  }, [discoveryState]);

  // Live theme switch (System Default / Light / Dark) — updates vector style & markers immediately
  useEffect(() => {
    if (!webReadyRef.current || !webViewRef.current) return;
    const isDark = theme.mode === 'dark';
    webViewRef.current.injectJavaScript(
      buildFreeMapCommandScript('setTheme', {
        isDark,
        styleUrl: isDark ? OPENFREEMAP_DARK_STYLE_URL : OPENFREEMAP_LIBERTY_STYLE_URL,
        theme: {
          background: theme.colors.background,
          surface: theme.colors.surface,
          ink: isDark ? '#E4BA68' : theme.colors.ink,
          onInk: isDark ? '#21130D' : theme.colors.onInk,
          accent: theme.colors.accent,
          borderStrong: theme.colors.borderStrong,
          textMuted: theme.colors.textMuted,
          overlay: theme.colors.overlay
        }
      })
    );
  }, [
    theme.mode,
    theme.colors.background,
    theme.colors.surface,
    theme.colors.ink,
    theme.colors.onInk,
    theme.colors.accent,
    theme.colors.borderStrong,
    theme.colors.textMuted,
    theme.colors.overlay
  ]);

  const animateToShop = (shop: ShopWithQueueInfo) => {
    if (!hasValidCoordinates(shop)) return;
    onUserPan?.();
    animateToRegion(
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
    const idx = mappableShops.findIndex(s => s.id === selectedShopId);
    if (idx >= 0) {
      flatListRef.current?.scrollToIndex({
        index: idx,
        animated: true,
        viewPosition: 0
      });
    }
  }, [selectedShopId, mappableShops, snapInterval]);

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

  const handleWebMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        shopId?: string;
        url?: string;
        message?: string;
        reason?: string;
      };
      if (msg.type === 'ready') {
        webReadyRef.current = true;
        setMapError(null);
        const isDark = theme.mode === 'dark';
        webViewRef.current?.injectJavaScript(
          buildFreeMapCommandScript('setTheme', {
            isDark,
            styleUrl: isDark ? OPENFREEMAP_DARK_STYLE_URL : OPENFREEMAP_LIBERTY_STYLE_URL,
            theme: {
              background: theme.colors.background,
              surface: theme.colors.surface,
              ink: isDark ? '#E4BA68' : theme.colors.ink,
              onInk: isDark ? '#21130D' : theme.colors.onInk,
              accent: theme.colors.accent,
              borderStrong: theme.colors.borderStrong,
              textMuted: theme.colors.textMuted,
              overlay: theme.colors.overlay
            }
          })
        );
        webViewRef.current?.injectJavaScript(
          buildFreeMapCommandScript('syncDiscovery', latestDiscoveryStateRef.current)
        );
        if (pendingCameraScriptsRef.current.length > 0) {
          const queued = pendingCameraScriptsRef.current.splice(0);
          queued.forEach(script => {
            webViewRef.current?.injectJavaScript(script);
          });
        }
        onMapReady();
        return;
      }
      if (msg.type === 'markerPress' && msg.shopId) {
        const idx = mappableShops.findIndex(s => s.id === msg.shopId);
        if (idx >= 0) {
          handleMarkerPress(mappableShops[idx], idx);
        }
        return;
      }
      if (msg.type === 'userPan') {
        onUserPan?.();
        return;
      }
      if (msg.type === 'openUrl' && msg.url) {
        Linking.openURL(msg.url).catch(() => undefined);
        return;
      }
      if (msg.type === 'mapFallback') {
        if (__DEV__) {
          console.warn('[Trimmly Map] Dark tile fallback active:', msg.reason || 'unknown');
        }
        return;
      }
      if (msg.type === 'error' && msg.message) {
        setMapError(msg.message);
      }
    } catch {
      // Ignore malformed WebView bridge payloads
    }
  };

  // A stalled provider may leave an empty WebView without firing onError.
  useEffect(() => {
    if (!mapSupported || mapError || !webHtml) return;
    const timer = setTimeout(() => {
      if (!webReadyRef.current) setMapError('Map took too long to load. Retry or browse the list.');
    }, 18000);
    return () => clearTimeout(timer);
  }, [mapSupported, mapError, webHtml]);

  const handleRetryMap = () => {
    webReadyRef.current = false;
    pendingCameraScriptsRef.current = [];
    setMapError(null);
    setWebHtml(buildInitialHtml());
  };

  if (!mapSupported) {
    return (
      <View
        style={[
          styles.unsupportedWrap,
          {
            paddingTop: topPadding + 16,
            paddingBottom: bottomBarOffset + 16,
            backgroundColor: theme.colors.background
          }
        ]}
      >
        <EmptyState
          icon="map-outline"
          title="Map View Unavailable"
          subtitle="Interactive map view is available on the mobile app. Browse all nearby barbershops in List view."
          actionLabel={onSwitchToList ? 'Switch to List View' : undefined}
          onAction={onSwitchToList}
        />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {mapError ? (
        <View
          style={[
            styles.unsupportedWrap,
            {
              paddingTop: topPadding + 16,
              paddingBottom: bottomBarOffset + 16,
              backgroundColor: theme.colors.background
            }
          ]}
        >
          <EmptyState
            icon="cloud-offline-outline"
            title="Map Couldn't Load"
            subtitle={mapError}
            actionLabel="Retry Map"
            onAction={handleRetryMap}
          />
          {onSwitchToList ? (
            <Button label="Switch to List View" variant="outline" onPress={onSwitchToList} />
          ) : null}
        </View>
      ) : (
        <WebView<unknown>
          ref={webViewRef}
          source={{ html: webHtml }}
          style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.background }]}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          mixedContentMode="compatibility"
          androidLayerType="hardware"
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          setSupportMultipleWindows={false}
          onMessage={handleWebMessage}
          onRenderProcessGone={() => setMapError('Map view was stopped. Retry when ready.')}
          onError={() => setMapError('Unable to load map tiles. Check your internet connection.')}
        />
      )}

      {mapError ? null : mappableShops.length > 0 ? (
        <View
          pointerEvents="box-none"
          onLayout={e => {
            const h = Math.ceil(e.nativeEvent.layout.height);
            setCarouselHeight(h);
            onCarouselHeight?.(h);
          }}
          style={[styles.carouselContainer, { maxHeight: maxCardHeight, bottom: bottomBarOffset }]}
        >
          <FlatList
            ref={flatListRef}
            horizontal
            initialNumToRender={3}
            maxToRenderPerBatch={4}
            windowSize={5}
            data={mappableShops}
            keyExtractor={item => item.id}
            showsHorizontalScrollIndicator={false}
            snapToInterval={snapInterval}
            snapToAlignment="start"
            decelerationRate="fast"
            contentContainerStyle={styles.carouselContent}
            ItemSeparatorComponent={() => <View style={styles.cardGap} />}
            getItemLayout={(_data, index) => ({
              length: snapInterval,
              offset: snapInterval * index,
              index
            })}
            onMomentumScrollEnd={handleMomentumScrollEnd}
            onScrollToIndexFailed={() => undefined}
            renderItem={({ item }) => (
              <ScrollView
                nestedScrollEnabled
                style={{ width: cardWidth, maxHeight: maxCardHeight }}
                showsVerticalScrollIndicator={stack}
              >
                <ShopCard
                  shop={item}
                  distanceKm={distancesMap[item.id] ?? null}
                  distanceUnit={distanceUnit}
                  isSelected={item.id === selectedShopId}
                  cardWidth={cardWidth}
                  hasActiveTicket={hasActiveTicket}
                  activeTicketShopId={activeTicketShopId}
                  onPressCard={pressed => {
                    onSelectShop(pressed.id);
                    animateToShop(pressed);
                    onPressCard?.(pressed);
                  }}
                  onPressDirections={onPressDirections}
                  onPressJoinQueue={onPressJoinQueue}
                />
              </ScrollView>
            )}
          />
        </View>
      ) : (
        <View pointerEvents="box-none" style={[styles.emptyOverlay, { bottom: bottomBarOffset }]}>
          <Card style={styles.emptyCard}>
            <Ionicons name="storefront-outline" size={22} color={theme.colors.accent} />
            <AppText variant="body" weight="700">
              No matching shops on map
            </AppText>
            <AppText variant="caption" color="secondary" align="center">
              Try clearing your filters or switch to List view.
            </AppText>
          </Card>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  carouselContainer: {
    position: 'absolute',
    left: 0,
    right: 0
  },
  carouselContent: {
    paddingHorizontal: CAROUSEL_SIDE_PADDING
  },
  cardGap: {
    width: CARD_GAP
  },
  emptyOverlay: {
    position: 'absolute',
    left: 16,
    right: 16
  },
  emptyCard: {
    alignItems: 'center',
    gap: 4
  },
  unsupportedWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20
  }
});
