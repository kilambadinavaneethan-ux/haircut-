import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildFreeMapHtml,
  COLORS,
  type DeviceLatLng,
  formatShopTime12h,
  type FreeMapDiscoveryState,
  type FreeMapRegion,
  getWebBrowserCoordinates,
  LIGHT_DERIVED_COLORS,
  type Profile,
  type Shop
} from '@quickcut/shared';

interface AdminWebShopsMapProps {
  shops: Shop[];
  profiles: Profile[];
  selectedShopId: string | null;
  onSelectShop: (shopId: string) => void;
  onSelectAction: (shop: Shop, nextStatus: Shop['status']) => void;
}

const DEFAULT_REGION: FreeMapRegion = {
  latitude: 20.5937,
  longitude: 78.9629,
  latitudeDelta: 18,
  longitudeDelta: 18
};

function hasValidCoords(shop: Shop): shop is Shop & { latitude: number; longitude: number } {
  return (
    typeof shop.latitude === 'number' &&
    Number.isFinite(shop.latitude) &&
    typeof shop.longitude === 'number' &&
    Number.isFinite(shop.longitude) &&
    !(shop.latitude === 0 && shop.longitude === 0)
  );
}

export function AdminWebShopsMap({
  shops,
  profiles,
  selectedShopId,
  onSelectShop,
  onSelectAction
}: AdminWebShopsMapProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const iframeReadyRef = useRef(false);
  const lastFittedKeyRef = useRef('');
  const [mapError, setMapError] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<DeviceLatLng | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationFeedback, setLocationFeedback] = useState<string | null>(null);

  const mappableShops = useMemo(() => shops.filter(hasValidCoords), [shops]);
  const missingCoordsCount = shops.length - mappableShops.length;

  const discoveryState = useMemo<FreeMapDiscoveryState>(
    () => ({
      shops: mappableShops.map(shop => ({
        id: shop.id,
        latitude: shop.latitude,
        longitude: shop.longitude,
        isSelected: shop.id === selectedShopId,
        isDimmed: shop.status === 'suspended'
      })),
      userLocation,
      padding: { top: 24, right: 24, bottom: 24, left: 24 },
      attributionBottomOffset: 10
    }),
    [mappableShops, selectedShopId, userLocation]
  );

  const latestDiscoveryRef = useRef(discoveryState);
  latestDiscoveryRef.current = discoveryState;

  const [initialHtml] = useState(() => {
    const first = mappableShops[0];
    const initialRegion: FreeMapRegion = first
      ? {
          latitude: first.latitude,
          longitude: first.longitude,
          latitudeDelta: 0.08,
          longitudeDelta: 0.08
        }
      : DEFAULT_REGION;

    return buildFreeMapHtml({
      mode: 'discovery',
      initialRegion,
      initialDiscoveryState: latestDiscoveryRef.current,
      theme: {
        background: COLORS.light.bg.primary,
        surface: COLORS.light.bg.elevated,
        ink: COLORS.light.text.primary,
        onInk: COLORS.light.text.inverse,
        accent: COLORS.light.brand.gold,
        borderStrong: COLORS.light.border.strong,
        textMuted: COLORS.light.text.muted,
        overlay: LIGHT_DERIVED_COLORS.overlay
      }
    });
  });

  const postMapCmd = useCallback((method: string, payload: unknown) => {
    const win = iframeRef.current?.contentWindow;
    if (!win || !iframeReadyRef.current) return;
    win.postMessage({ __qcFreeMapCmd: true, method, payload }, '*');
  }, []);

  const fitAllShops = useCallback(() => {
    if (mappableShops.length === 0) return;
    if (mappableShops.length === 1) {
      const only = mappableShops[0];
      postMapCmd('animateToRegion', {
        region: {
          latitude: only.latitude,
          longitude: only.longitude,
          latitudeDelta: 0.03,
          longitudeDelta: 0.03
        },
        durationMs: 350
      });
      return;
    }
    postMapCmd('fitToCoordinates', {
      coordinates: mappableShops.map(s => ({ latitude: s.latitude, longitude: s.longitude })),
      options: {
        edgePadding: { top: 36, right: 36, bottom: 36, left: 36 },
        animated: true
      }
    });
  }, [mappableShops, postMapCmd]);

  const animateToShop = useCallback(
    (shop: Shop) => {
      if (!hasValidCoords(shop)) return;
      postMapCmd('animateToRegion', {
        region: {
          latitude: shop.latitude,
          longitude: shop.longitude,
          latitudeDelta: 0.025,
          longitudeDelta: 0.025
        },
        durationMs: 350
      });
    },
    [postMapCmd]
  );

  const handleLocateMe = useCallback(async () => {
    setLocating(true);
    setLocationFeedback(null);
    try {
      const outcome = await getWebBrowserCoordinates();
      if (!outcome.ok) {
        setLocationFeedback(
          outcome.reason === 'permission_denied'
            ? 'Browser location permission denied'
            : 'Location unavailable in this browser'
        );
        return;
      }
      setUserLocation(outcome.coords);
      postMapCmd('animateToRegion', {
        region: {
          latitude: outcome.coords.latitude,
          longitude: outcome.coords.longitude,
          latitudeDelta: 0.03,
          longitudeDelta: 0.03
        },
        durationMs: 350
      });
      postMapCmd('pulseUserLocation', {});
    } finally {
      setLocating(false);
    }
  }, [postMapCmd]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) return;
      const envelope = event.data as {
        __qcFreeMap?: boolean;
        payload?: { type?: string; shopId?: string; message?: string; url?: string };
      } | null;
      if (!envelope || !envelope.__qcFreeMap || !envelope.payload) return;

      const msg = envelope.payload;
      if (msg.type === 'ready') {
        iframeReadyRef.current = true;
        setMapError(null);
        postMapCmd('syncDiscovery', latestDiscoveryRef.current);
        fitAllShops();
        return;
      }
      if (msg.type === 'markerPress' && msg.shopId) {
        onSelectShop(msg.shopId);
        const found = shops.find(s => s.id === msg.shopId);
        if (found) animateToShop(found);
        return;
      }
      if (msg.type === 'openUrl' && msg.url) {
        window.open(msg.url, '_blank', 'noopener,noreferrer');
        return;
      }
      if (msg.type === 'error' && msg.message) {
        setMapError(msg.message);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [animateToShop, fitAllShops, onSelectShop, postMapCmd, shops]);

  useEffect(() => {
    postMapCmd('syncDiscovery', discoveryState);
  }, [discoveryState, postMapCmd]);

  const mappableIdsKey = useMemo(() => mappableShops.map(s => s.id).join(','), [mappableShops]);

  useEffect(() => {
    if (!iframeReadyRef.current || !mappableIdsKey || lastFittedKeyRef.current === mappableIdsKey) {
      return;
    }
    lastFittedKeyRef.current = mappableIdsKey;
    fitAllShops();
  }, [fitAllShops, mappableIdsKey]);

  const getOwner = (ownerId: string) => profiles.find(p => p.id === ownerId);

  return (
    <div
      className="stack-grid map-layout"
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1.5fr) minmax(300px, 1fr)',
        gap: 16,
        alignItems: 'stretch'
      }}
    >
      <div
        className="admin-card"
        style={{
          padding: 0,
          overflow: 'hidden',
          position: 'relative',
          minHeight: 540
        }}
      >
        {mapError ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-secondary)' }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>Map could not load</div>
            <div style={{ fontSize: 13 }}>{mapError}</div>
          </div>
        ) : (
          <iframe
            ref={iframeRef}
            srcDoc={initialHtml}
            title="Barbershops map"
            style={{ width: '100%', height: '100%', minHeight: 540, border: 0, display: 'block' }}
          />
        )}

        <div
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            right: 12,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            pointerEvents: 'none',
            gap: 8
          }}
        >
          <div
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              borderRadius: 999,
              padding: '5px 12px',
              fontSize: 12,
              fontWeight: 700,
              color: 'var(--text-primary)',
              boxShadow: 'var(--shadow-sm)',
              pointerEvents: 'auto'
            }}
          >
            {mappableShops.length} {mappableShops.length === 1 ? 'shop' : 'shops'} pinned
            {missingCoordsCount > 0 ? ` • ${missingCoordsCount} missing GPS` : ''}
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', pointerEvents: 'auto' }}>
            {locationFeedback ? (
              <span
                style={{
                  background: 'var(--bg-card)',
                  color: 'var(--accent-rose-text)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 8,
                  padding: '5px 10px',
                  fontSize: 11.5,
                  fontWeight: 600,
                  boxShadow: 'var(--shadow-sm)'
                }}
              >
                {locationFeedback}
              </span>
            ) : null}

            <button
              type="button"
              onClick={() => void handleLocateMe()}
              disabled={locating}
              style={{
                background: 'var(--bg-card)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-color)',
                borderRadius: 8,
                padding: '6px 12px',
                fontSize: 12,
                fontWeight: 700,
                boxShadow: 'var(--shadow-sm)'
              }}
            >
              {locating ? 'Locating...' : 'My Location'}
            </button>

            {mappableShops.length > 0 && (
              <button
                type="button"
                onClick={fitAllShops}
                style={{
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 8,
                  padding: '6px 12px',
                  fontSize: 12,
                  fontWeight: 700,
                  boxShadow: 'var(--shadow-sm)'
                }}
              >
                Fit All Pins
              </button>
            )}
          </div>
        </div>
      </div>

      <div
        className="admin-card"
        style={{
          padding: 12,
          maxHeight: 540,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 10
        }}
      >
        {shops.length === 0 ? (
          <div
            style={{
              textAlign: 'center',
              padding: '48px 16px',
              color: 'var(--text-muted)'
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-secondary)' }}>
              No matching shops
            </div>
            <p style={{ fontSize: 12.5, marginTop: 4 }}>
              Adjust the status filter or search query to inspect shops on the map.
            </p>
          </div>
        ) : (
          shops.map(shop => {
            const owner = getOwner(shop.owner_id);
            const isSelected = shop.id === selectedShopId;
            const hasCoords = hasValidCoords(shop);
            const isPending = shop.status === 'pending';
            const isApproved = shop.status === 'approved';
            const isSuspended = shop.status === 'suspended';

            return (
              <div
                key={shop.id}
                onClick={() => {
                  onSelectShop(shop.id);
                  animateToShop(shop);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectShop(shop.id);
                    animateToShop(shop);
                  }
                }}
                style={{
                  borderRadius: 10,
                  padding: 12,
                  cursor: 'pointer',
                  background: isSelected ? 'var(--bg-subtle)' : 'var(--bg-card)',
                  border: isSelected
                    ? '2px solid var(--accent-gold)'
                    : '1px solid var(--border-color)',
                  transition: 'border-color 0.15s ease, background 0.15s ease'
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 8
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>
                      {shop.name}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                      {shop.address}
                    </div>
                  </div>
                  <span className={`badge badge-${shop.status}`}>{shop.status}</span>
                </div>

                <div
                  style={{
                    fontSize: 11.5,
                    color: 'var(--text-muted)',
                    marginTop: 6,
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 8
                  }}
                >
                  <span>
                    {formatShopTime12h(shop.opening_time)} - {formatShopTime12h(shop.closing_time)}
                  </span>
                  <span>• {owner?.full_name || 'Unassigned'}</span>
                  <span>• {hasCoords ? 'GPS pinned' : 'No GPS'}</span>
                </div>

                <div
                  style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}
                  onClick={e => e.stopPropagation()}
                >
                  {isPending && (
                    <>
                      <button
                        type="button"
                        onClick={() => onSelectAction(shop, 'approved')}
                        style={{
                          background: 'var(--accent-green)',
                          color: 'var(--text-inverse)',
                          padding: '5px 10px',
                          borderRadius: 6,
                          fontWeight: 700,
                          fontSize: 11.5
                        }}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectAction(shop, 'suspended')}
                        style={{
                          background: 'var(--accent-rose-bg)',
                          color: 'var(--accent-rose-text)',
                          padding: '5px 10px',
                          borderRadius: 6,
                          fontWeight: 700,
                          fontSize: 11.5
                        }}
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {isApproved && (
                    <button
                      type="button"
                      onClick={() => onSelectAction(shop, 'suspended')}
                      style={{
                        background: 'var(--accent-rose-bg)',
                        color: 'var(--accent-rose-text)',
                        padding: '5px 10px',
                        borderRadius: 6,
                        fontWeight: 700,
                        fontSize: 11.5
                      }}
                    >
                      Suspend
                    </button>
                  )}
                  {isSuspended && (
                    <button
                      type="button"
                      onClick={() => onSelectAction(shop, 'approved')}
                      style={{
                        background: 'var(--accent-green)',
                        color: 'var(--text-inverse)',
                        padding: '5px 10px',
                        borderRadius: 6,
                        fontWeight: 700,
                        fontSize: 11.5
                      }}
                    >
                      Reinstate
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
