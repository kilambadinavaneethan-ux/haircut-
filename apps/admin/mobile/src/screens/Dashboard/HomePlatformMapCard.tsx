import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  buildFreeMapCommandScript,
  buildFreeMapHtml,
  type FreeMapDiscoveryState,
  type FreeMapRegion,
  type FreeMapShopPin,
  type SalonType,
  Shop,
  UserRole
} from '@quickcut/shared';
import { AppText, Button, Card, FilterChips, ModalSheet, useTheme } from '@quickcut/ui';
import { type AdminMapAccountItem, getRolePinVisual } from '../../utils/accountMapUtils';
import { AccountMapPreviewCard } from '../Accounts/AccountMapPreviewCard';
import { AccountOverviewDetailModal } from '../Accounts/AccountOverviewDetailModal';

type MapSalonTypeFilter = 'all' | SalonType | 'unclassified';

const ROLE_OPTIONS: { key: 'all' | UserRole; label: string }[] = [
  { key: 'all', label: 'All Accounts' },
  { key: 'customer', label: 'Customers' },
  { key: 'owner', label: 'Salon Owners' },
  { key: 'staff', label: 'Staff' },
  { key: 'admin', label: 'Administrators' }
];

const SALON_TYPE_OPTIONS: { key: MapSalonTypeFilter; label: string }[] = [
  { key: 'all', label: 'All Salons' },
  { key: 'men', label: "Men's Salons" },
  { key: 'women', label: "Women's Salons" },
  { key: 'unisex', label: 'Unisex Salons' },
  { key: 'unclassified', label: 'Unclassified' }
];

const DEFAULT_REGION: FreeMapRegion = {
  latitude: 20.5937,
  longitude: 78.9629,
  latitudeDelta: 18,
  longitudeDelta: 18
};

interface HomePlatformMapCardProps {
  mappableAccounts: AdminMapAccountItem[];
  missingLocationCount: number;
  shops: Shop[];
  loading: boolean;
}

