export interface FreeMapLatLng {
  latitude: number;
  longitude: number;
}

export interface FreeMapRegion extends FreeMapLatLng {
  latitudeDelta: number;
  longitudeDelta: number;
}

export interface FreeMapPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export type FreeMapPinIcon =
  'scissors' | 'person' | 'store' | 'shield' | 'cluster' | 'sparkles' | 'clock' | 'male' | 'female';

export interface FreeMapShopPin extends FreeMapLatLng {
  id: string;
  isSelected: boolean;
  isDimmed: boolean;
  icon?: FreeMapPinIcon;
  color?: string;
  statusColor?: string;
  genderBadge?: 'male' | 'female';
  label?: string;
  clusterCount?: number;
  clusterMemberIds?: string[];
}

export interface FreeMapThemeTokens {
  background: string;
  surface: string;
  ink: string;
  onInk: string;
  accent: string;
  borderStrong: string;
  textMuted: string;
  overlay: string;
  isDark?: boolean;
}

export interface FreeMapDiscoveryState {
  shops: FreeMapShopPin[];
  userLocation: (FreeMapLatLng & { accuracy?: number | null }) | null;
  reducedMotion?: boolean;
  padding: FreeMapPadding;
  attributionBottomOffset?: number;
  enableClustering?: boolean;
}

export interface FreeMapPickerState {
  pin: FreeMapLatLng | null;
  padding?: FreeMapPadding;
  attributionBottomOffset?: number;
}

export interface FreeMapHtmlOptions {
  mode: 'discovery' | 'picker';
  initialRegion: FreeMapRegion;
  theme: FreeMapThemeTokens;
  customerDiscovery?: boolean;
  initialDiscoveryState?: FreeMapDiscoveryState;
  initialPickerState?: FreeMapPickerState;
  styleUrl?: string;
}

export const OPENFREEMAP_LIBERTY_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const OPENFREEMAP_DARK_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';
export const LEAFLET_OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

const MAPLIBRE_VERSION = '4.7.1';
const LEAFLET_VERSION = '1.9.4';

function safeJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

export type FreeMapCommandMethod =
  | 'syncDiscovery'
  | 'syncPicker'
  | 'focusShop'
  | 'retryTiles'
  | 'animateToRegion'
  | 'fitToCoordinates'
  | 'pulseUserLocation'
  | 'setTheme';

/**
 * Serializes an imperative call into the WebView's `window.__qcMap` controller.
 */
export function buildFreeMapCommandScript(method: FreeMapCommandMethod, payload: unknown): string {
  return `window.__qcMap && window.__qcMap.${method}(${safeJson(payload)}); true;`;
}

/**
 * Generates a self-contained HTML page rendering MapLibre GL JS with OpenFreeMap vector
 * tiles (zero Google logo, zero API key) and automatic Leaflet + OpenStreetMap fallback
 * if WebGL is unavailable on the device WebView.
 */
