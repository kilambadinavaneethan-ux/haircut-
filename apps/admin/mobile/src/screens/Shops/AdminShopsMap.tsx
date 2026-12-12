import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState
} from 'react';
import {
  FlatList,
  Linking,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View
} from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  buildFreeMapCommandScript,
  buildFreeMapHtml,
  type DeviceLatLng,
  type FreeMapDiscoveryState,
  type FreeMapRegion,
  Shop
} from '@quickcut/shared';
import { AppText, Card, EmptyState, UI_FLOATING_TAB_BAR_HEIGHT, useTheme } from '@quickcut/ui';
import { ShopCard } from './ShopCard';

export interface AdminShopsMapHandle {
  fitToShops: () => void;
  animateToShop: (shop: Shop) => void;
  animateToRegion: (region: FreeMapRegion, durationMs?: number) => void;
  pulseUserLocation: () => void;
}

interface AdminShopsMapProps {
  mapRef?: React.RefObject<AdminShopsMapHandle | null>;
  shops: Shop[];
  selectedShopId: string | null;
  userLocation?: DeviceLatLng | null;
  topPadding: number;
  bottomInset: number;
  onUserPan?: () => void;
  onSelectShop: (shopId: string) => void;
  onInspectShop: (shop: Shop) => void;
  onApproveShop: (shop: Shop) => Promise<void>;
  onSuspendShop: (shop: Shop) => void;
  onToggleEmergencyPause: (shop: Shop) => Promise<void>;
  onSwitchToList?: () => void;
}

const DEFAULT_FALLBACK_REGION: FreeMapRegion = {
  latitude: 20.5937,
  longitude: 78.9629,
  latitudeDelta: 18,
  longitudeDelta: 18
};

const CARD_GAP = 12;
const CAROUSEL_SIDE_PADDING = 16;

export function hasValidShopCoordinates(
  shop: Shop
): shop is Shop & { latitude: number; longitude: number } {
  return (
    typeof shop.latitude === 'number' &&
    Number.isFinite(shop.latitude) &&
    typeof shop.longitude === 'number' &&
    Number.isFinite(shop.longitude) &&
    !(shop.latitude === 0 && shop.longitude === 0)
  );
}