export function HomePlatformMapCard({
  mappableAccounts,
  missingLocationCount,
  shops,
  loading
}: HomePlatformMapCardProps) {
  const theme = useTheme();
  const mapSupported = Platform.OS !== 'web';
  const [mapReadyToMount, setMapReadyToMount] = useState(false);
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [salonTypeFilter, setSalonTypeFilter] = useState<MapSalonTypeFilter>('all');
  const [roleSheetOpen, setRoleSheetOpen] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<AdminMapAccountItem | null>(null);
  const [detailAccount, setDetailAccount] = useState<AdminMapAccountItem | null>(null);

  const webViewRef = useRef<WebView<unknown> | null>(null);
  const webReadyRef = useRef(false);
  const pendingScriptsRef = useRef<string[]>([]);

  // Lazy-mount WebView after initial dashboard paint for low-end Android smoothness
  useEffect(() => {
    const timer = setTimeout(() => setMapReadyToMount(true), 250);
    return () => clearTimeout(timer);
  }, []);

  const shopTypeById = useMemo(() => {
    const map = new Map<string, string | null | undefined>();
    for (const s of shops) {
      map.set(s.id, s.salon_type);
    }
    return map;
  }, [shops]);

  const filteredAccounts = useMemo(() => {
    return mappableAccounts.filter(acc => {
      if (roleFilter !== 'all' && acc.role !== roleFilter) return false;
      if (salonTypeFilter !== 'all' && acc.shopId) {
        const sType = shopTypeById.get(acc.shopId);
        if (salonTypeFilter === 'unclassified' && sType) return false;
        if (salonTypeFilter !== 'unclassified' && sType !== salonTypeFilter) return false;
      }
      return true;
    });
  }, [mappableAccounts, roleFilter, salonTypeFilter, shopTypeById]);

  const mapPins = useMemo<FreeMapShopPin[]>(() => {
    return filteredAccounts
      .filter(acc => acc.latitude != null && acc.longitude != null)
      .map(acc => {
        const pinVisual = getRolePinVisual(acc.role);
        const isSel = selectedAccount?.markerKey === acc.markerKey;
        return {
          id: acc.markerKey,
          name: acc.fullName,
          address: acc.shopAddress || acc.accountCode,
          latitude: acc.latitude as number,
          longitude: acc.longitude as number,
          statusLabel: `${pinVisual.label} · ${acc.accountCode}`,
          markerColor: pinVisual.color,
          isSelected: isSel,
          isDimmed: Boolean(selectedAccount && !isSel)
        };
      });
  }, [filteredAccounts, selectedAccount]);

  const initialRegion = useMemo<FreeMapRegion>(() => {
    if (mapPins.length === 0) return DEFAULT_REGION;
    const avgLat = mapPins.reduce((s, p) => s + p.latitude, 0) / mapPins.length;
    const avgLng = mapPins.reduce((s, p) => s + p.longitude, 0) / mapPins.length;
    return {
      latitude: avgLat,
      longitude: avgLng,
      latitudeDelta: 6,
      longitudeDelta: 6
    };
  }, [mapPins]);

  const discoveryState = useMemo<FreeMapDiscoveryState>(
    () => ({
      shops: mapPins,
      userLocation: null,
      enableClustering: true,
      padding: { top: 16, right: 16, bottom: 16, left: 16 },
      attributionBottomOffset: 8
    }),
    [mapPins]
  );

  const mapHtml = useMemo(
    () =>
      buildFreeMapHtml({
        mode: 'discovery',
        initialRegion,
        initialDiscoveryState: discoveryState,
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
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mapReadyToMount]
  );

  const sendScript = (script: string) => {
    if (!webReadyRef.current || !webViewRef.current) {
      pendingScriptsRef.current.push(script);
      return;
    }
    webViewRef.current.injectJavaScript(script);
  };

  useEffect(() => {
    if (!mapReadyToMount) return;
    sendScript(buildFreeMapCommandScript('syncDiscovery', discoveryState));
  }, [discoveryState, mapReadyToMount]);

  const handleWebMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data) as { type?: string; shopId?: string };
      if (msg.type === 'ready') {
        webReadyRef.current = true;
        for (const s of pendingScriptsRef.current) {
          webViewRef.current?.injectJavaScript(s);
        }
        pendingScriptsRef.current = [];
      } else if (msg.type === 'marker_press' && msg.shopId) {
        const found = filteredAccounts.find(a => a.markerKey === msg.shopId) ?? null;
        setSelectedAccount(found);
      }
    } catch {
      // ignore malformed messages
    }
  };

  const handleRecenter = () => {
    sendScript(buildFreeMapCommandScript('animateToRegion', { region: initialRegion }));
  };

  const selectedRoleLabel =
    ROLE_OPTIONS.find(r => r.key === roleFilter)?.label || 'All Accounts';

  return (
    <Card padding={14} style={styles.card}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.titleCol}>
          <AppText variant="subheading" weight="800">
            Platform Map
          </AppText>
          <AppText variant="micro" color="secondary">
            {filteredAccounts.length} mapped · {missingLocationCount} missing GPS
          </AppText>
        </View>
        <Button
          label="Full Screen"
          variant="outline"
          size="sm"
          icon="expand-outline"
          onPress={() => setFullScreen(true)}
        />
      </View>

      {/* Role Dropdown + Salon Type Chips */}
      <View style={styles.controlsRow}>
        <Pressable
          onPress={() => setRoleSheetOpen(true)}
          style={[
            styles.roleTrigger,
            {
              backgroundColor: theme.colors.surfaceMuted,
              borderColor: theme.colors.border,
              borderRadius: theme.radius.md
            }
          ]}
        >
          <AppText variant="caption" weight="700" numberOfLines={1}>
            {selectedRoleLabel}
          </AppText>
          <Ionicons name="chevron-down" size={14} color={theme.colors.textSecondary} />
        </Pressable>

        <View style={styles.salonChipsWrap}>
          <FilterChips
            scrollable
            options={SALON_TYPE_OPTIONS}
            value={salonTypeFilter}
            onChange={v => setSalonTypeFilter(v as MapSalonTypeFilter)}
          />
        </View>
      </View>

      {/* Legend */}
      <View style={styles.legendRow}>
        {(
          [
            { role: 'customer', label: 'Customer' },
            { role: 'owner', label: 'Owner' },
            { role: 'staff', label: 'Staff' },
            { role: 'admin', label: 'Admin' }
          ] as const
        ).map(item => {
          const v = getRolePinVisual(item.role);
          return (
            <View key={item.role} style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: v.color }]} />
              <AppText variant="micro" color="secondary">
                {item.label}
              </AppText>
            </View>
          );
        })}
      </View>

      {/* Map Preview */}
      {!mapSupported ? (
        <View style={[styles.mapFallback, { borderColor: theme.colors.border }]}>
          <AppText variant="caption" color="secondary">
            Interactive map preview is available on Android & iOS devices.
          </AppText>
        </View>
      ) : !mapReadyToMount || loading ? (
        <View style={[styles.mapPreview, { backgroundColor: theme.colors.surfaceMuted }]}>
          <AppText variant="caption" color="secondary">
            Loading platform map...
          </AppText>
        </View>
      ) : (
        <View style={[styles.mapPreview, { borderColor: theme.colors.border }]}>
          <WebView
            ref={webViewRef}
            source={{ html: mapHtml }}
            onMessage={handleWebMessage}
            javaScriptEnabled
            domStorageEnabled
            scrollEnabled={false}
            style={styles.webview}
          />
          <Pressable
            onPress={handleRecenter}
            accessibilityLabel="Recenter map"
            style={[
              styles.recenterBtn,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
            ]}
          >
            <Ionicons name="locate-outline" size={18} color={theme.colors.ink} />
          </Pressable>
        </View>
      )}

      {/* Read-only Selected Account Preview */}
      {selectedAccount ? (
        <AccountMapPreviewCard
          account={selectedAccount}
          isSelected
          onPress={() => setDetailAccount(selectedAccount)}
          onViewDetails={() => setDetailAccount(selectedAccount)}
        />
      ) : null}

      {/* Role Filter Sheet */}
      <ModalSheet
        visible={roleSheetOpen}
        onClose={() => setRoleSheetOpen(false)}
        title="Filter Map Accounts"
      >
        <View style={styles.sheetList}>
          {ROLE_OPTIONS.map(opt => (
            <Pressable
              key={opt.key}
              onPress={() => {
                setRoleFilter(opt.key);
                setRoleSheetOpen(false);
              }}
              style={[styles.sheetOption, { borderColor: theme.colors.border }]}
            >
              <AppText
                variant="body"
                weight={roleFilter === opt.key ? '700' : '500'}
                style={styles.flexOne}
              >
                {opt.label}
              </AppText>
              {roleFilter === opt.key ? (
                <Ionicons name="checkmark" size={18} color={theme.colors.ink} />
              ) : null}
            </Pressable>
          ))}
        </View>
      </ModalSheet>

      {/* Full Screen Map Modal */}
      <Modal
        visible={fullScreen}
        animationType="slide"
        onRequestClose={() => setFullScreen(false)}
      >
        <SafeAreaView style={[styles.fullModal, { backgroundColor: theme.colors.background }]}>
          <View style={[styles.fullHeader, { borderBottomColor: theme.colors.border }]}>
            <Pressable onPress={() => setFullScreen(false)} hitSlop={8} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color={theme.colors.text} />
            </Pressable>
            <AppText variant="subheading" weight="800" style={styles.flexOne}>
              Platform Map ({filteredAccounts.length})
            </AppText>
            <Button label="Recenter" variant="outline" size="sm" onPress={handleRecenter} />
          </View>
          {mapSupported ? (
            <WebView
              source={{ html: mapHtml }}
              onMessage={handleWebMessage}
              javaScriptEnabled
              domStorageEnabled
              style={styles.flexOne}
            />
          ) : null}
          {selectedAccount ? (
            <View style={styles.fullPreviewWrap}>
              <AccountMapPreviewCard
                account={selectedAccount}
                isSelected
                onPress={() => setDetailAccount(selectedAccount)}
                onViewDetails={() => setDetailAccount(selectedAccount)}
              />
            </View>
          ) : null}
        </SafeAreaView>
      </Modal>

      {/* Read-only Account Detail Modal */}
      <AccountOverviewDetailModal
        account={detailAccount}
        onClose={() => setDetailAccount(null)}
        onOpenDirectoryForAccount={() => {
          setDetailAccount(null);
          setFullScreen(false);
        }}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 10
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  titleCol: {
    flex: 1,
    gap: 2
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  roleTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    paddingHorizontal: 10,
    minHeight: 38
  },
  salonChipsWrap: {
    flex: 1
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4
  },
  mapPreview: {
    height: 240,
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center'
  },
  webview: {
    width: '100%',
    height: '100%'
  },
  recenterBtn: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  mapFallback: {
    height: 90,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16
  },
  sheetList: {
    gap: 8
  },
  sheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48
  },
  flexOne: {
    flex: 1
  },
  fullModal: {
    flex: 1
  },
  fullHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1
  },
  closeBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center'
  },
  fullPreviewWrap: {
    padding: 12
  }
});
