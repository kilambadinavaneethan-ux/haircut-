import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Keyboard,
  Linking,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions
} from 'react-native';
import * as Location from 'expo-location';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, ModalSheet, useTabBarHeight, useTheme } from '@quickcut/ui';
import { type SalonFilterCategory } from '@quickcut/shared';
import {
  DEFAULT_DISCOVERY_FILTERS,
  type DiscoveryFiltersState
} from '../../utils/discoveryFilters';
import {
  hasValidCoordinates,
  haversineDistanceKm,
  isMapViewSupported,
  type Coordinates,
  type ShopWithQueueInfo as Shop
} from '../../utils/geo';
import { savedMapRadius } from '../../services/customerSettingsService';
import type { SavedDiscoveryLocation } from '../../services/customerDiscoveryLocationService';
import { BookingSelectionSheet } from '../BookingSelectionSheet';
import { mapBookingAction, MapPreviews } from './MapPreviews';
import { MapFilters } from './MapFilters';
import { TrimlyAnimatedLogo } from '../animations';
import { MapSearch } from './MapSearch';
import { initialFilters, mapResults, type MapFiltersState, type Viewport } from './mapResults';
import { useMapCatalog } from './useMapCatalog';
import { selectedSalon, type CameraTarget } from './mapCamera';
import { DiscoveryCanvas } from './DiscoveryCanvas';
import { mapFooterLayout } from './mapFooterLayout';

interface Props {
  onNavigationOffset: (offset: number | undefined) => void;
  navigationHeight: number;
  shops: Shop[];
  initialLocation: Coordinates | null;
  displayLocation: SavedDiscoveryLocation | null;
  recent: readonly SavedDiscoveryLocation[];
  onLocation?: (loc: SavedDiscoveryLocation) => void;
  category: SalonFilterCategory;
  filters: DiscoveryFiltersState;
  query: string;
  name?: string;
  photo?: string | null;
  onPhotoError?: () => void;
  onProfile: () => void;
  activeShopId?: string | null;
  appointmentShopId?: string | null;
  favourites: readonly string[];
  onFavourite?: (id: string) => void;
  onDetail: (shop: Shop, mode?: 'live_queue' | 'appointment') => void;
  onQueue: () => void;
  onExit: () => void;
  unit: 'km' | 'mi';
  motion: boolean;
  active: boolean;
  poll: boolean;
}

