import React, {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import {
  Animated,
  FlatList,
  Image,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { COLORS, evaluateShopBookingAvailability, getApprovedSalonLogoUrl } from '@quickcut/shared';
import { SalonLogo, useTheme } from '@quickcut/ui';
import { FavouriteHeartButton } from '../../screens/Favourites/FavouriteHeartButton';
import { queuePhotos } from '../../screens/LiveQueue/queuePresentation';
import { homeRating } from '../../utils/homeShelves';
import { verifiedWait } from './mapResults';
import {
  buildCompactPreviewSummary,
  formatCompactDistance,
  resolveSalonPrimaryAction
} from '../../utils/discoveryFilters';
import { hasValidCoordinates, openShopDirections, type ShopWithQueueInfo } from '../../utils/geo';
import { TrimlyLogo } from '../Brand';

type Shop = ShopWithQueueInfo;
type Props = {
  shops: Shop[];
  selectedId: string | null;
  distances: Record<string, number>;
  unit: 'km' | 'mi';
  favourites: string[];
  onFavourite?: (id: string) => void;
  onSelect: (id: string) => void;
  onOpen: (shop: Shop) => void;
  onAction: (shop: Shop) => void;
  activeShopId?: string | null;
  appointmentShopId?: string | null;
  preferAppointment: boolean;
  list: boolean;
  level: 1 | 2;
  onLevel: (value: 1 | 2) => void;
  bottom: number;
  top: number;
  onHeight: (h: number) => void;
  motion: boolean;
};

function availability(shop: Shop) {
  return evaluateShopBookingAvailability(shop, {
    queueLength: shop.stale || shop.supports_live_queue === false ? null : shop.queueLength
  });
}

export function mapBookingAction(
  shop: Shop,
  activeShopId?: string | null,
  appointmentShopId?: string | null,
  preferAppointment = false,
  openEval = availability(shop)
) {
  if (shop.id === appointmentShopId && shop.id !== activeShopId) {
    return { kind: 'view_appointment', label: 'View Appointment', disabled: false } as const;
  }
  return resolveSalonPrimaryAction({
    shop,
    openEval,
    hasActiveTicket: !!activeShopId,
    activeTicketShopId: activeShopId,
    preferAppointment: shop.id !== activeShopId && (preferAppointment || !openEval.isOpen)
  });
}

// Use only the salon's existing, approved cover and the same public gallery paths as Details.
function Photograph({ shop, compact, height }: { shop: Shop; compact: boolean; height: number }) {
  const [failed, setFailed] = useState<string[]>([]);
  // The queue helper returns the approved cover last. Prefer it on the map.
  const uri = queuePhotos(shop)
    .reverse()
    .find(url => !failed.includes(url));
  const logo = getApprovedSalonLogoUrl(shop);
  return (
    <View style={[styles.art, compact ? styles.thumbnail : { height }]} pointerEvents="none">
      {uri ? (
        <Image
          style={StyleSheet.absoluteFill}
          source={{ uri, cache: 'force-cache' }}
          resizeMode="cover"
          onError={() => setFailed(prev => [...prev, uri])}
        />
      ) : (
        <>
          <View style={styles.halo} />
          {compact && logo ? (
            <SalonLogo name={shop.name} uri={logo} size={48} />
          ) : (
            <TrimlyLogo size={compact ? 44 : height * 0.8} />
          )}
        </>
      )}
      {!compact && (
        <View style={styles.logo}>
          <SalonLogo name={shop.name} uri={logo} size={40} />
        </View>
      )}
    </View>
  );
}

type CardProps = Pick<
  Props,
  | 'unit'
  | 'onOpen'
  | 'onAction'
  | 'onFavourite'
  | 'activeShopId'
  | 'appointmentShopId'
  | 'preferAppointment'
> & {
  shop: Shop;
  selected: boolean;
  favourite: boolean;
  distance?: number;
  compact: boolean;
  list: boolean;
  photoHeight: number;
};

const PreviewCard = memo(function PreviewCard({
  shop,
  selected,
  favourite,
  distance,
  unit,
  compact,
  list,
  photoHeight,
  onOpen,
  onAction,
  onFavourite,
  activeShopId,
  appointmentShopId,
  preferAppointment
}: CardProps) {
  const { colors } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const open = availability(shop);
  const summary = buildCompactPreviewSummary(shop, open);
  const action = mapBookingAction(shop, activeShopId, appointmentShopId, preferAppointment, open);
  const distanceText = formatCompactDistance(distance, unit);
  const rating = homeRating(shop);
  const { rating_count: reviews } = shop as Shop & { rating_count?: number };
  const wait = verifiedWait(shop);
  const live = shop.supports_live_queue !== false && open.isOpen;
  const queue =
    live && wait != null
      ? shop.queueLength + ' waiting  ·  ' + (wait === 0 ? 'No wait' : '~' + wait + ' min')
      : live
        ? 'Wait unavailable'
        : compact
          ? summary.metaLine.split(' • ').pop()
          : null;
  const body = (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Open salon details, services and reviews"
      onPress={() => onOpen(shop)}
    >
      {!compact && <Photograph shop={shop} compact={false} height={photoHeight} />}
      <View style={styles.body}>
        <View style={[styles.row, compact && onFavourite && { paddingRight: 44 }]}>
          {compact && <Photograph shop={shop} compact height={48} />}
          <View style={styles.flex}>
            <Text style={[styles.name, { color: colors.text }]} numberOfLines={compact ? 1 : 2}>
              {shop.name}
            </Text>
            <View style={styles.details}>
              {distanceText && (
                <Text style={[styles.distance, { color: colors.ink }]}>{distanceText}</Text>
              )}
              {!hasValidCoordinates(shop) && (
                <Text style={{ color: colors.textSecondary }}>Location unavailable</Text>
              )}
              {rating > 0 && (
                <Text style={[styles.info, { color: colors.text }]}>
                  ★ {rating.toFixed(1)} ({reviews})
                </Text>
              )}
              {!compact && (
                <Text style={[styles.info, { color: colors.textSecondary }]}>
                  {summary.metaLine}
                </Text>
              )}
            </View>
          </View>
        </View>
        <View style={[styles.details, { justifyContent: 'space-between' }]}>
          {queue && <Text style={[styles.info, { color: colors.text }]}>{queue}</Text>}
          <Text style={[styles.distance, { color: colors.ink }]}>{summary.priceText}</Text>
        </View>
        {!compact && !!shop.serviceNames?.length && (
          <Text style={[styles.info, { color: colors.textSecondary }]} numberOfLines={1}>
            {shop.serviceNames.slice(0, 3).join('  ·  ')}
          </Text>
        )}
        {!compact && (!!shop.barberNames?.length || shop.hasAvailableBarber) && (
          <Text style={[styles.info, { color: colors.textSecondary }]} numberOfLines={1}>
            {shop.hasAvailableBarber ? 'Stylist available' : 'Stylists'}
            {shop.barberNames?.length ? '  ·  ' + shop.barberNames.slice(0, 3).join(', ') : ''}
          </Text>
        )}
      </View>
    </Pressable>
  );
  const directions = hasValidCoordinates(shop) || !!shop.address;
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: selected ? colors.accent : colors.border },
        !list && styles.flex
      ]}
    >
      {list ? (
        body
      ) : (
        <ScrollView nestedScrollEnabled style={styles.flex} showsVerticalScrollIndicator={false}>
          {body}
        </ScrollView>
      )}
      {onFavourite && (
        <FavouriteHeartButton
          isFavourite={favourite}
          onPress={() => onFavourite(shop.id)}
          style={[styles.heart, { backgroundColor: colors.surface }]}
        />
      )}
      <View style={styles.footer}>
        {directions && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Directions"
            onPress={() => openShopDirections(shop)}
            style={[styles.button, { backgroundColor: colors.surfaceMuted }]}
          >
            <Ionicons name="navigate-outline" color={colors.ink} size={19} />
            {!compact && width / fontScale >= 380 && (
              <Text style={[styles.distance, { color: colors.ink }]}>Directions</Text>
            )}
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: action.disabled }}
          disabled={action.disabled}
          onPress={() => onAction(shop)}
          style={[
            styles.flex,
            styles.button,
            { backgroundColor: action.disabled ? colors.surfaceMuted : colors.buttonBackground }
          ]}
        >
          <Text
            style={[
              styles.primary,
              { color: action.disabled ? colors.textSecondary : colors.buttonText }
            ]}
          >
            {action.label}
          </Text>
        </Pressable>
      </View>
    </View>
  );
});

