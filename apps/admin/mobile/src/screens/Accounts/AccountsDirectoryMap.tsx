import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  StyleSheet,
  TouchableOpacity,
  useWindowDimensions,
  View
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  buildFreeMapCommandScript,
  buildFreeMapHtml,
  type FreeMapDiscoveryState,
  type FreeMapRegion,
  type FreeMapShopPin,
  UserRole
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  FilterChips,
  IconButton,
  LoadingSkeleton,
  SearchBar,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import { type AdminMapAccountItem, getRolePinVisual } from '../../utils/accountMapUtils';
import { AccountMapPreviewCard } from './AccountMapPreviewCard';
import { AccountOverviewDetailModal } from './AccountOverviewDetailModal';

interface AccountsDirectoryMapProps {
  mappableAccounts: AdminMapAccountItem[];
  missingLocationCount: number;
  loading: boolean;
  dataError: string | null;
  roleFilter: 'all' | UserRole;
  searchQuery: string;
  bottomInset: number;
  onChangeRoleFilter: (next: 'all' | UserRole) => void;
  onChangeSearchQuery: (next: string) => void;
  onSwitchToList: (opts?: { onlyMissingLocation?: boolean; focusSearchName?: string }) => void;
  onOpenProvision: () => void;
  onRefresh: () => void;
}

const DEFAULT_FALLBACK_REGION: FreeMapRegion = {
  latitude: 20.5937,
  longitude: 78.9629,
  latitudeDelta: 18,
  longitudeDelta: 18
};

const CARD_GAP = 12;

const ROLE_FILTER_OPTIONS: Array<{ key: 'all' | UserRole; label: string }> = [
  { key: 'all', label: 'All Accounts' },
  { key: 'customer', label: 'Customers' },
  { key: 'owner', label: 'Owners' },
  { key: 'staff', label: 'Staff' },
  { key: 'admin', label: 'Admins' }
];

