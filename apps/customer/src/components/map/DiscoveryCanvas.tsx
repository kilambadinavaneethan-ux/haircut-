import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, StyleSheet } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import {
  buildFreeMapCommandScript,
  buildFreeMapHtml,
  type FreeMapDiscoveryState,
  type FreeMapShopPin,
  OPENFREEMAP_DARK_STYLE_URL,
  OPENFREEMAP_LIBERTY_STYLE_URL
} from '@quickcut/shared';
import { useTheme } from '@quickcut/ui';
import {
  hasValidCoordinates,
  isMapViewSupported,
  type Coordinates,
  type ShopWithQueueInfo
} from '../../utils/geo';
import { markerStatus, type Viewport } from './mapResults';
import { cameraCommand, isViewport, regionFor, type CameraTarget } from './mapCamera';

type Tiles = 'loading' | 'ok' | 'error';
type Props = {
  shops: ShopWithQueueInfo[];
  selectedId: string | null;
  center: Coordinates | null;
  radius: number;
  gps: (Coordinates & { accuracy?: number }) | null;
  top: number;
  bottom: number;
  creditBottom: number;
  onCreditHeight: (height: number) => void;
  left: number;
  right: number;
  motion: boolean;
  camera: CameraTarget | null;
  retry: number;
  onTiles: (status: Tiles) => void;
  onSelect: (id: string) => void;
  onViewport: (v: Viewport) => void;
  onCluster: (ids: string[]) => void;
};

export const DiscoveryCanvas = memo(function DiscoveryCanvas(p: Props) {
  const { mode, colors } = useTheme();
  const dark = mode === 'dark';
  const web = useRef<WebView<unknown>>(null);
  const [ready, setReady] = useState(false);
  const styleUrl = dark ? OPENFREEMAP_DARK_STYLE_URL : OPENFREEMAP_LIBERTY_STYLE_URL;
  const palette = useMemo(
    () => ({
      background: colors.background,
      surface: colors.surface,
      ink: colors.ink,
      onInk: colors.onInk,
      accent: colors.accent,
      borderStrong: colors.borderStrong,
      textMuted: colors.textMuted,
      overlay: colors.overlay,
      isDark: dark
    }),
    [colors, dark]
  );
  const pins = useMemo(
    () =>
      p.shops.filter(hasValidCoordinates).map((shop): FreeMapShopPin => {
        const status = markerStatus(shop);
        return {
          id: shop.id,
          latitude: shop.latitude,
          longitude: shop.longitude,
          isSelected: shop.id === p.selectedId,
          isDimmed: !status.open,
          icon: status.open ? 'scissors' : 'clock',
          label: status.label,
          color: status.color
        };
      }),
    [p.shops, p.selectedId]
  );
  const state = useMemo<FreeMapDiscoveryState>(
    () => ({
      shops: pins,
      userLocation: p.gps,
      enableClustering: true,
      reducedMotion: !p.motion,
      padding: { top: p.top, bottom: p.bottom + 24, left: p.left + 16, right: p.right + 16 },
      attributionBottomOffset: p.creditBottom
    }),
    [pins, p.gps, p.motion, p.top, p.bottom, p.left, p.right, p.creditBottom]
  );
  // Only a failed document (not a tile error or new selection) needs another boot.
  const buildSource = React.useCallback(() => {
    return {
      html: buildFreeMapHtml({
        mode: 'discovery',
        customerDiscovery: true,
        initialRegion: regionFor(p.center, p.radius),
        initialDiscoveryState: state,
        styleUrl,
        theme: palette
      })
    };
  }, [p.center, p.radius, state, styleUrl, palette]);
  const [source, setSource] = useState(buildSource);
  const loadedDark = useRef(dark);
  const applied = useRef<CameraTarget | null>(null);
  const lastRetry = useRef(0);
  const { onTiles } = p;
  useEffect(() => {
    if (!isMapViewSupported() || ready) return;
    const timeout = setTimeout(() => onTiles('error'), 18000);
    return () => clearTimeout(timeout);
  }, [ready, source, onTiles]);
  useEffect(() => {
    if (p.retry === lastRetry.current) return;
    lastRetry.current = p.retry;
    onTiles('loading');
    if (ready) web.current?.injectJavaScript(buildFreeMapCommandScript('retryTiles', {}));
    else {
      loadedDark.current = dark;
      applied.current = null;
      const next = buildSource();
      if (next.html === source.html) web.current?.reload();
      else setSource(next);
    }
  }, [p.retry, ready, onTiles, buildSource, source, dark]);
  useEffect(() => {
    if (!ready) return;
    if (loadedDark.current !== dark) {
      loadedDark.current = dark;
      web.current?.injectJavaScript(
        buildFreeMapCommandScript('setTheme', { isDark: dark, styleUrl, theme: palette })
      );
    }
  }, [ready, dark, styleUrl, palette]);
  useEffect(() => {
    if (!ready) return;
    web.current?.injectJavaScript(buildFreeMapCommandScript('syncDiscovery', state));
  }, [ready, state]);
  useEffect(() => {
    const target = p.camera;
    if (!ready || !target || target === applied.current) return;
    applied.current = target;
    const cmd = cameraCommand(target, pins.find(pin => pin.isSelected) ?? null, p.motion);
    if (cmd) web.current?.injectJavaScript(buildFreeMapCommandScript(cmd.method, cmd.payload));
  }, [ready, p.camera, pins, p.motion]);
  function fail() {
    setReady(false);
    onTiles('error');
  }
  function handleMessage(e: WebViewMessageEvent) {
    try {
      const m = JSON.parse(e.nativeEvent.data);
      switch (m.type) {
        case 'ready':
          setReady(true);
          break;
        case 'creditHeight':
          if (Number.isFinite(m.height) && m.height > 0) p.onCreditHeight(m.height);
          break;
        case 'markerPress':
          if (typeof m.shopId === 'string') p.onSelect(m.shopId);
          break;
        case 'clusterPress':
          if (Array.isArray(m.clusterMemberIds)) p.onCluster(m.clusterMemberIds);
          break;
        case 'viewport':
          if (isViewport(m)) p.onViewport(m);
          break;
        case 'tiles':
          if (['loading', 'ok', 'error'].includes(m.status)) onTiles(m.status);
          break;
        case 'openUrl':
          if (typeof m.url === 'string' && /^https:\/\//.test(m.url))
            void Linking.openURL(m.url).catch(() => {});
          break;
        case 'error':
          fail();
          break;
      }
    } catch {
      /* Ignore invalid provider messages. */
    }
  }
  if (!isMapViewSupported()) return null;
  return (
    <WebView
      ref={web}
      source={source}
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}
      originWhitelist={['*']}
      cacheEnabled
      applicationNameForUserAgent="TrimlyCustomer/1.0"
      androidLayerType="hardware"
      scrollEnabled={false}
      bounces={false}
      overScrollMode="never"
      setSupportMultipleWindows={false}
      onMessage={handleMessage}
      onRenderProcessGone={fail}
      onContentProcessDidTerminate={fail}
      onError={fail}
    />
  );
});
