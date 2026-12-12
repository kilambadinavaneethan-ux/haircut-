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

export interface FreeMapShopPin extends FreeMapLatLng {
  id: string;
  isSelected: boolean;
  isDimmed: boolean;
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
}

export interface FreeMapDiscoveryState {
  shops: FreeMapShopPin[];
  userLocation: FreeMapLatLng | null;
  padding: FreeMapPadding;
  attributionBottomOffset?: number;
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
  initialDiscoveryState?: FreeMapDiscoveryState;
  initialPickerState?: FreeMapPickerState;
  styleUrl?: string;
}

export const OPENFREEMAP_LIBERTY_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

const MAPLIBRE_VERSION = '4.7.1';
const LEAFLET_VERSION = '1.9.4';

function safeJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

export type FreeMapCommandMethod =
  'syncDiscovery' | 'syncPicker' | 'animateToRegion' | 'fitToCoordinates' | 'pulseUserLocation';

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
  const styleUrl = options.styleUrl || OPENFREEMAP_LIBERTY_STYLE_URL;
  const { theme } = options;

  const bootConfig = safeJson({
    mode: options.mode,
    initialRegion: options.initialRegion,
    styleUrl,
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

    .qc-shop-marker.is-selected .qc-shop-circle {
      width: 42px;
      height: 42px;
      border-radius: 21px;
      border: 3px solid var(--qc-accent);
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
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.js"></script>
  <script src="https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.js"></script>
  <script>
    (function () {
      var BOOT = ${bootConfig};
      var SCISSORS_SVG =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' +
        '<circle cx="6" cy="6" r="3"></circle>' +
        '<circle cx="6" cy="18" r="3"></circle>' +
        '<line x1="20" y1="4" x2="8.12" y2="15.88"></line>' +
        '<line x1="14.47" y1="14.48" x2="20" y2="20"></line>' +
        '<line x1="8.12" y1="8.12" x2="12" y2="12"></line>' +
        '</svg>';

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
        var val = Math.max(8, Number(offset) || 10);
        document.documentElement.style.setProperty('--qc-attrib-bottom', val + 'px');
      }

      function createShopElement(shop, onClick) {
        var el = document.createElement('div');
        el.className = 'qc-shop-marker' + (shop.isSelected ? ' is-selected' : '') + (shop.isDimmed ? ' is-dimmed' : '');
        el.style.zIndex = shop.isSelected ? '20' : shop.isDimmed ? '1' : '10';

        var circle = document.createElement('div');
        circle.className = 'qc-shop-circle';
        circle.innerHTML = SCISSORS_SVG;
        el.appendChild(circle);

        if (shop.isSelected) {
          var tail = document.createElement('div');
          tail.className = 'qc-shop-tail';
          el.appendChild(tail);
        }

        el.addEventListener('click', function (ev) {
          ev.stopPropagation();
          onClick(shop.id);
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

      function initMapLibre() {
        if (typeof maplibregl === 'undefined' || !maplibregl.supported || !maplibregl.supported()) {
          return false;
        }

        var currentPadding = clampPaddingForViewport(
          BOOT.mode === 'discovery' ? BOOT.discoveryState.padding : BOOT.pickerState.padding
        );

        var map = new maplibregl.Map({
          container: 'map',
          style: BOOT.styleUrl,
          center: [BOOT.initialRegion.longitude, BOOT.initialRegion.latitude],
          zoom: regionToZoom(BOOT.initialRegion),
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false
        });

        map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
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

        function upsertShopMarker(shop) {
          var existing = shopMarkers.get(shop.id);
          if (
            existing &&
            existing.isSelected === shop.isSelected &&
            existing.isDimmed === shop.isDimmed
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

          var el = createShopElement(shop, function (shopId) {
            postMessageToRN({ type: 'markerPress', shopId: shopId });
          });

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
            latitude: shop.latitude,
            longitude: shop.longitude
          });
        }

        function syncDiscovery(state) {
          if (!state) return;
          var rawPad = normalizePadding(state.padding);
          currentPadding = clampPaddingForViewport(rawPad);
          map.setPadding(currentPadding);
          setAttribBottomOffset(
            state.attributionBottomOffset != null
              ? state.attributionBottomOffset
              : rawPad.bottom
          );

          var nextIds = new Set();
          var shops = state.shops || [];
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
        }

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
        }

        window.__qcMap = {
          syncDiscovery: syncDiscovery,
          syncPicker: syncPicker,
          pulseUserLocation: triggerUserPulse,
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
          zoom: Math.round(regionToZoom(BOOT.initialRegion)),
          zoomControl: false,
          attributionControl: false
        });

        L.control.attribution({ position: 'bottomleft', prefix: false }).addTo(map);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap'
        }).addTo(map);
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

        function upsertShopMarker(shop) {
          var existing = shopMarkers.get(shop.id);
          if (
            existing &&
            existing.isSelected === shop.isSelected &&
            existing.isDimmed === shop.isDimmed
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

          var el = createShopElement(shop, function (shopId) {
            postMessageToRN({ type: 'markerPress', shopId: shopId });
          });

          var icon = L.divIcon({
            className: 'leaflet-div-icon',
            html: el,
            iconSize: shop.isSelected ? [42, 49] : [34, 34],
            iconAnchor: shop.isSelected ? [21, 49] : [17, 17]
          });

          var marker = L.marker([shop.latitude, shop.longitude], {
            icon: icon,
            zIndexOffset: shop.isSelected ? 200 : shop.isDimmed ? 10 : 100
          }).addTo(map);

          shopMarkers.set(shop.id, {
            marker: marker,
            isSelected: shop.isSelected,
            isDimmed: shop.isDimmed,
            latitude: shop.latitude,
            longitude: shop.longitude
          });
        }

        function syncDiscovery(state) {
          if (!state) return;
          var rawPad = normalizePadding(state.padding);
          currentPadding = clampPaddingForViewport(rawPad);
          setAttribBottomOffset(
            state.attributionBottomOffset != null
              ? state.attributionBottomOffset
              : rawPad.bottom
          );

          var nextIds = new Set();
          var shops = state.shops || [];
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
        }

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
        }

        window.__qcMap = {
          syncDiscovery: syncDiscovery,
          syncPicker: syncPicker,
          pulseUserLocation: triggerUserPulse,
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
