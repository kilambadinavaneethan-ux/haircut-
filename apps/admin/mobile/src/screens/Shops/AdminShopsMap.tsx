import { useResponsiveLayout } from '@quickcut/ui';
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
  TouchableOpacity,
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
  getSalonTypeBadge,
  type Language,
  Shop
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ModalSheet,
  SalonTypeBadge,
  StatusPill,
  useTabBarHeight,
  useTheme
} from '@quickcut/ui';
import { ShopCard } from './ShopCard';
import { getShopMarkerVisual, hasValidShopCoordinates, tShops } from './shopFilters';

export { hasValidShopCoordinates };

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
  hasActiveFilters: boolean;
  totalShopsCount: number;
  lang?: Language;
  onUserPan?: () => void;
  onSelectShop: (shopId: string) => void;
  onInspectShop: (shop: Shop) => void;
  onManageShop: (shop: Shop) => void;
  onClearFilters?: () => void;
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

export function AdminShopsMap({
  mapRef,
  shops,
  selectedShopId,
  userLocation = null,
  topPadding,
  bottomInset,
  hasActiveFilters,
  totalShopsCount,
  lang = 'en',
  onUserPan,
  onSelectShop,
  onInspectShop,
  onManageShop,
  onClearFilters,
  onSwitchToList
}: AdminShopsMapProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const mapSupported = Platform.OS !== 'web';
  const { usableWidth } = useResponsiveLayout();
  const flatListRef = useRef<FlatList<Shop> | null>(null);
  const lastSwipedIdRef = useRef<string | null>(null);

  const webViewRef = useRef<WebView<unknown> | null>(null);
  const webReadyRef = useRef(false);
  const pendingCameraScriptsRef = useRef<string[]>([]);
  const hasInitialFitRef = useRef(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [clusterPickerIds, setClusterPickerIds] = useState<string[] | null>(null);

  const cardWidth = Math.round(Math.min(440, usableWidth - 32));
  const snapInterval = cardWidth + CARD_GAP;

  const mappableShops = useMemo(() => shops.filter(hasValidShopCoordinates), [shops]);

  const bottomBarOffset = Math.max(bottomInset, 10) + tabBarHeight + 12;
  const mapBottomPadding = mappableShops.length > 0 ? bottomBarOffset + 156 : bottomBarOffset + 24;

  const discoveryState = useMemo<FreeMapDiscoveryState>(
    () => ({
      shops: mappableShops.map(shop => {
        const visual = getShopMarkerVisual(shop);
        return {
          id: shop.id,
          latitude: shop.latitude,
          longitude: shop.longitude,
          isSelected: shop.id === selectedShopId,
          isDimmed: shop.status === 'suspended',
          icon: visual.icon,
          color: visual.color,
          statusColor: visual.statusColor
        };
      }),
      userLocation: userLocation ?? null,
      enableClustering: true,
      padding: {
        top: topPadding,
        right: 16,
        bottom: mapBottomPadding,
        left: 16
      },
      attributionBottomOffset:
        mappableShops.length > 0 ? bottomBarOffset + 154 : bottomBarOffset + 96
    }),
    [mappableShops, selectedShopId, userLocation, topPadding, mapBottomPadding, bottomBarOffset]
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

  useEffect(() => {
    if (!hasInitialFitRef.current && mappableShops.length > 0) {
      hasInitialFitRef.current = true;
      fitToShops();
    }
  }, [mappableShops.length, fitToShops]);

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
  }, [selectedShopId, mappableShops]);

  const handleMarkerPress = useCallback(
    (shop: Shop, index: number) => {
      lastSwipedIdRef.current = shop.id;
      onSelectShop(shop.id);
      if (index >= 0) {
        flatListRef.current?.scrollToIndex({
          index,
          animated: true,
          viewPosition: 0
        });
      }
      animateToShop(shop);
    },
    [animateToShop, onSelectShop]
  );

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
        clusterMemberIds?: string[];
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
      if (msg.type === 'markerPress') {
        if (Array.isArray(msg.clusterMemberIds) && msg.clusterMemberIds.length > 1) {
          setClusterPickerIds(msg.clusterMemberIds);
          return;
        }
        if (msg.shopId) {
          const idx = mappableShops.findIndex(s => s.id === msg.shopId);
          if (idx >= 0) {
            handleMarkerPress(mappableShops[idx], idx);
          }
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
    hasInitialFitRef.current = false;
    setMapError(null);
    setWebHtml(buildInitialHtml());
  };

  const clusterPickerShops = useMemo(() => {
    if (!clusterPickerIds) return [];
    const set = new Set(clusterPickerIds);
    return mappableShops.filter(s => set.has(s.id));
  }, [clusterPickerIds, mappableShops]);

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
          title={tShops('map_unavailable', lang)}
          subtitle="Interactive mobile map uses native WebView. Switch to List view or open Admin Web."
          actionLabel={onSwitchToList ? tShops('view_salon_list', lang) : undefined}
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
            title={tShops('map_unavailable', lang)}
            subtitle={mapError}
          />
          <View style={styles.errorActions}>
            <Button
              label={tShops('retry_map', lang)}
              variant="primary"
              onPress={handleRetryMap}
              style={styles.errorActionBtn}
            />
            {onSwitchToList ? (
              <Button
                label={tShops('view_list', lang)}
                variant="outline"
                onPress={onSwitchToList}
                style={styles.errorActionBtn}
              />
            ) : null}
          </View>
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

      {mappableShops.length > 0 ? (
        <View
          pointerEvents="box-none"
          style={[styles.carouselContainer, { bottom: bottomBarOffset }]}
        >
          <FlatList
            key={cardWidth}
            initialScrollIndex={Math.max(
              0,
              mappableShops.findIndex(item => item.id === selectedShopId)
            )}
            ref={flatListRef}
            horizontal
            data={mappableShops}
            keyExtractor={item => item.id}
            showsHorizontalScrollIndicator={false}
            snapToInterval={snapInterval}
            snapToAlignment="start"
            decelerationRate="fast"
            contentContainerStyle={[
              styles.carouselContent,
              { paddingRight: Math.max(16, usableWidth - cardWidth - 16) }
            ]}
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
                lang={lang}
                isSelected={item.id === selectedShopId}
                cardWidth={cardWidth}
                onPress={() => {
                  onSelectShop(item.id);
                  if (hasValidShopCoordinates(item)) {
                    animateToShop(item);
                  }
                  onInspectShop(item);
                }}
                onManage={onManageShop}
              />
            )}
          />
        </View>
      ) : (
        <View pointerEvents="box-none" style={[styles.emptyOverlay, { bottom: bottomBarOffset }]}>
          <Card style={styles.emptyCard} padding={14}>
            <Ionicons
              name={shops.length > 0 ? 'location-outline' : 'storefront-outline'}
              size={22}
              color={theme.colors.accent}
            />
            <AppText variant="body" weight="700" align="center">
              {shops.length > 0
                ? tShops('no_valid_gps', lang)
                : totalShopsCount === 0
                  ? tShops('no_salons', lang)
                  : tShops('no_filter_results', lang)}
            </AppText>
            <View style={styles.emptyActionsRow}>
              {shops.length > 0 && onSwitchToList ? (
                <Button
                  label={tShops('view_salon_list', lang)}
                  variant="primary"
                  size="sm"
                  onPress={onSwitchToList}
                />
              ) : null}
              {shops.length === 0 && hasActiveFilters && onClearFilters ? (
                <Button
                  label={tShops('clear_filters', lang)}
                  variant="outline"
                  size="sm"
                  onPress={onClearFilters}
                />
              ) : null}
            </View>
          </Card>
        </View>
      )}

      {/* Identical / Overlapping Coordinates Cluster Picker */}
      <ModalSheet
        visible={clusterPickerShops.length > 0}
        onClose={() => setClusterPickerIds(null)}
        title={tShops('select_salon', lang)}
        subtitle={`${clusterPickerShops.length} salons at this location`}
      >
        <View style={styles.clusterList}>
          {clusterPickerShops.map((item, idx) => {
            const typeMeta = getSalonTypeBadge(item.salon_type, lang);
            return (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel={`Select ${item.name}`}
                onPress={() => {
                  setClusterPickerIds(null);
                  const mapIdx = mappableShops.findIndex(s => s.id === item.id);
                  handleMarkerPress(item, mapIdx);
                }}
                style={[
                  styles.clusterRow,
                  {
                    borderBottomColor: theme.colors.borderSubtle,
                    borderBottomWidth:
                      idx === clusterPickerShops.length - 1 ? 0 : StyleSheet.hairlineWidth
                  }
                ]}
              >
                <View style={styles.clusterRowMain}>
                  <AppText variant="body" weight="700" color="primary" numberOfLines={1}>
                    {item.name}
                  </AppText>
                  <View style={styles.clusterMeta}>
                    <SalonTypeBadge salonType={item.salon_type} compact />
                    <StatusPill
                      label={item.status.toUpperCase()}
                      tone={
                        item.status === 'approved'
                          ? 'success'
                          : item.status === 'suspended'
                            ? 'danger'
                            : 'warning'
                      }
                    />
                    <AppText variant="micro" color="muted" numberOfLines={1}>
                      {typeMeta.localizedLabel}
                    </AppText>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
              </TouchableOpacity>
            );
          })}
        </View>
      </ModalSheet>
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
    gap: 8,
    borderRadius: 16
  },
  emptyActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2
  },
  unsupportedWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20
  },
  errorActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14
  },
  errorActionBtn: {
    flex: 1
  },
  clusterList: {
    paddingVertical: 4
  },
  clusterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    minHeight: 54
  },
  clusterRowMain: {
    flex: 1,
    gap: 4
  },
  clusterMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap'
  }
});