export function AccountsDirectoryMap({
  mappableAccounts,
  missingLocationCount,
  loading,
  dataError,
  roleFilter,
  searchQuery,
  bottomInset,
  onChangeRoleFilter,
  onChangeSearchQuery,
  onSwitchToList,
  onOpenProvision,
  onRefresh
}: AccountsDirectoryMapProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const mapSupported = Platform.OS !== 'web';

  const [fullScreen, setFullScreen] = useState(false);
  const [selectedMarkerKey, setSelectedMarkerKey] = useState<string | null>(null);
  const [activeClusterKeys, setActiveClusterKeys] = useState<string[] | null>(null);
  const [showPreviewStrip, setShowPreviewStrip] = useState(true);
  const [detailAccount, setDetailAccount] = useState<AdminMapAccountItem | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  const webViewRef = useRef<WebView<unknown> | null>(null);
  const webReadyRef = useRef(false);
  const pendingScriptsRef = useRef<string[]>([]);
  const flatListRef = useRef<FlatList<AdminMapAccountItem> | null>(null);
  const lastSwipedKeyRef = useRef<string | null>(null);
  const lastFittedFilterRef = useRef<string>('');
  const hadZeroMarkersForFilterRef = useRef(true);
  const lastSignatureRef = useRef('');

  const cardWidth = Math.round(screenWidth * 0.86);
  const snapInterval = cardWidth + CARD_GAP;

  useEffect(() => {
    setActiveClusterKeys(null);
  }, [roleFilter, searchQuery]);

  const carouselAccounts = useMemo(() => {
    if (!activeClusterKeys || activeClusterKeys.length === 0) return mappableAccounts;
    const set = new Set(activeClusterKeys);
    const grouped = mappableAccounts.filter(item => set.has(item.markerKey));
    return grouped.length > 0 ? grouped : mappableAccounts;
  }, [activeClusterKeys, mappableAccounts]);

  useEffect(() => {
    if (carouselAccounts.length === 0) {
      setSelectedMarkerKey(null);
      return;
    }
    if (
      !selectedMarkerKey ||
      !carouselAccounts.some(item => item.markerKey === selectedMarkerKey)
    ) {
      setSelectedMarkerKey(carouselAccounts[0].markerKey);
    }
  }, [carouselAccounts, selectedMarkerKey]);

  const roleFilterOptions = ROLE_FILTER_OPTIONS;

  const mapPins = useMemo<FreeMapShopPin[]>(
    () =>
      mappableAccounts.map(acc => {
        const visual = getRolePinVisual(acc.role);
        return {
          id: acc.markerKey,
          latitude: acc.latitude!,
          longitude: acc.longitude!,
          isSelected: acc.markerKey === selectedMarkerKey,
          isDimmed: acc.accountState !== 'active',
          icon: visual.icon,
          color: visual.color
        };
      }),
    [mappableAccounts, selectedMarkerKey]
  );

  const tabClearance = Math.max(bottomInset, 10) + UI_FLOATING_TAB_BAR_HEIGHT + 12;
  const activeBottomBase = fullScreen ? Math.max(insets.bottom, 12) + 8 : tabClearance;
  const topOverlayHeight = (fullScreen ? Math.max(insets.top, 8) : 0) + (dataError ? 216 : 168);
  const mapBottomPadding =
    showPreviewStrip && carouselAccounts.length > 0
      ? activeBottomBase + 215
      : activeBottomBase + 24;
  const rightControlsBottom =
    showPreviewStrip && carouselAccounts.length > 0
      ? activeBottomBase + 218
      : activeBottomBase + 16;

  const discoveryState = useMemo<FreeMapDiscoveryState>(
    () => ({
      shops: mapPins,
      userLocation: null,
      enableClustering: true,
      padding: {
        top: topOverlayHeight,
        right: 16,
        bottom: mapBottomPadding,
        left: 16
      },
      attributionBottomOffset:
        showPreviewStrip && carouselAccounts.length > 0
          ? activeBottomBase + 214
          : activeBottomBase + 86
    }),
    [
      activeBottomBase,
      carouselAccounts.length,
      mapBottomPadding,
      mapPins,
      showPreviewStrip,
      topOverlayHeight
    ]
  );

  const latestDiscoveryStateRef = useRef(discoveryState);
  latestDiscoveryStateRef.current = discoveryState;

  const buildInitialHtml = () => {
    const first = mappableAccounts[0];
    const initialRegion: FreeMapRegion =
      first && first.latitude != null && first.longitude != null
        ? {
            latitude: first.latitude,
            longitude: first.longitude,
            latitudeDelta: 0.12,
            longitudeDelta: 0.12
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

  const runOrQueueScript = useCallback((script: string) => {
    if (webReadyRef.current && webViewRef.current) {
      webViewRef.current.injectJavaScript(script);
    } else {
      pendingScriptsRef.current.push(script);
    }
  }, []);

  const animateToAccount = useCallback(
    (account: AdminMapAccountItem) => {
      if (!account.hasLocation || account.latitude == null || account.longitude == null) return;
      runOrQueueScript(
        buildFreeMapCommandScript('animateToRegion', {
          region: {
            latitude: account.latitude,
            longitude: account.longitude,
            latitudeDelta: 0.025,
            longitudeDelta: 0.025
          },
          durationMs: 350
        })
      );
    },
    [runOrQueueScript]
  );

  const fitAllMappableAccounts = useCallback(() => {
    if (mappableAccounts.length === 0) return;
    if (mappableAccounts.length === 1) {
      animateToAccount(mappableAccounts[0]);
      return;
    }
    runOrQueueScript(
      buildFreeMapCommandScript('fitToCoordinates', {
        coordinates: mappableAccounts.map(item => ({
          latitude: item.latitude!,
          longitude: item.longitude!
        })),
        options: {
          edgePadding: {
            top: topOverlayHeight + 16,
            right: 28,
            bottom: mapBottomPadding + 16,
            left: 28
          },
          animated: true
        }
      })
    );
  }, [animateToAccount, mapBottomPadding, mappableAccounts, runOrQueueScript, topOverlayHeight]);

  useEffect(() => {
    if (!webReadyRef.current || !webViewRef.current) return;
    webViewRef.current.injectJavaScript(buildFreeMapCommandScript('syncDiscovery', discoveryState));
  }, [discoveryState]);

  const filterKey = `${roleFilter}|${searchQuery.trim().toLowerCase()}`;
  const mappableSignature = useMemo(
    () => mappableAccounts.map(m => `${m.markerKey}@${m.latitude},${m.longitude}`).join(';'),
    [mappableAccounts]
  );

  useEffect(() => {
    if (mappableAccounts.length === 0) {
      hadZeroMarkersForFilterRef.current = true;
      return;
    }

    const filterChanged = lastFittedFilterRef.current !== filterKey;
    const markersAppeared = hadZeroMarkersForFilterRef.current;
    const shopLinkExpanded =
      lastSignatureRef.current !== mappableSignature &&
      mappableSignature.length > lastSignatureRef.current.length;

    if (filterChanged || markersAppeared || shopLinkExpanded) {
      lastFittedFilterRef.current = filterKey;
      hadZeroMarkersForFilterRef.current = false;
      lastSignatureRef.current = mappableSignature;
      fitAllMappableAccounts();
    }
  }, [filterKey, fitAllMappableAccounts, mappableAccounts.length, mappableSignature]);

  const handleSelectMarkerFromMap = useCallback(
    (markerKey: string, clusterMemberIds?: string[]) => {
      if (clusterMemberIds && clusterMemberIds.length > 1) {
        setActiveClusterKeys(clusterMemberIds);
      } else {
        setActiveClusterKeys(null);
      }
      lastSwipedKeyRef.current = markerKey;
      setSelectedMarkerKey(markerKey);
      setShowPreviewStrip(true);

      const pool =
        clusterMemberIds && clusterMemberIds.length > 1
          ? mappableAccounts.filter(item => clusterMemberIds.includes(item.markerKey))
          : mappableAccounts;
      const idx = pool.findIndex(item => item.markerKey === markerKey);
      if (idx >= 0) {
        setTimeout(() => {
          flatListRef.current?.scrollToIndex({
            index: idx,
            animated: true,
            viewPosition: 0
          });
        }, 40);
        animateToAccount(pool[idx]);
      }
    },
    [animateToAccount, mappableAccounts]
  );

  const handleMomentumScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (carouselAccounts.length === 0) return;
    const rawIndex = Math.round(e.nativeEvent.contentOffset.x / snapInterval);
    const clampedIndex = Math.max(0, Math.min(carouselAccounts.length - 1, rawIndex));
    const target = carouselAccounts[clampedIndex];
    if (target) {
      lastSwipedKeyRef.current = target.markerKey;
      setSelectedMarkerKey(target.markerKey);
      animateToAccount(target);
    }
  };

  const handleWebMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        shopId?: string;
        clusterMemberIds?: string[];
        message?: string;
      };
      if (msg.type === 'ready') {
        webReadyRef.current = true;
        setMapError(null);
        webViewRef.current?.injectJavaScript(
          buildFreeMapCommandScript('syncDiscovery', latestDiscoveryStateRef.current)
        );
        if (pendingScriptsRef.current.length > 0) {
          const queued = pendingScriptsRef.current.splice(0);
          queued.forEach(script => {
            webViewRef.current?.injectJavaScript(script);
          });
        }
        return;
      }
      if (msg.type === 'markerPress' && msg.shopId) {
        handleSelectMarkerFromMap(msg.shopId, msg.clusterMemberIds);
        return;
      }
      if (msg.type === 'error' && msg.message) {
        setMapError(msg.message);
      }
    } catch {
      // Ignore malformed payloads
    }
  };

  const handleRetryMap = () => {
    webReadyRef.current = false;
    pendingScriptsRef.current = [];
    lastFittedFilterRef.current = '';
    setMapError(null);
    setWebHtml(buildInitialHtml());
  };

  const renderMapLayer = (isExpanded: boolean) => (
    <View style={styles.flex}>
      {!mapSupported ? (
        <View
          style={[
            styles.unsupportedWrap,
            {
              paddingTop: topOverlayHeight + 16,
              paddingBottom: activeBottomBase + 16,
              backgroundColor: theme.colors.background
            }
          ]}
        >
          <EmptyState
            icon="map-outline"
            title="Map View Unavailable"
            subtitle="Interactive mobile map uses native WebView. Switch to List view or use Android/iOS."
            actionLabel="Switch to List View"
            onAction={() => {
              setFullScreen(false);
              onSwitchToList();
            }}
          />
        </View>
      ) : loading && mappableAccounts.length === 0 ? (
        <View
          style={[
            styles.unsupportedWrap,
            {
              paddingTop: topOverlayHeight + 16,
              paddingBottom: activeBottomBase + 16,
              backgroundColor: theme.colors.background
            }
          ]}
        >
          <LoadingSkeleton lines={5} height={22} />
        </View>
      ) : mapError ? (
        <View
          style={[
            styles.unsupportedWrap,
            {
              paddingTop: topOverlayHeight + 16,
              paddingBottom: activeBottomBase + 16,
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

      {/* Floating Top Search, Role Filters, Location Summary & List View Switcher */}
      <View
        pointerEvents="box-none"
        style={[styles.topOverlay, { top: isExpanded ? Math.max(insets.top, 8) + 8 : 12 }]}
      >
        {dataError ? (
          <ErrorBanner message={dataError} onRetry={onRefresh} style={styles.errorBanner} />
        ) : null}

        <View style={styles.searchRow}>
          <View style={styles.flex}>
            <SearchBar
              value={searchQuery}
              onChangeText={onChangeSearchQuery}
              placeholder="Search accounts by name, ID, shop or location..."
              accessibilityLabel="Search accounts on map"
              style={[styles.noMargin, theme.shadows.md]}
            />
          </View>

          <TouchableOpacity
            onPress={onRefresh}
            disabled={loading}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Refresh accounts map"
            style={[
              styles.circleBtn,
              theme.shadows.md,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderStrong
              }
            ]}
          >
            {loading ? (
              <ActivityIndicator size="small" color={theme.colors.accent} />
            ) : (
              <Ionicons name="refresh" size={18} color={theme.colors.text} />
            )}
          </TouchableOpacity>

          {!isExpanded ? (
            <IconButton
              icon="person-add-outline"
              variant="surface"
              accessibilityLabel="Provision new account"
              onPress={onOpenProvision}
              style={theme.shadows.md}
            />
          ) : (
            <IconButton
              icon="contract-outline"
              variant="surface"
              accessibilityLabel="Exit full-screen map"
              onPress={() => {
                webReadyRef.current = false;
                lastFittedFilterRef.current = '';
                setFullScreen(false);
              }}
              style={theme.shadows.md}
            />
          )}
        </View>

        <FilterChips
          options={roleFilterOptions}
          value={roleFilter}
          onChange={onChangeRoleFilter}
          scrollable
          style={styles.noMargin}
        />

        <View pointerEvents="box-none" style={styles.upperSubRow}>
          <View pointerEvents="box-none" style={styles.leftPills}>
            {missingLocationCount > 0 ? (
              <TouchableOpacity
                onPress={() => {
                  setFullScreen(false);
                  onSwitchToList({ onlyMissingLocation: true });
                }}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="View Missing Locations"
                style={[
                  styles.missingPill,
                  theme.shadows.md,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.borderStrong
                  }
                ]}
              >
                <Ionicons
                  name="location-outline"
                  size={14}
                  color={theme.colors.status.warning.solid}
                />
                <AppText variant="micro" weight="700" color="primary">
                  {missingLocationCount} missing GPS
                </AppText>
              </TouchableOpacity>
            ) : null}

            <View
              style={[
                styles.legendPill,
                theme.shadows.sm,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border
                }
              ]}
            >
              {(['customer', 'owner', 'staff', 'admin'] as const).map(rk => (
                <View
                  key={rk}
                  style={[styles.legendDot, { backgroundColor: getRolePinVisual(rk).color }]}
                />
              ))}
            </View>
          </View>

          <TouchableOpacity
            onPress={() => {
              setFullScreen(false);
              onSwitchToList();
            }}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Switch to List View"
            style={[
              styles.viewSwitchPill,
              theme.shadows.md,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderStrong
              }
            ]}
          >
            <Ionicons name="list-outline" size={16} color={theme.colors.text} />
            <AppText variant="caption" weight="700" color="primary">
              List View
            </AppText>
          </TouchableOpacity>
        </View>
      </View>

      {/* Right-edge Floating Recenter & Full-Screen Controls */}
      {mapSupported && !mapError ? (
        <View
          pointerEvents="box-none"
          style={[styles.rightControls, { bottom: rightControlsBottom }]}
        >
          <IconButton
            icon="scan-outline"
            variant="surface"
            accessibilityLabel="Fit all filtered account markers"
            onPress={fitAllMappableAccounts}
            style={theme.shadows.md}
          />
          {!isExpanded ? (
            <IconButton
              icon="expand-outline"
              variant="surface"
              accessibilityLabel="Open full-screen accounts map"
              onPress={() => {
                webReadyRef.current = false;
                lastFittedFilterRef.current = '';
                setFullScreen(true);
              }}
              style={theme.shadows.md}
            />
          ) : null}
        </View>
      ) : null}

      {/* Bottom Carousel of Mapped Account Cards */}
      {carouselAccounts.length === 0 ? (
        <View pointerEvents="box-none" style={[styles.emptyOverlay, { bottom: activeBottomBase }]}>
          <Card padding={14} style={styles.emptyCard}>
            <Ionicons name="people-outline" size={20} color={theme.colors.accent} />
            <AppText variant="body" weight="700" align="center">
              No mapped accounts match
            </AppText>
            <AppText variant="caption" color="secondary" align="center">
              {missingLocationCount > 0
                ? `${missingLocationCount} matching accounts are without GPS and visible in List View.`
                : 'Clear your search or switch the role filter.'}
            </AppText>
            {missingLocationCount > 0 ? (
              <Button
                label={`View ${missingLocationCount} Missing Locations`}
                variant="outline"
                size="sm"
                onPress={() => {
                  setFullScreen(false);
                  onSwitchToList({ onlyMissingLocation: true });
                }}
              />
            ) : null}
          </Card>
        </View>
      ) : showPreviewStrip ? (
        <View pointerEvents="box-none" style={[styles.carouselWrap, { bottom: activeBottomBase }]}>
          <View pointerEvents="box-none" style={styles.carouselHeaderRow}>
            {activeClusterKeys ? (
              <TouchableOpacity
                onPress={() => setActiveClusterKeys(null)}
                activeOpacity={0.85}
                style={[
                  styles.groupBannerPill,
                  theme.shadows.sm,
                  {
                    backgroundColor: theme.colors.ink,
                    borderColor: theme.colors.accent
                  }
                ]}
              >
                <AppText variant="micro" weight="700" color="onInk">
                  {carouselAccounts.length} at this pin · Show all
                </AppText>
                <Ionicons name="close" size={12} color={theme.colors.onInk} />
              </TouchableOpacity>
            ) : (
              <View />
            )}

            <TouchableOpacity
              onPress={() => setShowPreviewStrip(false)}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Hide account preview cards"
              style={[
                styles.dismissPreviewPill,
                theme.shadows.sm,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.borderStrong
                }
              ]}
            >
              <Ionicons name="close-outline" size={14} color={theme.colors.text} />
              <AppText variant="micro" weight="700" color="secondary">
                Hide Preview
              </AppText>
            </TouchableOpacity>
          </View>

          <FlatList
            ref={flatListRef}
            horizontal
            data={carouselAccounts}
            keyExtractor={item => item.markerKey}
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
              <AccountMapPreviewCard
                account={item}
                isSelected={item.markerKey === selectedMarkerKey}
                cardWidth={cardWidth}
                onPress={() => {
                  lastSwipedKeyRef.current = item.markerKey;
                  setSelectedMarkerKey(item.markerKey);
                  animateToAccount(item);
                }}
                onViewDetails={() => setDetailAccount(item)}
              />
            )}
          />
        </View>
      ) : (
        <View
          pointerEvents="box-none"
          style={[styles.showPreviewWrap, { bottom: activeBottomBase }]}
        >
          <Button
            label={`Show Account Cards (${carouselAccounts.length})`}
            variant="primary"
            size="sm"
            icon="albums-outline"
            onPress={() => setShowPreviewStrip(true)}
          />
        </View>
      )}
    </View>
  );

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      {!fullScreen ? renderMapLayer(false) : null}

      <Modal
        visible={fullScreen}
        animationType="slide"
        onRequestClose={() => {
          webReadyRef.current = false;
          lastFittedFilterRef.current = '';
          setFullScreen(false);
        }}
      >
        <SafeAreaView
          style={[styles.flex, { backgroundColor: theme.colors.background }]}
          edges={['left', 'right']}
        >
          {renderMapLayer(true)}
        </SafeAreaView>
      </Modal>

      <AccountOverviewDetailModal
        account={detailAccount}
        onClose={() => setDetailAccount(null)}
        onOpenDirectoryForAccount={acc => onSwitchToList({ focusSearchName: acc.fullName })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1
  },
  unsupportedWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20
  },
  topOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    gap: 10
  },
  errorBanner: {
    marginBottom: 2
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  noMargin: {
    marginBottom: 0
  },
  circleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  upperSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  leftPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
    flex: 1
  },
  missingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  legendPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 6
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4
  },
  viewSwitchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    minHeight: 34
  },
  rightControls: {
    position: 'absolute',
    right: 16,
    gap: 10,
    alignItems: 'center'
  },
  carouselWrap: {
    position: 'absolute',
    left: 0,
    right: 0
  },
  carouselHeaderRow: {
    paddingHorizontal: 16,
    marginBottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  groupBannerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1
  },
  dismissPreviewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1
  },
  carouselContent: {
    paddingHorizontal: 16
  },
  cardGap: {
    width: CARD_GAP
  },
  showPreviewWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center'
  },
  emptyOverlay: {
    position: 'absolute',
    left: 16,
    right: 16
  },
  emptyCard: {
    alignItems: 'center',
    gap: 6
  }
});