type Position = Coordinates & { accuracy?: number };
export function MapDiscovery(p: Props) {
  const theme = useTheme();
  const { onDetail, onQueue, onExit } = p;
  const [initialDistance] = useState(p.filters.distanceKm);
  const insets = useSafeAreaInsets();
  const listBottom = useTabBarHeight() + Math.max(insets.bottom, 8) + 8;
  const [creditHeight, setCreditHeight] = useState(14);
  const { creditBottom, navigationOffset, previewBottom } = mapFooterLayout(
    insets.bottom,
    creditHeight,
    p.navigationHeight
  );
  const { height } = useWindowDimensions();
  const [top, setTop] = useState(insets.top + 164);
  const [sheet, setSheet] = useState(184);
  const [emptyHeight, setEmptyHeight] = useState(120);
  const [list, setList] = useState(!isMapViewSupported());
  const bottom = list ? listBottom : previewBottom;
  const { onNavigationOffset } = p;
  React.useLayoutEffect(() => {
    onNavigationOffset(list ? undefined : navigationOffset);
    return () => onNavigationOffset(undefined);
  }, [list, navigationOffset, onNavigationOffset]);
  const [level, setLevel] = useState<1 | 2>(1);
  const [choice, setChoice] = useState<Shop | null>(null);
  const [cluster, setCluster] = useState<string[]>([]);
  const [tiles, setTiles] = useState<'loading' | 'ok' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  const [request, setRequest] = useState(0);
  const [filters, setFilters] = useState(() => initialFilters(p.filters, p.category));
  const [draft, setDraft] = useState<number | null>();
  const [query, setQuery] = useState(p.query);
  const [center, setCenter] = useState<Coordinates | null>(p.initialLocation ?? p.displayLocation);
  const [areaName, setAreaName] = useState(p.displayLocation?.area ?? 'Nearby');
  const [bounds, setBounds] = useState<Viewport | null>(null);
  const [pending, setPending] = useState<Viewport | null>(null);
  const [gps, setGps] = useState<Position | null>(null);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [camera, setCamera] = useState<CameraTarget | null>(null);
  const [initialized, setInitialized] = useState(false);
  const intent = useRef(0);
  const gpsTask = useRef(0);
  const [viewportHeight, setViewportHeight] = useState(height);
  const radius = filters.radius;
  const scope = useMemo(() => ({ center, radius, bounds }), [center, radius, bounds]);
  const catalog = useMapCatalog(p.shops, scope, draft, initialized && p.active, p.poll);
  const favourites = useMemo(() => [...p.favourites], [p.favourites]);
  const { results, distances } = useMemo(
    () => mapResults(catalog.rows, center, bounds, filters, query, favourites),
    [catalog.rows, center, bounds, filters, query, favourites]
  );
  const selected = selectedSalon(results, selectedId);
  const count = useCallback(
    (next: MapFiltersState, exitArea = false) => {
      const rows = exitArea || next.radius !== radius ? catalog.preview : catalog.rows;
      if (!rows || catalog.loading) return -1;
      return mapResults(rows, center, exitArea ? null : bounds, next, query, favourites).results
        .length;
    },
    [catalog.rows, catalog.preview, catalog.loading, center, bounds, query, favourites, radius]
  );
  useEffect(() => {
    if (selectedId !== (selected?.id ?? null)) setSelectedId(selected?.id ?? null);
  }, [selectedId, selected?.id]);

  function changeArea(point: Coordinates, name: string, km: number, ms: number) {
    intent.current++;
    setPending(null);
    setBounds(null);
    setCenter(point);
    setAreaName(name);
    setSelectedId(null);
    setLevel(1);
    setNotice('');
    setFilters(old => ({ ...old, radius: km }));
    setCamera({ kind: 'area', center: point, radius: km, durationMs: ms });
  }
  async function locate(explicit: boolean) {
    const job = ++gpsTask.current;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const started = explicit ? ++intent.current : intent.current;
    setLocating(explicit);
    if (explicit) {
      setNotice('');
    }
    try {
      const perm = await (explicit
        ? Location.requestForegroundPermissionsAsync()
        : Location.getForegroundPermissionsAsync());
      if (job !== gpsTask.current) return;
      if (!perm.granted) {
        setGps(null);
        if ((explicit || !center) && started === intent.current)
          setNotice('Location permission off. Search for a city.');
        return;
      }
      if (!(await Location.hasServicesEnabledAsync())) throw Error();
      const { coords } = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(new Error()), 10000);
        })
      ]);
      if (job !== gpsTask.current) return;
      const position = {
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy ?? undefined
      };
      setGps(position);
      if (started === intent.current && (explicit || !center)) {
        changeArea(position, 'My location', radius ?? 5, explicit ? 750 : 0);
        if (explicit) setQuery('');
        if ((position.accuracy ?? 0) > 500)
          setNotice('Approximate location. Search for a city to refine.');
      }
    } catch {
      if (job === gpsTask.current && started === intent.current && (explicit || !center))
        setNotice('GPS unavailable. Choose a city or retry.');
    } finally {
      clearTimeout(timeout);
      if (job === gpsTask.current) setLocating(false);
    }
  }
  const locateRef = useRef(locate);
  React.useLayoutEffect(() => {
    locateRef.current = locate;
  });
  useEffect(() => {
    let cancelled = false;
    savedMapRadius().then(saved => {
      if (cancelled) return;
      if (saved && initialDistance == null && !intent.current)
        setFilters(f => ({ ...f, radius: saved }));
      setInitialized(true);
    });
    return () => {
      cancelled = true;
    };
  }, [initialDistance]);
  useEffect(() => {
    const generation = gpsTask;
    if (initialized && p.active && !gps) void locateRef.current(false);
    return () => {
      generation.current++;
    };
  }, [initialized, p.active, gps]);
  const changeRadius = useCallback(
    (km: number | null) => {
      intent.current++;
      setFilters(old => ({ ...old, radius: km }));
      setBounds(null);
      setPending(null);
      if (center && km !== null) setCamera({ kind: 'area', center, radius: km, durationMs: 480 });
    },
    [center]
  );
  const choose = useCallback(
    (id: string, onlyIfHidden = false) => {
      const shop = results.find(row => row.id === id);
      if (!shop) return;
      intent.current++;
      setSelectedId(id);
      setCluster([]);
      setPending(null);
      if (!hasValidCoordinates(shop)) {
        setNotice('Map location missing. Open salon details.');
        return;
      }
      setNotice('');
      const km =
        selected && hasValidCoordinates(selected) ? haversineDistanceKm(selected, shop) : 0;
      setCamera({ kind: 'shop', id, onlyIfHidden, durationMs: km > 50 ? 950 : km > 3 ? 620 : 390 });
    },
    [results, selected]
  );
  const selectCard = useCallback((id: string) => choose(id), [choose]);
  const selectMarker = useCallback((id: string) => choose(id, true), [choose]);
  const inspect = useCallback((v: Viewport) => {
    intent.current++;
    setPending(v);
    setCamera(null);
    Keyboard.dismiss();
  }, []);
  function searchArea() {
    if (!pending) return;
    intent.current++;
    setBounds(pending);
    setCenter({ latitude: pending.latitude, longitude: pending.longitude });
    setAreaName('Map area');
    setPending(null);
    setNotice('');
    setCamera(null);
  }
  function pickCity(place: SavedDiscoveryLocation) {
    setQuery('');
    changeArea(
      { latitude: place.latitude, longitude: place.longitude },
      place.area,
      radius ?? 5,
      950
    );
    p.onLocation?.(place);
  }
  const open = useCallback(
    (shop: Shop) => {
      onDetail(
        shop,
        filters.appointmentsOnly && shop.supports_appointments !== false
          ? 'appointment'
          : 'live_queue'
      );
    },
    [filters.appointmentsOnly, onDetail]
  );
  const act = useCallback(
    (shop: Shop) => {
      const action = mapBookingAction(
        shop,
        p.activeShopId,
        p.appointmentShopId,
        filters.appointmentsOnly
      );
      if (action.disabled) return;
      if (action.kind === 'view_queue' || action.kind === 'view_appointment') onQueue();
      else if (action.kind === 'book_now') setChoice(shop);
      else onDetail(shop, action.targetMode ?? 'live_queue');
    },
    [p.activeShopId, p.appointmentShopId, filters.appointmentsOnly, onQueue, onDetail]
  );
  const back = useCallback(() => {
    if (list && isMapViewSupported()) setList(false);
    else if (level === 2) setLevel(1);
    else onExit();
    return true;
  }, [list, level, onExit]);
  useEffect(() => {
    if (!p.active) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', back);
    return () => sub.remove();
  }, [back, p.active]);

  const surface = { backgroundColor: theme.colors.mapControls };
  const label = { color: theme.colors.ink, fontWeight: '700' as const };
  const searching = !!pending && !list;
  const busy = catalog.loading || !initialized;
  const warning =
    notice ||
    catalog.warning ||
    (!list && tiles === 'error' ? 'Map unavailable. Retry tiles.' : '');
  const searchCity = () => {
    setQuery('');
    setRequest(n => n + 1);
  };
  function recover() {
    if (notice) {
      setNotice('');
      if (notice.includes('permission')) void Linking.openSettings().catch(() => {});
      else if (notice.startsWith('GPS')) void locate(true);
      else if (notice.startsWith('Approximate')) searchCity();
      else if (selected) open(selected);
    } else if (catalog.warning) catalog.retry();
    else setRetry(n => n + 1);
  }
  function clear() {
    setQuery('');
    setFilters({ ...initialFilters(DEFAULT_DISCOVERY_FILTERS, 'all'), radius });
  }
  const filteredOut =
    !results.length &&
    mapResults(
      catalog.rows,
      center,
      bounds,
      { ...initialFilters(DEFAULT_DISCOVERY_FILTERS, 'all'), radius },
      '',
      favourites
    ).results.length > 0;
  const emptyText =
    !center && radius !== null
      ? 'Choose a location to see nearby salons.'
      : bounds || radius === null
        ? 'No salons found in this area.'
        : 'No salons found within ' + radius + ' km.';
  const button = (text: string, press: () => void) => (
    <Pressable
      style={[styles.action, { backgroundColor: theme.colors.surface }]}
      onPress={press}
      accessibilityRole="button"
    >
      <AppText variant="caption" style={label}>
        {text}
      </AppText>
    </Pressable>
  );

  return (
    <View
      style={{ flex: 1, backgroundColor: theme.colors.background }}
      onLayout={e => setViewportHeight(e.nativeEvent.layout.height)}
    >
      {initialized && (
        <DiscoveryCanvas
          shops={results}
          selectedId={selected?.id ?? null}
          center={center}
          radius={radius ?? 5}
          gps={gps}
          top={top}
          left={insets.left}
          right={insets.right}
          creditBottom={creditBottom}
          onCreditHeight={setCreditHeight}
          bottom={Math.min(
            Math.max(bottom, viewportHeight - top - 88),
            bottom + (results.length ? sheet : emptyHeight)
          )}
          motion={p.motion}
          camera={camera}
          retry={retry}
          onTiles={setTiles}
          onSelect={selectMarker}
          onViewport={inspect}
          onCluster={setCluster}
        />
      )}
      {list && (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.background }]} />
      )}
      <View
        pointerEvents="box-none"
        style={[
          styles.header,
          {
            paddingTop: insets.top + 8,
            paddingLeft: insets.left + 12,
            paddingRight: insets.right + 12
          }
        ]}
        onLayout={e => setTop(Math.ceil(e.nativeEvent.layout.height))}
      >
        <View style={{ height: 48 }} pointerEvents="none" />
        <MapFilters
          filters={filters}
          shops={catalog.preview ?? catalog.rows}
          onChange={setFilters}
          onRadius={changeRadius}
          count={count}
          area={!!bounds}
          onPreviewRadius={setDraft}
        />
        <View style={styles.tools} pointerEvents="box-none">
          {isMapViewSupported() && (
            <Pressable
              style={[styles.pill, surface]}
              onPress={() => setList(v => !v)}
              accessibilityRole="button"
            >
              <Ionicons
                name={list ? 'map-outline' : 'list-outline'}
                size={18}
                color={label.color}
              />
              <AppText variant="caption" style={label}>
                {list ? 'Map' : 'List'}
              </AppText>
            </Pressable>
          )}
          <Pressable
            style={[
              styles.pill,
              { flexShrink: 1 },
              searching ? { backgroundColor: theme.colors.activeTabBackground } : surface
            ]}
            onPress={searching ? searchArea : searchCity}
            accessibilityRole="button"
          >
            {busy || (!list && tiles === 'loading') ? (
              <TrimlyAnimatedLogo size={20} />
            ) : (
              <Ionicons
                name={searching ? 'search' : 'location-outline'}
                color={searching ? theme.colors.activeTabText : label.color}
                size={16}
              />
            )}
            <AppText
              variant="caption"
              numberOfLines={1}
              style={[label, { flexShrink: 1 }, searching && { color: theme.colors.activeTabText }]}
            >
              {searching ? 'Search this area' : areaName + ' · ' + results.length}
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="My location"
            disabled={locating}
            style={[styles.pill, surface, { width: 44 }]}
            onPress={() => void locate(true)}
          >
            {locating ? (
              <TrimlyAnimatedLogo size={20} />
            ) : (
              <Ionicons name="locate" color={label.color} size={21} />
            )}
          </Pressable>
        </View>
        {!!warning && (
          <Pressable style={[styles.pill, surface]} accessibilityRole="button" onPress={recover}>
            <AppText variant="caption" style={[label, { flexShrink: 1 }]}>
              {warning}
            </AppText>
            <Ionicons name={notice ? 'arrow-forward' : 'refresh'} color={label.color} size={18} />
          </Pressable>
        )}
      </View>
      <View
        style={{
          position: 'absolute',
          zIndex: 9,
          top: insets.top + 8,
          left: insets.left + 12,
          right: insets.right + 12
        }}
      >
        <MapSearch
          name={p.name}
          photo={p.photo}
          onPhotoError={p.onPhotoError}
          query={query}
          onQuery={setQuery}
          shops={p.shops}
          results={results}
          onChoose={pickCity}
          onSalon={selectCard}
          recent={p.recent}
          onBack={back}
          onProfile={p.onProfile}
          searchRequest={request}
        />
      </View>
      {results.length > 0 ? (
        <MapPreviews
          shops={results}
          selectedId={selected?.id ?? null}
          distances={distances}
          unit={p.unit}
          favourites={favourites}
          onFavourite={p.onFavourite}
          onSelect={selectCard}
          onOpen={open}
          onAction={act}
          activeShopId={p.activeShopId}
          appointmentShopId={p.appointmentShopId}
          preferAppointment={filters.appointmentsOnly}
          list={list}
          level={level}
          onLevel={setLevel}
          top={top}
          bottom={bottom}
          motion={p.motion}
          onHeight={reportHeight}
        />
      ) : (
        <View
          style={[
            styles.empty,
            surface,
            { bottom, left: insets.left + 12, right: insets.right + 12 }
          ]}
          onLayout={e => setEmptyHeight(e.nativeEvent.layout.height)}
        >
          <AppText weight="700">
            {busy
              ? 'Finding salons…'
              : catalog.warning
                ? 'Salon information unavailable.'
                : query || filteredOut
                  ? 'No matching salons.'
                  : emptyText}
          </AppText>
          {!busy && (
            <View style={styles.actions}>
              {center &&
                radius !== null &&
                radius < 10 &&
                button('Expand to 10 km', () => changeRadius(10))}
              {center &&
                radius !== null &&
                radius < 25 &&
                button('Expand to 25 km', () => changeRadius(25))}
              {button('Search another location', searchCity)}
              {button('Clear filters', clear)}
            </View>
          )}
        </View>
      )}
      <ModalSheet
        visible={cluster.length > 0}
        title="Salons at this location"
        onClose={() => setCluster([])}
      >
        {results
          .filter(row => cluster.includes(row.id))
          .map(shop => (
            <Pressable
              accessibilityRole="button"
              key={shop.id}
              style={styles.cluster}
              onPress={() => selectCard(shop.id)}
            >
              <AppText weight="700">{shop.name}</AppText>
              <AppText variant="caption">{shop.address}</AppText>
            </Pressable>
          ))}
      </ModalSheet>
      <BookingSelectionSheet
        visible={!!choice}
        shop={choice}
        distanceKm={choice ? (distances[choice.id] ?? null) : null}
        distanceUnit={p.unit}
        onClose={() => setChoice(null)}
        onSelectMode={(shop, mode) => {
          setChoice(null);
          onDetail(shop, mode);
        }}
      />
    </View>
  );
  function reportHeight(h: number) {
    if (h > 0) setSheet(h);
  }
}
const styles = StyleSheet.create({
  header: { position: 'absolute', left: 0, right: 0, top: 0, zIndex: 5, gap: 8, paddingBottom: 8 },
  tools: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  pill: {
    minHeight: 44,
    paddingHorizontal: 12,
    gap: 5,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowOpacity: 0.15,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 3 }
  },
  empty: {
    position: 'absolute',
    borderRadius: 24,
    padding: 14,
    gap: 8,
    elevation: 5,
    shadowOpacity: 0.15,
    shadowRadius: 8
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  action: { paddingHorizontal: 8, minHeight: 42, justifyContent: 'center', borderRadius: 14 },
  cluster: { paddingVertical: 14, gap: 4 }
});