export function buildFreeMapHtml(options: FreeMapHtmlOptions): string {
  const isDark = Boolean(options.theme.isDark);
  const styleUrl =
    options.styleUrl || (isDark ? OPENFREEMAP_DARK_STYLE_URL : OPENFREEMAP_LIBERTY_STYLE_URL);
  const { theme } = options;

  const customerDiscovery = options.mode === 'discovery' && !!options.customerDiscovery;
  const bootConfig = safeJson({
    customerDiscovery,
    mode: options.mode,
    initialRegion: options.initialRegion,
    styleUrl,
    lightStyleUrl: OPENFREEMAP_LIBERTY_STYLE_URL,
    darkStyleUrl: OPENFREEMAP_DARK_STYLE_URL,
    isDark,
    discoveryState: options.initialDiscoveryState || {
      shops: [],
      userLocation: null,
      padding: { top: 0, right: 0, bottom: 0, left: 0 }
    },
    pickerState: options.initialPickerState || {
      pin: null,
      padding: { top: 0, right: 0, bottom: 0, left: 0 }
    }
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.css" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.css" />
  <style>
    :root {
      --qc-bg: ${theme.background};
      --qc-surface: ${theme.surface};
      --qc-ink: ${theme.ink};
      --qc-on-ink: ${theme.onInk};
      --qc-accent: ${theme.accent};
      --qc-border-strong: ${theme.borderStrong};
      --qc-text-muted: ${theme.textMuted};
      --qc-overlay: ${theme.overlay};
      --qc-attrib-bottom: 10px;
    }

    * {
      box-sizing: border-box;
      -webkit-tap-highlight-color: transparent;
      user-select: none;
      -webkit-user-select: none;
    }

    html, body, #map {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: var(--qc-bg);
      touch-action: none;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    }

    .qc-shop-marker {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      touch-action: manipulation;
    }

    .qc-shop-marker.is-dimmed {
      opacity: 0.65;
    }

    .qc-shop-circle {
      position: relative;
      width: 34px;
      height: 34px;
      border-radius: 17px;
      background: var(--qc-ink);
      border: 2px solid var(--qc-surface);
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--qc-on-ink);
      box-shadow: 0 3px 8px var(--qc-overlay);
    }

    .qc-status-dot {
      position: absolute;
      top: -2px;
      right: -2px;
      width: 11px;
      height: 11px;
      border-radius: 6px;
      border: 1.5px solid #FFFFFF;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.28);
    }

    .qc-gender-badge {
      position: absolute;
      bottom: -3px;
      right: -3px;
      width: 15px;
      height: 15px;
      border-radius: 8px;
      border: 1.5px solid #FFFFFF;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #FFFFFF;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.28);
    }

    .qc-gender-badge svg {
      width: 9px !important;
      height: 9px !important;
    }

    .qc-shop-marker.is-selected .qc-shop-circle {
      width: 42px;
      height: 42px;
      border-radius: 21px;
      border: 3px solid var(--qc-accent);
      box-shadow: 0 0 0 2px var(--qc-ink), 0 4px 10px var(--qc-overlay);
    }

    .qc-shop-circle svg {
      width: 16px;
      height: 16px;
      display: block;
    }

    .qc-shop-marker.is-selected .qc-shop-circle svg {
      width: 19px;
      height: 19px;
    }

    html.qc-is-dark .qc-shop-circle {
      border-color: #21130D;
      color: #21130D;
      box-shadow: 0 0 0 1.5px #E4BA68, 0 3px 10px rgba(0, 0, 0, 0.55);
    }

    html.qc-is-dark .qc-shop-marker.is-dimmed .qc-shop-circle {
      color: #D8C8BD;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
    }

    html.qc-is-dark .qc-cluster-circle {
      background: #241914;
      border: 2.5px solid #E4BA68;
      color: #E4BA68;
      box-shadow: 0 3px 12px rgba(0, 0, 0, 0.6);
    }

    .qc-cluster-circle {
      min-width: 36px;
      height: 36px;
      padding: 0 8px;
      border-radius: 18px;
      background: var(--qc-ink);
      border: 2.5px solid var(--qc-surface);
      color: var(--qc-on-ink);
      font-size: 13px;
      font-weight: 800;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 3px 10px var(--qc-overlay);
    }

    .qc-shop-marker.is-selected .qc-cluster-circle {
      min-width: 42px;
      height: 42px;
      border-radius: 21px;
      border: 3px solid var(--qc-accent);
    }

    .qc-shop-tail {
      width: 0;
      height: 0;
      border-left: 6px solid transparent;
      border-right: 6px solid transparent;
      border-top: 8px solid var(--qc-accent);
      margin-top: -1px;
    }

    .qc-user-marker {
      position: relative;
      width: 24px;
      height: 24px;
      overflow: visible;
      pointer-events: none;
    }

    .qc-user-pulse {
      position: absolute;
      top: 0;
      right: 0;
      bottom: 0;
      left: 0;
      border-radius: 50%;
      background: var(--qc-accent);
      opacity: 0;
      animation: qc-user-breathe 2.4s ease-out infinite;
      pointer-events: none;
    }

    .qc-user-ping {
      position: absolute;
      top: 0;
      right: 0;
      bottom: 0;
      left: 0;
      border-radius: 50%;
      border: 2.5px solid var(--qc-accent);
      background: var(--qc-accent);
      opacity: 0;
      pointer-events: none;
    }

    .qc-user-marker.is-pinging .qc-user-ping {
      animation: qc-user-ripple 1.4s cubic-bezier(0.16, 1, 0.3, 1) 1 forwards;
    }

    .qc-user-marker.is-pinging .qc-user-ping.is-delayed {
      animation: qc-user-ripple 1.4s cubic-bezier(0.16, 1, 0.3, 1) 0.28s 1 forwards;
    }

    .qc-user-core {
      position: relative;
      z-index: 2;
      width: 24px;
      height: 24px;
      border-radius: 12px;
      background: var(--qc-surface);
      border: 2px solid var(--qc-border-strong);
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 2px 6px var(--qc-overlay);
    }

    .qc-user-dot {
      width: 10px;
      height: 10px;
      border-radius: 5px;
      background: var(--qc-ink);
    }

    html.qc-is-dark .qc-user-core {
      background: #241914;
      border: 2.5px solid #E4BA68;
      box-shadow: 0 0 0 3px rgba(228, 186, 104, 0.3), 0 2px 8px rgba(0, 0, 0, 0.55);
    }

    html.qc-is-dark .qc-user-dot {
      background: #FFE296;
      box-shadow: 0 0 6px rgba(255, 226, 150, 0.75);
    }

    html.qc-is-dark .qc-user-pulse {
      background: #E4BA68;
    }

    .qc-user-marker.is-pinging .qc-user-dot {
      animation: qc-user-dot-pop 0.65s cubic-bezier(0.34, 1.56, 0.64, 1) 1;
    }

    @keyframes qc-user-breathe {
      0% {
        transform: scale(1);
        opacity: 0.45;
      }
      70% {
        transform: scale(2.2);
        opacity: 0;
      }
      100% {
        transform: scale(2.2);
        opacity: 0;
      }
    }

    @keyframes qc-user-ripple {
      0% {
        transform: scale(0.95);
        opacity: 0.72;
      }
      100% {
        transform: scale(3.4);
        opacity: 0;
      }
    }

    @keyframes qc-user-dot-pop {
      0% {
        transform: scale(1);
      }
      40% {
        transform: scale(1.45);
      }
      75% {
        transform: scale(0.9);
      }
      100% {
        transform: scale(1);
      }
    }

    .qc-picker-marker {
      display: flex;
      flex-direction: column;
      align-items: center;
      cursor: grab;
      touch-action: none;
    }

    .qc-picker-head {
      width: 34px;
      height: 34px;
      border-radius: 17px;
      background: var(--qc-ink);
      border: 3px solid var(--qc-accent);
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 3px 10px var(--qc-overlay);
    }

    .qc-picker-core {
      width: 10px;
      height: 10px;
      border-radius: 5px;
      background: var(--qc-on-ink);
    }

    .qc-picker-tail {
      width: 0;
      height: 0;
      border-left: 6px solid transparent;
      border-right: 6px solid transparent;
      border-top: 9px solid var(--qc-accent);
      margin-top: -1px;
    }

    .maplibregl-ctrl-bottom-left,
    .leaflet-bottom.leaflet-left {
      bottom: var(--qc-attrib-bottom, 10px) !important;
      left: 12px !important;
      right: auto !important;
      margin: 0 !important;
      z-index: 5 !important;
    }

    .maplibregl-ctrl-attrib.maplibregl-compact {
      margin: 0 !important;
      background: var(--qc-surface) !important;
      color: var(--qc-text-muted) !important;
      border: 1px solid var(--qc-border-strong) !important;
      opacity: 0.9;
      min-height: 22px !important;
    }

    .maplibregl-ctrl-attrib a,
    .leaflet-control-attribution a {
      color: var(--qc-ink) !important;
      text-decoration: none !important;
    }

    .leaflet-control-attribution {
      margin: 0 !important;
      background: var(--qc-surface) !important;
      color: var(--qc-text-muted) !important;
      font-size: 9px !important;
      padding: 2px 6px !important;
      border-radius: 999px !important;
      opacity: 0.9;
    }

    .leaflet-div-icon {
      background: transparent !important;
      border: none !important;
    }
    ${customerDiscovery ? CUSTOMER_STYLES : ''}
  </style>
</head>
<body>
  <div id="map"></div>
  ${customerDiscovery ? CUSTOMER_CREDITS : ''}
  <script src="https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.js"></script>
  <script src="https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.js"></script>
  <script>
    (function () {
      var BOOT = ${bootConfig};
      if (BOOT.customerDiscovery) document.documentElement.classList.add('qc-customer');
      var SCISSORS_SVG =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' +
        '<circle cx="6" cy="6" r="3"></circle>' +
        '<circle cx="6" cy="18" r="3"></circle>' +
        '<line x1="20" y1="4" x2="8.12" y2="15.88"></line>' +
        '<line x1="14.47" y1="14.48" x2="20" y2="20"></line>' +
        '<line x1="8.12" y1="8.12" x2="12" y2="12"></line>' +
        '</svg>';
      var PERSON_SVG =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' +
        '<circle cx="12" cy="8" r="4"></circle>' +
        '<path d="M4 20c0-4 3.6-6 8-6s8 2 8 6"></path>' +
        '</svg>';
      var STORE_SVG =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M3 9l1.5-5h15L21 9"></path>' +
        '<path d="M4 9v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9"></path>' +
        '<path d="M9 20v-6h6v6"></path>' +
        '</svg>';
      var SHIELD_SVG =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>' +
        '<path d="M9 12l2 2 4-4"></path>' +
        '</svg>';
      var SPARKLES_SVG =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"></path>' +
        '<path d="M5 3v4"></path><path d="M3 5h4"></path><path d="M19 17v4"></path><path d="M17 19h4"></path>' +
        '</svg>';
      var CLOCK_SVG =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' +
        '<circle cx="12" cy="12" r="9"></circle>' +
        '<polyline points="12 7 12 12 15.5 14"></polyline>' +
        '</svg>';
      var MALE_SVG =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' +
        '<circle cx="10" cy="14" r="5"></circle>' +
        '<path d="M19 5l-5.4 5.4"></path>' +
        '<path d="M15 5h4v4"></path>' +
        '</svg>';
      var FEMALE_SVG =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' +
        '<circle cx="12" cy="9" r="5"></circle>' +
        '<path d="M12 14v7"></path>' +
        '<path d="M9 18h6"></path>' +
        '</svg>';
      var PIN_ICONS = {
        scissors: SCISSORS_SVG,
        person: PERSON_SVG,
        store: STORE_SVG,
        shield: SHIELD_SVG,
        sparkles: SPARKLES_SVG,
        clock: CLOCK_SVG,
        male: MALE_SVG,
        female: FEMALE_SVG
      };

      function safePinColor(color) {
        return typeof color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : '';
      }

      function clusterPinsForZoom(pins, zoom, enableClustering) {
        if (!enableClustering || !pins || pins.length <= 1) return pins || [];
        var z = typeof zoom === 'number' && isFinite(zoom) ? zoom : 10;
        if (z >= 15.8) return pins;
        var scale = 256 * Math.pow(2, z);
        var cellSize = 56;
        var buckets = new Map();

        for (var i = 0; i < pins.length; i++) {
          var p = pins[i];
          var sinLat = Math.sin((p.latitude * Math.PI) / 180);
          sinLat = Math.max(-0.9999, Math.min(0.9999, sinLat));
          var px = ((p.longitude + 180) / 360) * scale;
          var py = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
          var key = Math.floor(px / cellSize) + ':' + Math.floor(py / cellSize);
          var list = buckets.get(key);
          if (!list) {
            list = [];
            buckets.set(key, list);
          }
          list.push(p);
        }

        var result = [];
        buckets.forEach(function (group) {
          if (group.length === 1) {
            result.push(group[0]);
            return;
          }
          var sumLat = 0;
          var sumLng = 0;
          var minLat = Infinity;
          var maxLat = -Infinity;
          var minLng = Infinity;
          var maxLng = -Infinity;
          var anySelected = false;
          var memberIds = [];
          for (var j = 0; j < group.length; j++) {
            var item = group[j];
            sumLat += item.latitude;
            sumLng += item.longitude;
            if (item.latitude < minLat) minLat = item.latitude;
            if (item.latitude > maxLat) maxLat = item.latitude;
            if (item.longitude < minLng) minLng = item.longitude;
            if (item.longitude > maxLng) maxLng = item.longitude;
            if (item.isSelected) anySelected = true;
            memberIds.push(item.id);
          }
          result.push({
            id: 'cluster:' + memberIds[0],
            latitude: sumLat / group.length,
            longitude: sumLng / group.length,
            isSelected: anySelected,
            isDimmed: false,
            icon: 'cluster',
            clusterCount: group.length,
            clusterMemberIds: memberIds,
            clusterBounds: { south: minLat, north: maxLat, west: minLng, east: maxLng }
          });
        });
        return result;
      }

      function postMessageToRN(payload) {
        try {
          if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
            window.ReactNativeWebView.postMessage(JSON.stringify(payload));
          } else if (window.parent && window.parent !== window && window.parent.postMessage) {
            window.parent.postMessage({ __qcFreeMap: true, payload: payload }, '*');
          }
        } catch (_err) {
          // Ignore messaging failure outside ReactNativeWebView
        }
      }

      document.addEventListener('click', function (ev) {
        var anchor = ev.target && ev.target.closest ? ev.target.closest('a') : null;
        if (anchor && anchor.href && /^https?:/i.test(anchor.href)) {
          ev.preventDefault();
          postMessageToRN({ type: 'openUrl', url: anchor.href });
        }
      });

      function normalizePadding(pad) {
        if (!pad) return { top: 0, right: 0, bottom: 0, left: 0 };
        return {
          top: Number(pad.top) || 0,
          right: Number(pad.right) || 0,
          bottom: Number(pad.bottom) || 0,
          left: Number(pad.left) || 0
        };
      }

      function clampPaddingForViewport(pad) {
        var p = normalizePadding(pad);
        var h = window.innerHeight || 600;
        var w = window.innerWidth || 360;
        var maxV = Math.max(0, h - 48);
        var sumV = p.top + p.bottom;
        if (sumV > maxV && sumV > 0) {
          var scaleV = maxV / sumV;
          p.top = Math.floor(p.top * scaleV);
          p.bottom = Math.floor(p.bottom * scaleV);
        }
        var maxH = Math.max(0, w - 48);
        var sumH = p.left + p.right;
        if (sumH > maxH && sumH > 0) {
          var scaleH = maxH / sumH;
          p.left = Math.floor(p.left * scaleH);
          p.right = Math.floor(p.right * scaleH);
        }
        return p;
      }

      function mergePadding(basePad, extraPad) {
        var b = normalizePadding(basePad);
        var e = normalizePadding(extraPad);
        return clampPaddingForViewport({
          top: Math.max(b.top, e.top),
          right: Math.max(b.right, e.right),
          bottom: Math.max(b.bottom, e.bottom),
          left: Math.max(b.left, e.left)
        });
      }

      function setAttribBottomOffset(offset) {
        var val = Math.max(BOOT.customerDiscovery ? 0 : 8, Number(offset) || 10);
        document.documentElement.style.setProperty('--qc-attrib-bottom', val + 'px');
      }

      function createShopElement(shop, onClick) {
        var el = document.createElement('div');
        el.className = 'qc-shop-marker' + (shop.isSelected ? ' is-selected' : '') + (shop.isDimmed ? ' is-dimmed' : '');
        el.style.zIndex = shop.isSelected ? (BOOT.customerDiscovery ? '40' : '20') : shop.isDimmed ? '1' : '10';

        if (shop.clusterCount && shop.clusterCount > 1) {
          var badge = document.createElement('div');
          badge.className = 'qc-cluster-circle';
          badge.textContent = String(shop.clusterCount);
          el.appendChild(badge);
        } else {
          var circle = document.createElement('div');
          circle.className = 'qc-shop-circle';
          var customColor = safePinColor(shop.color);
          if (customColor) {
            circle.style.background = customColor;
            circle.style.borderColor = shop.isSelected ? 'var(--qc-accent)' : '#FFFFFF';
          }
          circle.innerHTML = PIN_ICONS[shop.icon] || SCISSORS_SVG;
          if (BOOT.customerDiscovery && shop.label) {
            circle.classList.add('has-label');
            circle.appendChild(document.createTextNode(shop.label));
          }
          var statusDotColor = safePinColor(shop.statusColor);
          if (statusDotColor) {
            var dot = document.createElement('span');
            dot.className = 'qc-status-dot';
            dot.style.background = statusDotColor;
            circle.appendChild(dot);
          }
          if (shop.genderBadge === 'male' || shop.genderBadge === 'female') {
            var gBadge = document.createElement('span');
            gBadge.className = 'qc-gender-badge';
            gBadge.style.background = shop.genderBadge === 'male' ? '#2563EB' : '#DB2777';
            gBadge.innerHTML = shop.genderBadge === 'male' ? MALE_SVG : FEMALE_SVG;
            circle.appendChild(gBadge);
          }
          el.appendChild(circle);
        }

        if (shop.isSelected) {
          var tail = document.createElement('div');
          tail.className = 'qc-shop-tail';
          el.appendChild(tail);
        }

        el.addEventListener('click', function (ev) {
          ev.stopPropagation();
          onClick(shop);
        });

        return el;
      }

      function createUserElement() {
        var el = document.createElement('div');
        el.className = 'qc-user-marker';
        el.style.zIndex = '30';

        var pulse = document.createElement('div');
        pulse.className = 'qc-user-pulse';
        el.appendChild(pulse);

        var ping1 = document.createElement('div');
        ping1.className = 'qc-user-ping';
        el.appendChild(ping1);

        var ping2 = document.createElement('div');
        ping2.className = 'qc-user-ping is-delayed';
        el.appendChild(ping2);

        var core = document.createElement('div');
        core.className = 'qc-user-core';
        var dot = document.createElement('div');
        dot.className = 'qc-user-dot';
        core.appendChild(dot);
        el.appendChild(core);

        return el;
      }

      function createPickerElement() {
        var el = document.createElement('div');
        el.className = 'qc-picker-marker';
        el.style.zIndex = '25';
        var head = document.createElement('div');
        head.className = 'qc-picker-head';
        var core = document.createElement('div');
        core.className = 'qc-picker-core';
        head.appendChild(core);
        var tail = document.createElement('div');
        tail.className = 'qc-picker-tail';
        el.appendChild(head);
        el.appendChild(tail);
        return el;
      }

      function regionToZoom(region) {
        var lngD = Math.max(Number(region.longitudeDelta) || 0.03, 0.0005);
        var raw = Math.log2(320 / lngD);
        return Math.max(2, Math.min(17.5, raw));
      }

      function regionToBoundsPairs(region) {
        var latD = Math.max(Number(region.latitudeDelta) || 0.03, 0.001);
        var lngD = Math.max(Number(region.longitudeDelta) || 0.03, 0.001);
        return {
          south: region.latitude - latD / 2,
          west: region.longitude - lngD / 2,
          north: region.latitude + latD / 2,
          east: region.longitude + lngD / 2
        };
      }

      function computeBoundsFromCoords(coords) {
        var minLat = Infinity;
        var maxLat = -Infinity;
        var minLng = Infinity;
        var maxLng = -Infinity;
        for (var i = 0; i < coords.length; i++) {
          var c = coords[i];
          if (typeof c.latitude !== 'number' || typeof c.longitude !== 'number') continue;
          if (c.latitude < minLat) minLat = c.latitude;
          if (c.latitude > maxLat) maxLat = c.latitude;
          if (c.longitude < minLng) minLng = c.longitude;
          if (c.longitude > maxLng) maxLng = c.longitude;
        }
        if (!isFinite(minLat)) return null;
        return { south: minLat, west: minLng, north: maxLat, east: maxLng };
      }

      ${customerDiscovery ? CUSTOMER_SCRIPT : ''}

      function initMapLibre() {
        // MapLibre 4.7.1 does not export the older supported() helper. Let
        // the constructor test WebGL for the opt-in Customer map.
        if (typeof maplibregl === 'undefined' ||
            (typeof maplibregl.supported === 'function' ? !maplibregl.supported() : !BOOT.customerDiscovery)) {
          return false;
        }

        var currentPadding = clampPaddingForViewport(
          BOOT.mode === 'discovery' ? BOOT.discoveryState.padding : BOOT.pickerState.padding
        );

        var map = new maplibregl.Map({
          container: 'map',
          style: BOOT.styleUrl,
          center: [BOOT.initialRegion.longitude, BOOT.initialRegion.latitude],
          zoom: BOOT.customerDiscovery ? discoveryZoom(BOOT.initialRegion, currentPadding, true) : regionToZoom(BOOT.initialRegion),
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          cancelPendingTileRequestsWhileZooming: !BOOT.customerDiscovery
        });

        if (!BOOT.customerDiscovery) {
          map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
        }
        map.setPadding(currentPadding);
        window.addEventListener('resize', function () {
          map.resize();
        });

        var shopMarkers = new Map();
        var userMarker = null;
        var userMarkerEl = null;
        var pendingUserPulse = false;
        var userPulseTimer = null;
        var pickerMarker = null;

        function triggerUserPulse() {
          if (!userMarkerEl) {
            pendingUserPulse = true;
            return;
          }
          pendingUserPulse = false;
          userMarkerEl.classList.remove('is-pinging');
          void userMarkerEl.offsetWidth;
          userMarkerEl.classList.add('is-pinging');
          if (userPulseTimer) {
            clearTimeout(userPulseTimer);
          }
          userPulseTimer = setTimeout(function () {
            if (userMarkerEl) {
              userMarkerEl.classList.remove('is-pinging');
            }
            userPulseTimer = null;
          }, 1850);
        }

        var lastDiscoveryState = null;
        var customer = BOOT.customerDiscovery && customerController(map, true, currentPadding, map, function () {
          map.setStyle(currentStyleUrl, { diff: false });
        });

        function handlePinOrClusterClick(shop) {
          if (customer && shop.clusterCount > 1) return customer.cluster(shop);
          if (shop.clusterCount && shop.clusterCount > 1 && shop.clusterBounds) {
            var b = shop.clusterBounds;
            var spanLat = b.north - b.south;
            var spanLng = b.east - b.west;
            var z = map.getZoom();
            if ((spanLat < 0.0004 && spanLng < 0.0004) || z >= 15.5) {
              postMessageToRN({
                type: 'markerPress',
                shopId: shop.clusterMemberIds && shop.clusterMemberIds[0],
                clusterMemberIds: shop.clusterMemberIds || []
              });
              return;
            }
            if (spanLat < 0.002 && spanLng < 0.002) {
              map.easeTo({
                center: [shop.longitude, shop.latitude],
                zoom: Math.min(z + 3, 16.5),
                padding: currentPadding,
                duration: 380
              });
            } else {
              map.fitBounds(
                [
                  [b.west, b.south],
                  [b.east, b.north]
                ],
                { padding: mergePadding(currentPadding, { top: 24, right: 24, bottom: 24, left: 24 }), duration: 400, maxZoom: 16.5 }
              );
            }
            return;
          }
          postMessageToRN({ type: 'markerPress', shopId: shop.id });
        }

        function upsertShopMarker(shop) {
          var existing = shopMarkers.get(shop.id);
          if (
            existing &&
            existing.isSelected === shop.isSelected &&
            existing.isDimmed === shop.isDimmed &&
            existing.icon === (shop.icon || 'scissors') &&
            existing.color === (shop.color || '') &&
            existing.statusColor === (shop.statusColor || '') &&
            existing.genderBadge === (shop.genderBadge || '') &&
            existing.clusterCount === (shop.clusterCount || 1) &&
            (!customer || (existing.label === shop.label &&
              existing.members === (shop.clusterMemberIds || []).join(',') &&
              existing.identical === shop.identical &&
              (!shop.clusterCount || (existing.latitude === shop.latitude && existing.longitude === shop.longitude))))
          ) {
            if (
              existing.latitude !== shop.latitude ||
              existing.longitude !== shop.longitude
            ) {
              existing.marker.setLngLat([shop.longitude, shop.latitude]);
              existing.latitude = shop.latitude;
              existing.longitude = shop.longitude;
            }
            return;
          }

          if (existing) {
            existing.marker.remove();
            shopMarkers.delete(shop.id);
          }

          var el = createShopElement(shop, handlePinOrClusterClick);

          var marker = new maplibregl.Marker({
            element: el,
            anchor: shop.isSelected ? 'bottom' : 'center'
          })
            .setLngLat([shop.longitude, shop.latitude])
            .addTo(map);

          shopMarkers.set(shop.id, {
            marker: marker,
            isSelected: shop.isSelected,
            isDimmed: shop.isDimmed,
            icon: shop.icon || 'scissors',
            color: shop.color || '',
            statusColor: shop.statusColor || '',
            genderBadge: shop.genderBadge || '',
            clusterCount: shop.clusterCount || 1,
            label: shop.label,
            members: (shop.clusterMemberIds || []).join(','),
            identical: shop.identical,
            latitude: shop.latitude,
            longitude: shop.longitude
          });
        }

        function renderDiscoveryMarkers(state) {
          var rawShops = state.shops || [];
          var shops = customer
            ? customerPins(rawShops, map.getZoom(), true, state.enableClustering !== false)
            : state.enableClustering ? clusterPinsForZoom(rawShops, map.getZoom(), true) : rawShops;
          var nextIds = new Set();
          for (var i = 0; i < shops.length; i++) {
            nextIds.add(shops[i].id);
            upsertShopMarker(shops[i]);
          }

          shopMarkers.forEach(function (entry, id) {
            if (!nextIds.has(id)) {
              entry.marker.remove();
              shopMarkers.delete(id);
            }
          });
        }

        function syncDiscovery(state) {
          if (!state) return;
          lastDiscoveryState = state;
          var rawPad = normalizePadding(state.padding);
          currentPadding = clampPaddingForViewport(rawPad);
          if (customer) customer.sync(currentPadding, state);
          else map.setPadding(currentPadding);
          setAttribBottomOffset(
            state.attributionBottomOffset != null
              ? state.attributionBottomOffset
              : rawPad.bottom
          );

          renderDiscoveryMarkers(state);

          if (state.userLocation) {
            if (!userMarker) {
              userMarkerEl = createUserElement();
              userMarker = new maplibregl.Marker({
                element: userMarkerEl,
                anchor: 'center'
              })
                .setLngLat([state.userLocation.longitude, state.userLocation.latitude])
                .addTo(map);
              if (pendingUserPulse) {
                triggerUserPulse();
              }
            } else {
              userMarker.setLngLat([state.userLocation.longitude, state.userLocation.latitude]);
              if (pendingUserPulse) {
                triggerUserPulse();
              }
            }
          } else if (userMarker) {
            userMarker.remove();
            userMarker = null;
            userMarkerEl = null;
          }
          if (customer) customer.accuracy(userMarkerEl, state.userLocation);
        }

        map.on('zoomend', function () {
          if (customer && lastDiscoveryState) {
            customer.accuracy(userMarkerEl, lastDiscoveryState.userLocation);
            renderDiscoveryMarkers(lastDiscoveryState);
            return;
          }
          if (lastDiscoveryState && lastDiscoveryState.enableClustering) {
            renderDiscoveryMarkers(lastDiscoveryState);
          }
        });

        map.on('moveend', function () {
          if (customer) return;
          if (lastDiscoveryState && lastDiscoveryState.enableClustering) {
            renderDiscoveryMarkers(lastDiscoveryState);
          }
        });

        function setPickerPin(pin) {
          if (!pin) {
            if (pickerMarker) {
              pickerMarker.remove();
              pickerMarker = null;
            }
            return;
          }
          if (!pickerMarker) {
            pickerMarker = new maplibregl.Marker({
              element: createPickerElement(),
              anchor: 'bottom',
              draggable: true
            })
              .setLngLat([pin.longitude, pin.latitude])
              .addTo(map);

            pickerMarker.on('dragend', function () {
              var lngLat = pickerMarker.getLngLat();
              postMessageToRN({
                type: 'pickCoordinate',
                latitude: lngLat.lat,
                longitude: lngLat.lng
              });
            });
          } else {
            pickerMarker.setLngLat([pin.longitude, pin.latitude]);
          }
        }

        function syncPicker(state) {
          if (!state) return;
          if (state.padding) {
            currentPadding = clampPaddingForViewport(state.padding);
            map.setPadding(currentPadding);
          }
          setAttribBottomOffset(
            state.attributionBottomOffset != null ? state.attributionBottomOffset : 8
          );
          setPickerPin(state.pin);
        }

        map.on('movestart', function (e) {
          if (e && e.originalEvent) {
            postMessageToRN({ type: 'userPan' });
          }
        });

        if (BOOT.mode === 'picker') {
          map.on('click', function (e) {
            var nextPin = { latitude: e.lngLat.lat, longitude: e.lngLat.lng };
            setPickerPin(nextPin);
            postMessageToRN({
              type: 'pickCoordinate',
              latitude: nextPin.latitude,
              longitude: nextPin.longitude
            });
          });
        } else {
          map.on('click', function () {
            postMessageToRN({ type: 'mapPress' });
          });
        }

        var currentStyleUrl = BOOT.styleUrl;
        var darkStyleFailed = false;
        var darkStyleTimer = null;
        var darkStyleErrorCount = 0;

        if (BOOT.isDark) {
          document.documentElement.classList.add('qc-is-dark');
        }

        function clearDarkWatchdog() {
          if (darkStyleTimer) {
            clearTimeout(darkStyleTimer);
            darkStyleTimer = null;
          }
        }

        function fallbackToLightStyle(reason) {
          if (darkStyleFailed) return;
          darkStyleFailed = true;
          clearDarkWatchdog();
          if (currentStyleUrl !== BOOT.lightStyleUrl) {
            currentStyleUrl = BOOT.lightStyleUrl;
            try {
              map.setStyle(BOOT.lightStyleUrl, { diff: false });
            } catch (_e) {
              // Keep existing map alive if style swap throws
            }
          }
          postMessageToRN({ type: 'mapFallback', reason: reason || 'dark_style_unavailable' });
        }

        function startDarkWatchdog() {
          clearDarkWatchdog();
          if (currentStyleUrl === BOOT.darkStyleUrl && !darkStyleFailed) {
            darkStyleTimer = setTimeout(function () {
              if (!map.isStyleLoaded || !map.isStyleLoaded()) {
                fallbackToLightStyle('dark_style_timeout');
              }
            }, 15000);
          }
        }

        map.on('style.load', function () {
          clearDarkWatchdog();
          darkStyleErrorCount = 0;
          if (customer && currentStyleUrl === BOOT.darkStyleUrl && map.getStyle) {
            // Keep the provider's style and zoom rules, improving small-screen contrast.
            (map.getStyle().layers || []).forEach(function (layer) {
              if (layer.type === 'symbol' && layer.layout && layer.layout['text-field']) {
                map.setPaintProperty(layer.id, 'text-color', '#d8d3cb');
                map.setPaintProperty(layer.id, 'text-halo-color', '#171514');
              } else if (layer.type === 'line' && layer['source-layer'] === 'transportation' &&
                  !/case|casing|tunnel|rail|path|track/.test(layer.id)) {
                map.setPaintProperty(layer.id, 'line-color', /motorway|trunk|primary/.test(layer.id) ? '#9b8262' : '#565452');
              }
            });
          }
        });

        map.on('error', function (ev) {
          if (customer && ev && (ev.tile || ev.sourceId)) return;
          if (currentStyleUrl === BOOT.darkStyleUrl && !darkStyleFailed) {
            var err = ev && ev.error;
            var status = err && err.status;
            darkStyleErrorCount += 1;
            var styleStillLoading = !map.isStyleLoaded || !map.isStyleLoaded();
            if (status === 401 || status === 403 || status === 404 || (styleStillLoading && darkStyleErrorCount >= 5)) {
              fallbackToLightStyle(status ? 'http_' + status : 'dark_tile_error');
            }
          }
        });

        startDarkWatchdog();

        function applyCssTheme(t, isDarkFlag) {
          if (typeof isDarkFlag === 'boolean') {
            document.documentElement.classList.toggle('qc-is-dark', isDarkFlag);
          }
          if (!t) return;
          var root = document.documentElement.style;
          if (t.background) root.setProperty('--qc-bg', t.background);
          if (t.surface) root.setProperty('--qc-surface', t.surface);
          if (t.ink) root.setProperty('--qc-ink', t.ink);
          if (t.onInk) root.setProperty('--qc-on-ink', t.onInk);
          if (t.accent) root.setProperty('--qc-accent', t.accent);
          if (t.borderStrong) root.setProperty('--qc-border-strong', t.borderStrong);
          if (t.textMuted) root.setProperty('--qc-text-muted', t.textMuted);
          if (t.overlay) root.setProperty('--qc-overlay', t.overlay);
        }

        window.__qcMap = {
          syncDiscovery: syncDiscovery,
          syncPicker: syncPicker,
          pulseUserLocation: triggerUserPulse,
          setTheme: function (payload) {
            if (!payload) return;
            var nextDark = Boolean(payload.isDark);
            applyCssTheme(payload.theme, nextDark);
            if (customer && nextDark && darkStyleFailed) return;
            if (nextDark) {
              darkStyleFailed = false;
            }
            var desiredUrl = payload.styleUrl || (nextDark ? BOOT.darkStyleUrl : BOOT.lightStyleUrl);
            if (desiredUrl && desiredUrl !== currentStyleUrl) {
              currentStyleUrl = desiredUrl;
              darkStyleErrorCount = 0;
              try {
                map.setStyle(desiredUrl, { diff: false });
                if (desiredUrl === BOOT.darkStyleUrl) {
                  startDarkWatchdog();
                } else {
                  clearDarkWatchdog();
                }
              } catch (_e) {
                if (desiredUrl === BOOT.darkStyleUrl) {
                  fallbackToLightStyle('dark_style_exception');
                }
              }
            }
          },
          animateToRegion: function (payload) {
            if (!payload || !payload.region) return;
            var b = regionToBoundsPairs(payload.region);
            var duration = typeof payload.durationMs === 'number' ? payload.durationMs : 350;
            map.fitBounds(
              [
                [b.west, b.south],
                [b.east, b.north]
              ],
              {
                padding: currentPadding,
                duration: duration,
                maxZoom: 17
              }
            );
          },
          fitToCoordinates: function (payload) {
            if (!payload || !payload.coordinates || payload.coordinates.length === 0) return;
            var b = computeBoundsFromCoords(payload.coordinates);
            if (!b) return;
            var duration = payload.options && payload.options.animated === false ? 0 : 450;
            var pad = mergePadding(currentPadding, payload.options && payload.options.edgePadding);
            if (b.north - b.south < 0.002 && b.east - b.west < 0.002) {
              map.easeTo({
                center: [(b.west + b.east) / 2, (b.south + b.north) / 2],
                zoom: 14.5,
                padding: pad,
                duration: duration
              });
              return;
            }
            map.fitBounds(
              [
                [b.west, b.south],
                [b.east, b.north]
              ],
              {
                padding: pad,
                duration: duration,
                maxZoom: 16
              }
            );
          }
        };

        if (customer) customer.install(window.__qcMap);
        if (BOOT.mode === 'discovery') {
          syncDiscovery(BOOT.discoveryState);
        } else {
          syncPicker(BOOT.pickerState);
        }

        postMessageToRN({ type: 'ready' });
        return true;
      }

      function initLeafletFallback() {
        if (typeof L === 'undefined') {
          postMessageToRN({
            type: 'error',
            message: 'Map libraries could not be loaded. Check your internet connection.'
          });
          return false;
        }

        var currentPadding = clampPaddingForViewport(
          BOOT.mode === 'discovery' ? BOOT.discoveryState.padding : BOOT.pickerState.padding
        );

        var map = L.map('map', {
          center: [BOOT.initialRegion.latitude, BOOT.initialRegion.longitude],
          zoom: BOOT.customerDiscovery ? discoveryZoom(BOOT.initialRegion, currentPadding, false) : Math.round(regionToZoom(BOOT.initialRegion)),
          zoomControl: false,
          attributionControl: false
        });

        if (BOOT.customerDiscovery) {
          // Offset the first frame before requesting any raster tiles.
          map.panTo(leafletCenter(map, map.getCenter(), map.getZoom(), currentPadding, 1), { animate: false });
        }
        if (BOOT.customerDiscovery) {
          // Raster fallback uses OSM directly, without the OpenMapTiles schema.
          document.getElementById('qc-vector-credit').remove();
        } else {
          L.control.attribution({ position: 'bottomleft', prefix: false }).addTo(map);
        }
        var currentIsDark = Boolean(BOOT.isDark);
        if (currentIsDark) {
          document.documentElement.classList.add('qc-is-dark');
        }
        // Always use verified, free, key-less OpenStreetMap raster tiles in Leaflet fallback.
        // Never request unauthorized/API-key-gated dark raster providers (e.g. CARTO).
        var tileLayer = L.tileLayer('${LEAFLET_OSM_TILE_URL}', {
          maxZoom: 19,
          attribution: BOOT.customerDiscovery
            ? '<a href="https://www.openstreetmap.org/copyright">&copy; OpenStreetMap contributors</a>'
            : '&copy; OpenStreetMap'
        }).addTo(map);
        var leafletTileErrors = 0;
        tileLayer.on('tileerror', function () {
          leafletTileErrors += 1;
          if (leafletTileErrors === 5) {
            postMessageToRN({ type: 'mapFallback', reason: 'osm_tile_errors' });
          }
        });
        if (currentIsDark) {
          postMessageToRN({ type: 'mapFallback', reason: 'webgl_unavailable_osm_fallback' });
        }
        function applyLeafletCssTheme(t, isDarkFlag) {
          if (typeof isDarkFlag === 'boolean') {
            document.documentElement.classList.toggle('qc-is-dark', isDarkFlag);
          }
          if (!t) return;
          var root = document.documentElement.style;
          if (t.background) root.setProperty('--qc-bg', t.background);
          if (t.surface) root.setProperty('--qc-surface', t.surface);
          if (t.ink) root.setProperty('--qc-ink', t.ink);
          if (t.onInk) root.setProperty('--qc-on-ink', t.onInk);
          if (t.accent) root.setProperty('--qc-accent', t.accent);
          if (t.borderStrong) root.setProperty('--qc-border-strong', t.borderStrong);
          if (t.textMuted) root.setProperty('--qc-text-muted', t.textMuted);
          if (t.overlay) root.setProperty('--qc-overlay', t.overlay);
        }
        window.addEventListener('resize', function () {
          map.invalidateSize();
        });

        var shopMarkers = new Map();
        var userMarker = null;
        var userMarkerEl = null;
        var pendingUserPulse = false;
        var userPulseTimer = null;
        var pickerMarker = null;

        function triggerUserPulse() {
          if (!userMarkerEl) {
            pendingUserPulse = true;
            return;
          }
          pendingUserPulse = false;
          userMarkerEl.classList.remove('is-pinging');
          void userMarkerEl.offsetWidth;
          userMarkerEl.classList.add('is-pinging');
          if (userPulseTimer) {
            clearTimeout(userPulseTimer);
          }
          userPulseTimer = setTimeout(function () {
            if (userMarkerEl) {
              userMarkerEl.classList.remove('is-pinging');
            }
            userPulseTimer = null;
          }, 1850);
        }

        var lastDiscoveryState = null;
        var customer = BOOT.customerDiscovery && customerController(map, false, currentPadding, tileLayer, function () {
          tileLayer.redraw();
        });

        function handlePinOrClusterClick(shop) {
          if (customer && shop.clusterCount > 1) return customer.cluster(shop);
          if (shop.clusterCount && shop.clusterCount > 1 && shop.clusterBounds) {
            var b = shop.clusterBounds;
            var spanLat = b.north - b.south;
            var spanLng = b.east - b.west;
            var z = map.getZoom();
            if ((spanLat < 0.0004 && spanLng < 0.0004) || z >= 15.5) {
              postMessageToRN({
                type: 'markerPress',
                shopId: shop.clusterMemberIds && shop.clusterMemberIds[0],
                clusterMemberIds: shop.clusterMemberIds || []
              });
              return;
            }
            if (spanLat < 0.002 && spanLng < 0.002) {
              map.setView([shop.latitude, shop.longitude], Math.min(z + 3, 16), { animate: true });
            } else {
              map.fitBounds(
                [
                  [b.south, b.west],
                  [b.north, b.east]
                ],
                { paddingTopLeft: [currentPadding.left + 20, currentPadding.top + 20], paddingBottomRight: [currentPadding.right + 20, currentPadding.bottom + 20], maxZoom: 16 }
              );
            }
            return;
          }
          postMessageToRN({ type: 'markerPress', shopId: shop.id });
        }

        function upsertShopMarker(shop) {
          var existing = shopMarkers.get(shop.id);
          if (
            existing &&
            existing.isSelected === shop.isSelected &&
            existing.isDimmed === shop.isDimmed &&
            existing.icon === (shop.icon || 'scissors') &&
            existing.color === (shop.color || '') &&
            existing.statusColor === (shop.statusColor || '') &&
            existing.genderBadge === (shop.genderBadge || '') &&
            existing.clusterCount === (shop.clusterCount || 1) &&
            (!customer || (existing.label === shop.label &&
              existing.members === (shop.clusterMemberIds || []).join(',') &&
              existing.identical === shop.identical &&
              (!shop.clusterCount || (existing.latitude === shop.latitude && existing.longitude === shop.longitude))))
          ) {
            if (
              existing.latitude !== shop.latitude ||
              existing.longitude !== shop.longitude
            ) {
              existing.marker.setLatLng([shop.latitude, shop.longitude]);
              existing.latitude = shop.latitude;
              existing.longitude = shop.longitude;
            }
            return;
          }

          if (existing) {
            existing.marker.remove();
            shopMarkers.delete(shop.id);
          }

          var el = createShopElement(shop, handlePinOrClusterClick);

          var icon = L.divIcon({
            className: 'leaflet-div-icon',
            html: el,
            iconSize: shop.isSelected ? [42, 49] : [36, 36],
            iconAnchor: shop.isSelected ? [21, 49] : [18, 18]
          });

          var marker = L.marker([shop.latitude, shop.longitude], {
            icon: icon,
            zIndexOffset: shop.isSelected ? (customer ? 5000 : 200) : shop.isDimmed ? 10 : 100
          }).addTo(map);

          shopMarkers.set(shop.id, {
            marker: marker,
            isSelected: shop.isSelected,
            isDimmed: shop.isDimmed,
            icon: shop.icon || 'scissors',
            color: shop.color || '',
            statusColor: shop.statusColor || '',
            genderBadge: shop.genderBadge || '',
            clusterCount: shop.clusterCount || 1,
            label: shop.label,
            members: (shop.clusterMemberIds || []).join(','),
            identical: shop.identical,
            latitude: shop.latitude,
            longitude: shop.longitude
          });
        }

        function renderDiscoveryMarkers(state) {
          var rawShops = state.shops || [];
          var shops = customer
            ? customerPins(rawShops, map.getZoom(), false, state.enableClustering !== false)
            : state.enableClustering ? clusterPinsForZoom(rawShops, map.getZoom(), true) : rawShops;
          var nextIds = new Set();
          for (var i = 0; i < shops.length; i++) {
            nextIds.add(shops[i].id);
            upsertShopMarker(shops[i]);
          }

          shopMarkers.forEach(function (entry, id) {
            if (!nextIds.has(id)) {
              entry.marker.remove();
              shopMarkers.delete(id);
            }
          });
        }

        function syncDiscovery(state) {
          if (!state) return;
          lastDiscoveryState = state;
          var rawPad = normalizePadding(state.padding);
          currentPadding = clampPaddingForViewport(rawPad);
          if (customer) customer.sync(currentPadding, state);
          setAttribBottomOffset(
            state.attributionBottomOffset != null
              ? state.attributionBottomOffset
              : rawPad.bottom
          );

          renderDiscoveryMarkers(state);

          if (state.userLocation) {
            if (!userMarker) {
              userMarkerEl = createUserElement();
              var userIcon = L.divIcon({
                className: 'leaflet-div-icon',
                html: userMarkerEl,
                iconSize: [24, 24],
                iconAnchor: [12, 12]
              });
              userMarker = L.marker(
                [state.userLocation.latitude, state.userLocation.longitude],
                { icon: userIcon, zIndexOffset: 300, interactive: false }
              ).addTo(map);
              if (pendingUserPulse) {
                triggerUserPulse();
              }
            } else {
              userMarker.setLatLng([state.userLocation.latitude, state.userLocation.longitude]);
              if (pendingUserPulse) {
                triggerUserPulse();
              }
            }
          } else if (userMarker) {
            userMarker.remove();
            userMarker = null;
            userMarkerEl = null;
          }
          if (customer) customer.accuracy(userMarkerEl, state.userLocation);
        }

        map.on('zoomend', function () {
          if (customer && lastDiscoveryState) {
            customer.accuracy(userMarkerEl, lastDiscoveryState.userLocation);
            renderDiscoveryMarkers(lastDiscoveryState);
            return;
          }
          if (lastDiscoveryState && lastDiscoveryState.enableClustering) {
            renderDiscoveryMarkers(lastDiscoveryState);
          }
        });

        map.on('moveend', function () {
          if (customer) return;
          if (lastDiscoveryState && lastDiscoveryState.enableClustering) {
            renderDiscoveryMarkers(lastDiscoveryState);
          }
        });

        function setPickerPin(pin) {
          if (!pin) {
            if (pickerMarker) {
              pickerMarker.remove();
              pickerMarker = null;
            }
            return;
          }
          if (!pickerMarker) {
            var pickerIcon = L.divIcon({
              className: 'leaflet-div-icon',
              html: createPickerElement(),
              iconSize: [34, 42],
              iconAnchor: [17, 42]
            });
            pickerMarker = L.marker([pin.latitude, pin.longitude], {
              icon: pickerIcon,
              draggable: true,
              zIndexOffset: 250
            }).addTo(map);
            pickerMarker.on('dragend', function () {
              var pos = pickerMarker.getLatLng();
              postMessageToRN({
                type: 'pickCoordinate',
                latitude: pos.lat,
                longitude: pos.lng
              });
            });
          } else {
            pickerMarker.setLatLng([pin.latitude, pin.longitude]);
          }
        }

        function syncPicker(state) {
          if (!state) return;
          if (state.padding) {
            currentPadding = clampPaddingForViewport(state.padding);
          }
          setAttribBottomOffset(
            state.attributionBottomOffset != null ? state.attributionBottomOffset : 8
          );
          setPickerPin(state.pin);
        }

        map.on('dragstart', function () {
          postMessageToRN({ type: 'userPan' });
        });

        if (BOOT.mode === 'picker') {
          map.on('click', function (e) {
            var nextPin = { latitude: e.latlng.lat, longitude: e.latlng.lng };
            setPickerPin(nextPin);
            postMessageToRN({
              type: 'pickCoordinate',
              latitude: nextPin.latitude,
              longitude: nextPin.longitude
            });
          });
        } else {
          map.on('click', function () {
            postMessageToRN({ type: 'mapPress' });
          });
        }

        window.__qcMap = {
          syncDiscovery: syncDiscovery,
          syncPicker: syncPicker,
          pulseUserLocation: triggerUserPulse,
          setTheme: function (payload) {
            if (!payload) return;
            var nextDark = Boolean(payload.isDark);
            currentIsDark = nextDark;
            applyLeafletCssTheme(payload.theme, nextDark);
          },
          animateToRegion: function (payload) {
            if (!payload || !payload.region) return;
            var b = regionToBoundsPairs(payload.region);
            map.fitBounds(
              [
                [b.south, b.west],
                [b.north, b.east]
              ],
              {
                paddingTopLeft: [currentPadding.left, currentPadding.top],
                paddingBottomRight: [currentPadding.right, currentPadding.bottom],
                maxZoom: 17,
                animate: payload.durationMs !== 0
              }
            );
          },
          fitToCoordinates: function (payload) {
            if (!payload || !payload.coordinates || payload.coordinates.length === 0) return;
            var b = computeBoundsFromCoords(payload.coordinates);
            if (!b) return;
            var animate = !(payload.options && payload.options.animated === false);
            if (b.north - b.south < 0.002 && b.east - b.west < 0.002) {
              map.setView([(b.south + b.north) / 2, (b.west + b.east) / 2], 15, {
                animate: animate
              });
              return;
            }
            var pad = mergePadding(currentPadding, payload.options && payload.options.edgePadding);
            map.fitBounds(
              [
                [b.south, b.west],
                [b.north, b.east]
              ],
              {
                paddingTopLeft: [pad.left, pad.top],
                paddingBottomRight: [pad.right, pad.bottom],
                maxZoom: 16,
                animate: animate
              }
            );
          }
        };

        if (customer) customer.install(window.__qcMap);
        if (BOOT.mode === 'discovery') {
          syncDiscovery(BOOT.discoveryState);
        } else {
          syncPicker(BOOT.pickerState);
        }

        postMessageToRN({ type: 'ready' });
        return true;
      }

      window.addEventListener('message', function (ev) {
        try {
          var msg = ev && ev.data;
          if (!msg || !msg.__qcFreeMapCmd || !msg.method) return;
          if (window.__qcMap && typeof window.__qcMap[msg.method] === 'function') {
            window.__qcMap[msg.method](msg.payload);
          }
        } catch (_err) {
          // Ignore malformed parent command
        }
      });

      try {
        if (!initMapLibre()) {
          initLeafletFallback();
        }
      } catch (_err) {
        try {
          // A rejected WebGL context can leave an empty canvas in the host.
          if (BOOT.customerDiscovery) document.getElementById('map').replaceChildren();
          initLeafletFallback();
        } catch (_fallbackErr) {
          postMessageToRN({
            type: 'error',
            message: 'Map renderer failed to initialize.'
          });
        }
      }
    })();
  </script>