const keyFor = (shop: Shop) => shop.id;

function usePreviewList(list: boolean, selectedId: string | null, index: number, motion: boolean) {
  const ref = useRef<FlatList<Shop>>(null);
  const [mounted, setMounted] = useState(list);
  const lastSelection = useRef<string | null>(null);
  const opacity = useRef(new Animated.Value(list ? 1 : 0)).current;
  useEffect(() => {
    if (list) setMounted(true);
    if (!list || !motion) return opacity.setValue(list ? 1 : 0);
    const animation = Animated.timing(opacity, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true
    });
    animation.start();
    return () => animation.stop();
  }, [list, motion, opacity]);
  useEffect(() => {
    // Restore the original reading position unless the selection actually changed.
    if (!list || index < 0 || lastSelection.current === selectedId) return;
    const id = requestAnimationFrame(() => {
      lastSelection.current = selectedId;
      ref.current?.scrollToIndex({ index, animated: false });
    });
    return () => cancelAnimationFrame(id);
  }, [index, list, selectedId]);
  return { ref, mounted, opacity };
}

// A scroll command never owns a gesture. Invalidate active gestures when marker selection,
// result order or layout changes, even if an older native momentum event arrives later.
function useCarousel(props: Props, stride: number) {
  const { shops, selectedId, list, motion, onSelect } = props;
  const ref = useRef<FlatList<Shop>>(null);
  const index = shops.findIndex(shop => shop.id === selectedId);
  const order = useMemo(() => shops.map(keyFor).join('|'), [shops]);
  const gesture = useRef<{ released: boolean; x: number } | null>(null);
  const settledId = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const previous = useRef({ index, stride, order, list });
  const reset = useCallback(() => {
    clearTimeout(timer.current);
    gesture.current = null;
  }, []);
  useLayoutEffect(() => {
    reset();
    const last = previous.current;
    previous.current = { index, stride, order, list };
    const alreadySettled =
      settledId.current === selectedId && last.order === order && last.stride === stride;
    settledId.current = null;
    if (index >= 0 && !list && !alreadySettled) {
      ref.current?.scrollToOffset({
        offset: index * stride,
        animated:
          motion &&
          !last.list &&
          stride === last.stride &&
          order === last.order &&
          Math.abs(index - last.index) === 1
      });
    }
    return reset;
  }, [index, selectedId, stride, order, list, motion, reset]);

  const settle = (x: number) => {
    if (!gesture.current?.released) return;
    reset();
    const next = shops[Math.max(0, Math.min(shops.length - 1, Math.round(x / stride)))];
    if (next && next.id !== selectedId) {
      settledId.current = next.id;
      onSelect(next.id);
    }
  };
  const track = (x: number) => {
    const current = gesture.current;
    if (!current?.released) return;
    current.x = x;
    clearTimeout(timer.current);
    // Short drags can end without momentum on Android.
    timer.current = setTimeout(() => {
      if (gesture.current === current) settle(current.x);
    }, 140);
  };
  return { ref, index, reset, gesture, settle, track };
}

