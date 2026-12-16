import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type Barber,
  type FavouriteAlertPreference,
  type FavouriteStylistItem,
  getCombinedFavouritesCount,
  translate
} from '@quickcut/shared';
import { usePreferences } from '@quickcut/ui';
import type { ShopWithQueueInfo } from '../utils/geo';
import {
  fetchCompletedBookingShopIds,
  fetchFavouriteAlerts,
  fetchFavouriteSalonIds,
  fetchFavouriteStylists,
  fetchStartingPricesAndServicesForShops,
  syncFavouriteSalon,
  syncFavouriteStylist,
  upsertFavouriteAlert
} from '../services/favouritesService';
import { customerSupabaseStorage } from '../services/supabaseStorage';

export interface FavouriteFeedbackToast {
  kind: 'added' | 'removed' | 'error';
  message: string;
  canUndo: boolean;
}

export function useCustomerFavourites(
  customerId: string | undefined,
  shops: readonly ShopWithQueueInfo[]
) {
  const { display } = usePreferences();
  const lang = display.language;

  const [favouriteSalonIds, setFavouriteSalonIds] = useState<string[]>([]);
  const [favouriteStylists, setFavouriteStylists] = useState<FavouriteStylistItem<ShopWithQueueInfo>[]>([]);
  const [alertsMap, setAlertsMap] = useState<Record<string, FavouriteAlertPreference>>({});
  const [startingPriceMap, setStartingPriceMap] = useState<Record<string, number>>({});
  const [serviceNamesMap, setServiceNamesMap] = useState<Record<string, string[]>>({});
  const [completedShopIds, setCompletedShopIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FavouriteFeedbackToast | null>(null);

  const pendingOpsRef = useRef<Set<string>>(new Set());
  const undoActionRef = useRef<(() => Promise<void>) | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showFeedback = useCallback(
    (next: FavouriteFeedbackToast, undoFn?: () => Promise<void>) => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      undoActionRef.current = undoFn ?? null;
      setFeedback(next);
      toastTimerRef.current = setTimeout(() => {
        setFeedback(null);
        undoActionRef.current = null;
      }, 4200);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const loadFavourites = useCallback(async () => {
    if (!customerId) {
      setFavouriteSalonIds([]);
      setFavouriteStylists([]);
      setAlertsMap({});
      setCompletedShopIds(new Set());
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    const localKey = `favourites-${customerId}`;
    try {
      const [remoteSalons, rawLocal, stylists, alerts, completed] = await Promise.all([
        fetchFavouriteSalonIds(customerId),
        Promise.resolve(customerSupabaseStorage.getItem(localKey)).catch(() => null),
        fetchFavouriteStylists(customerId, shops).catch(() => []),
        fetchFavouriteAlerts(customerId).catch(() => ({})),
        fetchCompletedBookingShopIds(customerId).catch(() => new Set<string>())
      ]);

      let localSalons: string[] = [];
      if (rawLocal) {
        try {
          const parsed = JSON.parse(rawLocal);
          if (Array.isArray(parsed)) {
            localSalons = parsed.filter((id): id is string => typeof id === 'string');
          }
        } catch {
          localSalons = [];
        }
      }

      const resolvedSalons = Array.isArray(remoteSalons) ? remoteSalons : localSalons;
      setFavouriteSalonIds(resolvedSalons);
      setFavouriteStylists(stylists);
      setAlertsMap(alerts);
      setCompletedShopIds(completed);

      if (resolvedSalons.length > 0) {
        void Promise.resolve(
          customerSupabaseStorage.setItem(localKey, JSON.stringify(resolvedSalons))
        ).catch(() => undefined);
        const meta = await fetchStartingPricesAndServicesForShops(resolvedSalons);
        setStartingPriceMap(meta.startingPriceMap);
        setServiceNamesMap(meta.serviceNamesMap);
      } else {
        setStartingPriceMap({});
        setServiceNamesMap({});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load favourites.');
    } finally {
      setLoading(false);
    }
  }, [customerId, shops]);

  useEffect(() => {
    void loadFavourites();
  }, [loadFavourites]);

  const toggleFavouriteSalon = useCallback(
    async (shopId: string) => {
      if (!customerId || !shopId) return;
      const opKey = `salon:${shopId}`;
      if (pendingOpsRef.current.has(opKey)) return;
      pendingOpsRef.current.add(opKey);

      const prev = favouriteSalonIds;
      const adding = !prev.includes(shopId);
      const next = adding ? [shopId, ...prev] : prev.filter(id => id !== shopId);
      setFavouriteSalonIds(next);

      const localKey = `favourites-${customerId}`;
      try {
        await syncFavouriteSalon(customerId, shopId, adding);
        await Promise.resolve(
          customerSupabaseStorage.setItem(localKey, JSON.stringify(next))
        ).catch(() => undefined);

        if (adding) {
          const meta = await fetchStartingPricesAndServicesForShops(next);
          setStartingPriceMap(meta.startingPriceMap);
          setServiceNamesMap(meta.serviceNamesMap);
          showFeedback({
            kind: 'added',
            message: translate('favourites.added', lang),
            canUndo: false
          });
        } else {
          showFeedback(
            {
              kind: 'removed',
              message: translate('favourites.removed', lang),
              canUndo: true
            },
            async () => {
              await syncFavouriteSalon(customerId, shopId, true);
              setFavouriteSalonIds(current =>
                current.includes(shopId) ? current : [shopId, ...current]
              );
            }
          );
        }
      } catch {
        setFavouriteSalonIds(prev);
        showFeedback({
          kind: 'error',
          message: 'Could not update favourite. Previous state restored.',
          canUndo: false
        });
      } finally {
        pendingOpsRef.current.delete(opKey);
      }
    },
    [customerId, favouriteSalonIds, lang, showFeedback]
  );

  const toggleFavouriteStylist = useCallback(
    async (barber: Barber, shopId?: string) => {
      if (!customerId || !barber?.id) return;
      const resolvedShopId = shopId || barber.shop_id;
      if (!resolvedShopId) return;

      const opKey = `stylist:${barber.id}`;
      if (pendingOpsRef.current.has(opKey)) return;
      pendingOpsRef.current.add(opKey);

      const prev = favouriteStylists;
      const exists = prev.some(item => item.barber.id === barber.id);
      const adding = !exists;

      if (adding) {
        const verifiedShop = shops.find(s => s.id === resolvedShopId) ?? null;
        const optimistic: FavouriteStylistItem<ShopWithQueueInfo> = {
          barber,
          shop: verifiedShop,
          savedAt: new Date().toISOString(),
          serviceNames: [],
          estimatedWaitMinutes:
            verifiedShop && !(verifiedShop as { is_paused?: boolean }).is_paused
              ? (verifiedShop.estimatedWaitMinutes ?? null)
              : null
        };
        setFavouriteStylists([optimistic, ...prev]);
      } else {
        setFavouriteStylists(prev.filter(item => item.barber.id !== barber.id));
      }

      try {
        await syncFavouriteStylist(customerId, barber.id, resolvedShopId, adding);
        if (adding) {
          const refreshed = await fetchFavouriteStylists(customerId, shops).catch(() => null);
          if (refreshed) setFavouriteStylists(refreshed);
          showFeedback({
            kind: 'added',
            message: translate('favourites.added', lang),
            canUndo: false
          });
        } else {
          showFeedback(
            {
              kind: 'removed',
              message: translate('favourites.removed', lang),
              canUndo: true
            },
            async () => {
              await syncFavouriteStylist(customerId, barber.id, resolvedShopId, true);
              const refreshed = await fetchFavouriteStylists(customerId, shops).catch(() => null);
              if (refreshed) setFavouriteStylists(refreshed);
            }
          );
        }
      } catch {
        setFavouriteStylists(prev);
        showFeedback({
          kind: 'error',
          message: 'Could not update favourite stylist. Previous state restored.',
          canUndo: false
        });
      } finally {
        pendingOpsRef.current.delete(opKey);
      }
    },
    [customerId, favouriteStylists, lang, shops, showFeedback]
  );

  const toggleAlertPreference = useCallback(
    async (pref: FavouriteAlertPreference) => {
      if (!customerId) return;
      const key = `${pref.target_type}:${pref.target_id}`;
      const prev = alertsMap[key];
      setAlertsMap(current => ({ ...current, [key]: pref }));
      try {
        const saved = await upsertFavouriteAlert(customerId, pref);
        setAlertsMap(current => ({ ...current, [key]: saved }));
      } catch (err) {
        setAlertsMap(current => {
          const next = { ...current };
          if (prev) next[key] = prev;
          else delete next[key];
          return next;
        });
        showFeedback({
          kind: 'error',
          message: err instanceof Error ? err.message : 'Unable to save alert preference.',
          canUndo: false
        });
      }
    },
    [alertsMap, customerId, showFeedback]
  );

  const handleUndo = useCallback(async () => {
    const fn = undoActionRef.current;
    if (!fn) return;
    undoActionRef.current = null;
    setFeedback(null);
    try {
      await fn();
    } catch {
      showFeedback({
        kind: 'error',
        message: 'Could not undo favourite change.',
        canUndo: false
      });
    }
  }, [showFeedback]);

  const favouriteStylistIds = useMemo(
    () => favouriteStylists.map(s => s.barber.id),
    [favouriteStylists]
  );

  const totalFavouritesCount = useMemo(
    () => getCombinedFavouritesCount(favouriteSalonIds, favouriteStylistIds),
    [favouriteSalonIds, favouriteStylistIds]
  );

  return {
    favouriteSalonIds,
    favouriteStylists,
    favouriteStylistIds,
    totalFavouritesCount,
    alertsMap,
    startingPriceMap,
    serviceNamesMap,
    completedShopIds,
    loading,
    error,
    feedback,
    dismissFeedback: () => setFeedback(null),
    refreshFavourites: loadFavourites,
    toggleFavouriteSalon,
    toggleFavouriteStylist,
    toggleAlertPreference,
    handleUndo
  };
}