</body>
</html>`;
}

// A sibling of the map host keeps the links outside the renderers' gesture handlers.
// Both use the existing openUrl bridge, including when WebGL falls back to Leaflet.
const CUSTOMER_CREDITS = `<div id="qc-credits" role="group" aria-label="Map attribution">
    <span id="qc-vector-credit"><a href="https://openmaptiles.org/">© OpenMapTiles</a> · </span><a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>
  </div>`;

const CUSTOMER_STYLES = `
    #qc-credits {
      position: absolute;
      z-index: 1100;
      left: var(--qc-credit-inset, 0px);
      right: var(--qc-credit-inset, 0px);
      bottom: var(--qc-attrib-bottom, 10px);
      text-align: center;
      font: 400 .6875rem/1.25 -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
      color: #484c50;
      background: transparent;
      pointer-events: none;
    }
    /* The Leaflet fallback uses light raster tiles in either app theme. */
    .qc-is-dark #map.maplibregl-map + #qc-credits { color: #c6c8cb; }
    #qc-credits a {
      color: inherit;
      text-decoration: none;
      /* Soften street labels directly under the links without a solid strip. */
      -webkit-backdrop-filter: blur(2px);
      backdrop-filter: blur(2px);
      pointer-events: auto;
      touch-action: manipulation;
      display: inline-block;
      position: relative;
      max-width: 100%;
      overflow-wrap: anywhere;
    }
    /* Enlarge the hit area inside the existing gaps without moving the text. */
    #qc-credits a::after { content: ''; position: absolute; inset: -4px 0 -2px; }
    #qc-credits a:focus-visible { outline: 1px solid currentColor; }
    html.qc-customer .qc-shop-circle, html.qc-customer.qc-is-dark .qc-shop-marker:not(.is-selected) .qc-shop-circle { color: #fff; }
    .qc-customer .qc-shop-marker.is-dimmed { opacity: 1; }
    .qc-customer .qc-shop-circle.has-label {
      width: max-content;
      padding: 0 8px;
      gap: 4px;
      white-space: nowrap;
      font: 700 12px/1 -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
    }
    .qc-customer .qc-cluster-circle {
      color: #fff6e4;
      background: #402218;
      border: 2px solid #edbe6b;
      font: 700 14px/1 -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
    }
    html.qc-customer .is-selected .qc-shop-circle,
    html.qc-customer .is-selected .qc-cluster-circle {
      color: #402218;
      background: #efbe68 !important;
      border-color: #fff0bd !important;
      box-shadow: 0 0 0 2px #a56b26, 0 4px 12px #31170955;
    }
    .qc-customer:not(.qc-reduce-motion) .is-selected .qc-shop-circle,
    .qc-customer:not(.qc-reduce-motion) .is-selected .qc-cluster-circle {
      animation: qc-focus 260ms ease-out;
    }
    @keyframes qc-focus {
      from { transform: scale(.9); }
      55% { transform: scale(1.06); }
      to { transform: scale(1); }
    }
    .qc-customer .qc-user-marker::before {
      content: '';
      position: absolute;
      left: 50%;
      top: 50%;
      width: var(--accuracy, 0);
      height: var(--accuracy, 0);
      transform: translate(-50%, -50%);
      background: #2563eb18;
      border-radius: 50%;
      pointer-events: none;
    }
    html.qc-customer .qc-user-core { background: white; border-color: white; }
    html.qc-customer .qc-user-dot,
    html.qc-customer .qc-user-pulse,
    html.qc-customer .qc-user-ping { background: #2563eb; border-color: #2563eb; }
    html.qc-customer .qc-user-dot { width: 16px; height: 16px; border-radius: 50%; }
    .qc-reduce-motion .qc-user-marker * { animation: none !important; }
`;

const CUSTOMER_SCRIPT = `
      // Report only line-height changes (font scaling or wrapping), never map motion.
      var credits = document.getElementById('qc-credits');
      var lastCreditHeight = 0;
      function measureCredits() {
        var h = Math.ceil(credits.getBoundingClientRect().height);
        if (!h || h === lastCreditHeight) return;
        lastCreditHeight = h;
        postMessageToRN({ type: 'creditHeight', height: h });
      }
      measureCredits();
      if (typeof ResizeObserver !== 'undefined') new ResizeObserver(measureCredits).observe(credits);
      else window.addEventListener('resize', measureCredits);
      // Group in projected pixels, independent of pan and of distance sorting.
      // Check neighbouring cells as well so pins across a grid boundary can merge.
      function customerPins(shops, zoom, vector, cluster) {
        var labels = zoom >= (vector ? 13 : 14);
        var width = labels ? 100 : 48;
        var height = 50;
        var world = (vector ? 512 : 256) * Math.pow(2, zoom);
        var cells = new Map();
        var groups = [];
        shops.slice().sort(function (a, b) {
          return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
        }).forEach(function (pin) {
          if (!Number.isFinite(pin.latitude) || !Number.isFinite(pin.longitude) || Math.abs(pin.latitude) > 85.05113) return;
          var x = world * (pin.longitude + 180) / 360;
          var sin = Math.sin(pin.latitude * Math.PI / 180);
          var y = world * (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI));
          var col = Math.floor(x / width), row = Math.floor(y / height);
          var match;
          for (var i = col - 1; cluster && i <= col + 1 && !match; i++) {
            for (var j = row - 1; j <= row + 1 && !match; j++) {
              var g = cells.get(i + ':' + j);
              if (g && Math.abs(g.x - x) < width && Math.abs(g.y - y) < height) match = g;
            }
          }
          if (!match) {
            match = { x: x, y: y, anchor: pin, members: [], identical: true };
            groups.push(match);
            cells.set(col + ':' + row, match);
          }
          if (pin.isSelected) match.selected = pin;
          if (match.anchor.latitude !== pin.latitude || match.anchor.longitude !== pin.longitude) match.identical = false;
          match.members.push(pin.id);
        });
        return groups.map(function (group) {
          var anchor = group.selected || group.anchor;
          if (group.members.length === 1) {
            return labels || anchor.isSelected ? anchor : Object.assign({}, anchor, { label: '' });
          }
          return {
            id: 'group:' + group.anchor.id,
            latitude: anchor.latitude, longitude: anchor.longitude,
            isSelected: !!group.selected, isDimmed: false,
            clusterCount: group.members.length, clusterMemberIds: group.members, identical: group.identical
          };
        });
      }

      function discoveryZoom(r, pad, vector) {
        var usableWidth = Math.max(48, window.innerWidth - pad.left - pad.right);
        var usableHeight = Math.max(48, window.innerHeight - pad.top - pad.bottom);
        var scale = Math.min(usableWidth / Math.max(r.longitudeDelta, 0.0005),
          usableHeight * Math.cos(r.latitude * Math.PI / 180) / Math.max(r.latitudeDelta, 0.0005));
        var zoom = Math.max(2, Math.min(17, Math.log2(360 * scale / (vector ? 512 : 256))));
        return vector ? zoom : Math.floor(zoom);
      }

      function leafletCenter(map, center, zoom, p, sign) {
        var px = map.project(center, zoom);
        return map.unproject(px.add([sign * (p.right - p.left) / 2, sign * (p.bottom - p.top) / 2]), zoom);
      }

      // Only installed on the Customer discovery page. Both renderers expose
      // the same commands in screen coordinates, excluding the sheet and header.
      function customerController(map, vector, initialPadding, layer, retry) {
        var pad = initialPadding;
        var reduced = false;
        var gesture = false;
        var timer, target, previousViewport;
        var tileSize = vector ? 512 : 256;

        function corners() {
          var west = pad.left, east = window.innerWidth - pad.right;
          var north = pad.top, south = window.innerHeight - pad.bottom;
          function geo(x, y) {
            return vector ? map.unproject([x, y]) : map.containerPointToLatLng([x, y]);
          }
          var nw = geo(west, north), se = geo(east, south);
          var c = geo((west + east) / 2, (north + south) / 2);
          return { type: 'viewport', north: nw.lat, south: se.lat, west: nw.lng, east: se.lng,
            latitude: c.lat, longitude: c.lng, zoom: map.getZoom() };
        }

        function manualStart() {
          clearTimeout(timer);
          target = null;
          if (!gesture) previousViewport = corners();
          gesture = true;
        }
        if (vector) {
          map.touchZoomRotate.disableRotation();
          map.on('movestart', function (e) { if (e.originalEvent) manualStart(); });
        } else {
          map.on('dragstart', manualStart);
          map.on('zoomstart', function () { if (!target) manualStart(); });
        }
        map.on('moveend', function () {
          target = null;
          if (!gesture) return;
          clearTimeout(timer);
          timer = setTimeout(function () {
            gesture = false;
            var v = corners(), p = previousViewport;
            if (Math.abs(v.latitude - p.latitude) > (p.north - p.south) * 0.04 ||
                Math.abs(v.longitude - p.longitude) > (p.east - p.west) * 0.04 ||
                Math.abs(v.zoom - p.zoom) > 0.08) postMessageToRN(v);
          }, 160);
        });

        function move(point, zoom, duration, checkVisible) {
          if (!point || !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) return;
          clearTimeout(timer);
          gesture = false;
          map.stop();
          var pair = vector ? [point.longitude, point.latitude] : [point.latitude, point.longitude];
          var pos = vector ? map.project(pair) : map.latLngToContainerPoint(pair);
          if (checkVisible && pos.x > pad.left + 55 && pos.x < window.innerWidth - pad.right - 55 &&
              pos.y > pad.top + 60 && pos.y < window.innerHeight - pad.bottom - 12) return;
          var distant = Math.abs(pos.x - window.innerWidth / 2) > window.innerWidth * 2 ||
            Math.abs(pos.y - window.innerHeight / 2) > window.innerHeight * 2;
          var ms = reduced ? 0 : typeof duration === 'number' ? duration : distant ? 950 : 420;
          target = { point: point, zoom: zoom };
          if (vector) {
            var args = { center: pair, zoom: zoom, duration: ms };
            if (distant && ms) map.flyTo(args);
            else map.easeTo(args);
          } else {
            zoom = Math.round(zoom);
            var center = leafletCenter(map, pair, zoom, pad, 1);
            if (!ms) map.setView(center, zoom, { animate: false });
            else if (distant || map.getZoom() !== zoom) map.flyTo(center, zoom, { duration: ms / 1000 });
            else map.panTo(center, { animate: true, duration: ms / 1000 });
          }
        }

        function region(payload) {
          var r = payload.region;
          move(r, discoveryZoom(r, pad, vector), payload.durationMs, false);
        }

        var status = '';
        function tiles(next) {
          if (status === next) return;
          status = next;
          postMessageToRN({ type: 'tiles', status: next });
        }
        function loading() { if (status !== 'error') tiles('loading'); }
        function finish() { if (status !== 'error') tiles('ok'); }
        function fail() { tiles('error'); }
        tiles('loading');
        layer.on(vector ? 'dataloading' : 'loading', loading);
        layer.on(vector ? 'idle' : 'load', finish);
        layer.on(vector ? 'error' : 'tileerror', fail);
        if (vector) map.on('style.load', function () { tiles('loading'); });
        window.addEventListener('offline', fail);

        return {
          install: function (api) {
            api.animateToRegion = region;
            api.focusShop = function (p) { move(p, map.getZoom(), p.durationMs, p.onlyIfHidden); };
            api.retryTiles = function () {
              tiles('loading');
              try { retry(); } catch (_err) { fail(); }
            };
          },
          cluster: function (pin) {
            if (pin.identical || map.getZoom() >= 18) {
              postMessageToRN({ type: 'clusterPress', clusterMemberIds: pin.clusterMemberIds });
            } else {
              move(pin, Math.min(18, map.getZoom() + 2), 480, false);
            }
          },
          sync: function (p, state) {
            var root = document.documentElement.style;
            root.setProperty('--qc-credit-inset', Math.max(0, state.padding.left - 16, state.padding.right - 16) + 'px');
            reduced = !!state.reducedMotion;
            document.documentElement.classList.toggle('qc-reduce-motion', reduced);
            if (pad.top === p.top && pad.bottom === p.bottom && pad.left === p.left && pad.right === p.right) return;
            var pending = target;
            var center = !vector && leafletCenter(map, map.getCenter(), map.getZoom(), pad, -1);
            pad = p;
            if (vector) map.setPadding(pad);
            else if (!pending) map.panTo(leafletCenter(map, center, map.getZoom(), pad, 1), { animate: false });
            if (pending) move(pending.point, pending.zoom, 300, false);
          },
          accuracy: function (el, gps) {
            if (!el || !gps) return;
            var metres = 40075016.69 * Math.cos(gps.latitude * Math.PI / 180) / (tileSize * Math.pow(2, map.getZoom()));
            var radius = Math.min(2 * window.innerHeight, Math.max(0, (gps.accuracy || 0) / metres));
            el.style.setProperty('--accuracy', (radius * 2) + 'px');
          }
        };
      }
`;