export function MapPreviews(props: Props) {
  const { shops, selectedId, list, level, motion, bottom, top, onLevel, onOpen, onHeight } = props;
  const window = useWindowDimensions();
  const { fontScale } = window;
  const [frame, setFrame] = useState<{ width: number; height: number }>();
  const { width, height } = frame ?? window;
  const { colors } = useTheme();
  const stride = Math.min(width, 600);
  const available = Math.max(0, height - top - bottom);
  const low = Math.min(available, Math.max(190, Math.round(height * 0.2), 124 + 66 * fontScale));
  const high = Math.max(
    low,
    Math.min(available - 88, Math.max(Math.round(height * 0.45), 320 + 48 * fontScale))
  );
  const target = level === 1 ? low : high;
  const sheetHeight = useRef(new Animated.Value(target)).current;
  const carousel = useCarousel(props, stride);
  const selected = shops[carousel.index];
  const verticalList = usePreviewList(list, selectedId, carousel.index, motion);
  const report = useRef(onHeight);
  report.current = onHeight;
  const visible = !list && !!shops.length;
  useLayoutEffect(() => {
    report.current(visible ? target : 0);
  }, [visible, target]);
  const springTo = useCallback(
    (value: number) => {
      if (!motion) return sheetHeight.setValue(value);
      Animated.spring(sheetHeight, {
        toValue: value,
        damping: 30,
        stiffness: 320,
        overshootClamping: true,
        useNativeDriver: false
      }).start();
    },
    [motion, sheetHeight]
  );
  useEffect(() => {
    springTo(target);
    return () => sheetHeight.stopAnimation();
  }, [springTo, target, sheetHeight]);
  const expand = () => {
    if (level === 1 && high > low) onLevel(2);
    else if (selected) onOpen(selected);
  };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dy) > 5 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) =>
          sheetHeight.setValue(Math.max(low, Math.min(high, target - g.dy))),
        onPanResponderRelease: (_, g) => {
          if (g.dy < -36 || g.vy < -0.6) {
            if (level === 1 && high > low) onLevel(2);
            else if (selected) onOpen(selected);
          } else if (g.dy > 36 || g.vy > 0.6) onLevel(1);
          springTo(target);
        },
        onPanResponderTerminate: () => springTo(target)
      }),
    [sheetHeight, low, high, target, level, onLevel, selected, onOpen, springTo]
  );
  const favourites = useMemo(() => new Set(props.favourites), [props.favourites]);
  const handlers = useRef(props);
  useLayoutEffect(() => {
    handlers.current = props;
  });
  const showDetails = useCallback((shop: Shop) => {
    const current = handlers.current;
    if (shop.id !== current.selectedId) current.onSelect(shop.id);
    current.onOpen(shop);
  }, []);
  const primary = useCallback((shop: Shop) => {
    const current = handlers.current;
    if (shop.id !== current.selectedId) current.onSelect(shop.id);
    current.onAction(shop);
  }, []);
  const toggleFavourite = useCallback((id: string) => handlers.current.onFavourite?.(id), []);
  const renderCard = (shop: Shop, vertical: boolean) => (
    <PreviewCard
      shop={shop}
      list={vertical}
      compact={!vertical && level === 1}
      photoHeight={vertical ? 136 : Math.round(Math.min(144, high * 0.28))}
      selected={shop.id === selectedId}
      distance={props.distances[shop.id]}
      unit={props.unit}
      favourite={favourites.has(shop.id)}
      onFavourite={props.onFavourite ? toggleFavourite : undefined}
      onOpen={showDetails}
      onAction={primary}
      activeShopId={props.activeShopId}
      appointmentShopId={props.appointmentShopId}
      preferAppointment={props.preferAppointment}
    />
  );
  return (
    <View
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
      onLayout={e => {
        const { width: w, height: h } = e.nativeEvent.layout;
        if (w > 0 && h > 0 && (w !== width || h !== height)) setFrame({ width: w, height: h });
      }}
    >
      {(verticalList.mounted || list) && (
        <Animated.View
          pointerEvents={list ? 'auto' : 'none'}
          accessibilityElementsHidden={!list}
          importantForAccessibility={list ? 'auto' : 'no-hide-descendants'}
          style={[
            styles.list,
            { top, bottom, opacity: verticalList.opacity, backgroundColor: colors.background }
          ]}
        >
          <FlatList
            ref={verticalList.ref}
            onScrollToIndexFailed={({ index, averageItemLength }) =>
              verticalList.ref.current?.scrollToOffset({
                offset: index * averageItemLength,
                animated: false
              })
            }
            data={shops}
            keyExtractor={keyFor}
            initialNumToRender={4}
            windowSize={5}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => renderCard(item, true)}
          />
        </Animated.View>
      )}
      {visible && (
        <Animated.View
          style={[
            styles.sheet,
            { bottom, width: stride, height: sheetHeight, backgroundColor: colors.surface }
          ]}
        >
          <View {...pan.panHandlers}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={level === 1 ? 'Expand preview' : 'Open salon details'}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
              onAccessibilityAction={e =>
                e.nativeEvent.actionName === 'increment' ? expand() : onLevel(1)
              }
              onPress={expand}
              style={styles.handle}
            >
              <View style={[styles.grip, { backgroundColor: colors.borderStrong }]} />
              {level === 2 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Collapse preview"
                  hitSlop={8}
                  style={styles.collapse}
                  onPress={() => onLevel(1)}
                >
                  <Ionicons name="chevron-down" size={20} color={colors.text} />
                </Pressable>
              )}
            </Pressable>
          </View>
          <FlatList
            ref={carousel.ref}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            style={styles.flex}
            data={shops}
            keyExtractor={keyFor}
            initialNumToRender={3}
            windowSize={5}
            initialScrollIndex={Math.max(0, carousel.index)}
            scrollEventThrottle={32}
            getItemLayout={(_, index) => ({ index, length: stride, offset: index * stride })}
            onScrollBeginDrag={() => {
              carousel.reset();
              carousel.gesture.current = { released: false, x: 0 };
            }}
            onScrollEndDrag={e => {
              if (carousel.gesture.current) carousel.gesture.current.released = true;
              carousel.track(e.nativeEvent.contentOffset.x);
            }}
            onScroll={e => carousel.track(e.nativeEvent.contentOffset.x)}
            onMomentumScrollEnd={e => carousel.settle(e.nativeEvent.contentOffset.x)}
            renderItem={({ item }) => (
              <View style={{ width: stride, paddingHorizontal: 8 }}>{renderCard(item, false)}</View>
            )}
          />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  list: { position: 'absolute', left: 0, right: 0 },
  listContent: { padding: 16, gap: 16, maxWidth: 600, width: '100%', alignSelf: 'center' },
  sheet: {
    position: 'absolute',
    alignSelf: 'center',
    borderRadius: 24,
    elevation: 9,
    shadowColor: COLORS.brand.espresso,
    shadowOpacity: 0.2,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 12,
    paddingBottom: 8
  },
  handle: { height: 28, justifyContent: 'center', alignItems: 'center' },
  grip: { width: 44, height: 5, borderRadius: 4 },
  collapse: { position: 'absolute', right: 20 },
  card: { borderWidth: 1.5, borderRadius: 18, overflow: 'hidden' },
  art: {
    backgroundColor: COLORS.brand.espresso,
    experimental_backgroundImage:
      'linear-gradient(135deg, ' +
      COLORS.brand.espresso +
      ' 5%, ' +
      COLORS.light.text.secondary +
      ' 58%, ' +
      COLORS.brand.espresso +
      ' 100%)',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center'
  },
  halo: {
    position: 'absolute',
    width: 168,
    height: 168,
    borderColor: COLORS.brand.gold + '30',
    borderWidth: 16,
    borderRadius: 84
  },
  logo: {
    position: 'absolute',
    left: 12,
    bottom: 8,
    borderWidth: 2,
    borderColor: COLORS.brand.cream,
    borderRadius: 24
  },
  thumbnail: { width: 48, height: 48, borderRadius: 12 },
  body: { paddingHorizontal: 12, paddingVertical: 8, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heart: { position: 'absolute', top: 8, right: 8 },
  name: { fontSize: 17, fontWeight: '700', marginBottom: 2 },
  details: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
    rowGap: 4
  },
  distance: { fontSize: 14, fontWeight: '700' },
  info: { fontSize: 13, fontWeight: '500' },
  footer: { paddingHorizontal: 8, paddingBottom: 8, flexDirection: 'row', gap: 8 },
  button: {
    minHeight: 48,
    minWidth: 48,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 14,
    flexDirection: 'row',
    paddingHorizontal: 12,
    gap: 6
  },
  primary: { fontSize: 15, fontWeight: '700', textAlign: 'center', flexShrink: 1 }
});