export function AdminShopsMap({
  mapRef,
  shops,
  selectedShopId,
  userLocation = null,
  topPadding,
  bottomInset,
  onUserPan,
  onSelectShop,
  onInspectShop,
  onApproveShop,
  onSuspendShop,
  onToggleEmergencyPause,
  onSwitchToList
}: AdminShopsMapProps) {
  const theme = useTheme();
  const mapSupported = Platform.OS !== 'web';
  const { width: screenWidth } = useWindowDimensions();
  const flatListRef = useRef<FlatList<Shop> | null>(null);
  const lastSwipedIdRef = useRef<string | null>(null);

  const webViewRef = useRef<WebView<unknown> | null>(null);
  const webReadyRef = useRef(false);
  const pendingCameraScriptsRef = useRef<string[]>([]);
  const lastFittedKeyRef = useRef<string>('');
  const [mapError, setMapError] = useState<string | null>(null);

  const cardWidth = Math.round(screenWidth * 0.86);
  const snapInterval = cardWidth + CARD_GAP;

  const mappableShops = useMemo(() => shops.filter(hasValidShopCoordinates), [shops]);
  const missingCoordsCount = shops.length - mappableShops.length;

  const bottomBarOffset = Math.max(bottomInset, 10) + UI_FLOATING_TAB_BAR_HEIGHT + 12;
  const mapBottomPadding = shops.length > 0 ? bottomBarOffset + 205 : bottomBarOffset + 20;

  const discoveryState = useMemo<FreeMapDiscoveryState>(
    () => ({
      shops: mappableShops.map(shop => ({
        id: shop.id,
        latitude: shop.latitude,
        longitude: shop.longitude,
        isSelected: shop.id === selectedShopId,
        isDimmed: shop.status === 'suspended'
      })),
      userLocation: userLocation ?? null,
      padding: {
        top: topPadding,
        right: 16,
        bottom: mapBottomPadding,
        left: 16
      },
      attributionBottomOffset: shops.length > 0 ? bottomBarOffset + 206 : bottomBarOffset + 96
    }),
    [
      mappableShops,
      selectedShopId,
      userLocation,
      topPadding,
      mapBottomPadding,
      bottomBarOffset,
      shops.length
    ]
  );

  const latestDiscoveryStateRef = useRef<FreeMapDiscoveryState>(discoveryState);
  latestDiscoveryStateRef.current = discoveryState;

  const buildInitialHtml = () => {
    const selectedShop = selectedShopId
      ? mappableShops.find(s => s.id === selectedShopId)
      : undefined;
    const first = mappableShops[0];
    const initialRegion: FreeMapRegion = selectedShop
      ? {
          latitude: selectedShop.latitude,
          longitude: selectedShop.longitude,
          latitudeDelta: 0.03,
          longitudeDelta: 0.03
        }
      : first
        ? {
            latitude: first.latitude,
            longitude: first.longitude,
            latitudeDelta: 0.08,
            longitudeDelta: 0.08
          }
        : DEFAULT_FALLBACK_REGION;

    return buildFreeMapHtml({
      mode: 'discovery',
      initialRegion,
      initialDiscoveryState: latestDiscoveryStateRef.current,
      theme: {
        background: theme.colors.background,
        surface: theme.colors.surface,
        ink: theme.colors.ink,
        onInk: theme.colors.onInk,
        accent: theme.colors.accent,
        borderStrong: theme.colors.borderStrong,
        textMuted: theme.colors.textMuted,
        overlay: theme.colors.overlay
      }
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
    (region: FreeMapRegion, durationMs = 350) => {
      runOrQueueCameraScript(buildFreeMapCommandScript('animateToRegion', { region, durationMs }));
    },
    [runOrQueueCameraScript]
  );

  const pulseUserLocation = useCallback(() => {
    runOrQueueCameraScript(buildFreeMapCommandScript('pulseUserLocation', {}));
  }, [runOrQueueCameraScript]);

  const animateToShop = useCallback(
    (shop: Shop) => {
      if (!hasValidShopCoordinates(shop)) return;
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
    },
    [animateToRegion, onUserPan]
  );

  const fitToShops = useCallback(() => {
    if (mappableShops.length === 0) return;
    onUserPan?.();
    if (mappableShops.length === 1) {
      animateToShop(mappableShops[0]);
      return;
    }
    runOrQueueCameraScript(
      buildFreeMapCommandScript('fitToCoordinates', {
        coordinates: mappableShops.map(shop => ({
          latitude: shop.latitude,
          longitude: shop.longitude
        })),
        options: {
          edgePadding: {
            top: topPadding + 16,
            right: 28,
            bottom: mapBottomPadding + 16,
            left: 28
          },
          animated: true
        }
      })
    );
  }, [
    mappableShops,
    animateToShop,
    onUserPan,
    runOrQueueCameraScript,
    topPadding,
    mapBottomPadding
  ]);

  useImperativeHandle(
    mapRef,
    () => ({
      fitToShops,
      animateToShop,
      animateToRegion,
      pulseUserLocation
    }),
    [fitToShops, animateToShop, animateToRegion, pulseUserLocation]
  );

  useEffect(() => {
    if (!webReadyRef.current || !webViewRef.current) return;
    webViewRef.current.injectJavaScript(buildFreeMapCommandScript('syncDiscovery', discoveryState));
  }, [discoveryState]);

  const mappableIdsKey = useMemo(() => mappableShops.map(s => s.id).join(','), [mappableShops]);

  useEffect(() => {
    if (!mappableIdsKey || lastFittedKeyRef.current === mappableIdsKey) return;
    lastFittedKeyRef.current = mappableIdsKey;
    fitToShops();
  }, [mappableIdsKey, fitToShops]);

  useEffect(() => {
    if (!selectedShopId || shops.length === 0) return;
    if (lastSwipedIdRef.current === selectedShopId) {
      lastSwipedIdRef.current = null;
      return;
    }
    const idx = shops.findIndex(s => s.id === selectedShopId);
    if (idx >= 0) {
      flatListRef.current?.scrollToIndex({
        index: idx,
        animated: true,
        viewPosition: 0
      });
    }
  }, [selectedShopId, shops]);

  const handleMarkerPress = (shop: Shop, index: number) => {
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
    if (shops.length === 0) return;
    const offsetX = e.nativeEvent.contentOffset.x;
    const rawIndex = Math.round(offsetX / snapInterval);
    const clampedIndex = Math.max(0, Math.min(shops.length - 1, rawIndex));
    const targetShop = shops[clampedIndex];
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
      };
      if (msg.type === 'ready') {
        webReadyRef.current = true;
        setMapError(null);
        webViewRef.current?.injectJavaScript(
          buildFreeMapCommandScript('syncDiscovery', latestDiscoveryStateRef.current)
        );
        if (pendingCameraScriptsRef.current.length > 0) {
          const queued = pendingCameraScriptsRef.current.splice(0);
          queued.forEach(script => {
            webViewRef.current?.injectJavaScript(script);
          });
        }
        return;
      }
      if (msg.type === 'markerPress' && msg.shopId) {
        const idx = shops.findIndex(s => s.id === msg.shopId);
        if (idx >= 0) {
          handleMarkerPress(shops[idx], idx);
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
      if (msg.type === 'error' && msg.message) {
        setMapError(msg.message);
      }
    } catch {
      // Ignore malformed WebView bridge payloads
    }
  };

  const handleRetryMap = () => {
    webReadyRef.current = false;
    pendingCameraScriptsRef.current = [];
    lastFittedKeyRef.current = '';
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
          subtitle="Interactive mobile map uses native WebView. Switch to List view or open Admin Web."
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
            actionLabel={onSwitchToList ? 'Switch to List View' : 'Retry Map'}
            onAction={onSwitchToList || handleRetryMap}
          />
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
          onError={() => setMapError('Unable to load map tiles. Check your internet connection.')}
        />
      )}

      {missingCoordsCount > 0 ? (
        <View
          pointerEvents="none"
          style={[
            styles.missingBanner,
            {
              top: topPadding + 8,
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border
            }
          ]}
        >
          <Ionicons name="location-outline" size={14} color={theme.colors.status.warning.solid} />
          <AppText variant="micro" weight="700" color="secondary">
            {missingCoordsCount} {missingCoordsCount === 1 ? 'shop' : 'shops'} missing GPS pin
          </AppText>
        </View>
      ) : null}

      {shops.length > 0 ? (
        <View
          pointerEvents="box-none"
          style={[styles.carouselContainer, { bottom: bottomBarOffset }]}
        >
          <FlatList
            ref={flatListRef}
            horizontal
            data={shops}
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
              <ShopCard
                shop={item}
                isSelected={item.id === selectedShopId}
                cardWidth={cardWidth}
                onPress={() => {
                  onSelectShop(item.id);
                  if (hasValidShopCoordinates(item)) {
                    animateToShop(item);
                  }
                  onInspectShop(item);
                }}
                onApproveShop={onApproveShop}
                onSuspendShop={onSuspendShop}
                onToggleEmergencyPause={onToggleEmergencyPause}
              />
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
              Clear your search or filters, or switch to List view.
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
  missingBanner: {
    position: 'absolute',
    left: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1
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
