import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';
import * as Notifications from 'expo-notifications';
import {
  Barber,
  CheckoutError,
  evaluateShopBookingAvailability,
  getShopLocalClock,
  parseShopTimeToMinutes,
  Service
} from '@quickcut/shared';
import { fetchShopCatalog, joinShopQueue } from '../services/shopsService';
import type { ShopWithQueueInfo } from '../utils/geo';

interface UseShopDetailOptions {
  visible: boolean;
  shop: ShopWithQueueInfo | null;
  queueLength: number | null;
  hasActiveTicket: boolean;
  activeTicketNumber?: number;
  activeShopName?: string;
  onJoinedQueueSuccess: (queueEntryId: string) => void;
  onClose: () => void;
}

export function useShopDetail({
  visible,
  shop,
  queueLength,
  hasActiveTicket,
  activeTicketNumber,
  activeShopName,
  onJoinedQueueSuccess,
  onClose
}: UseShopDetailOptions) {
  const [services, setServices] = useState<Service[]>([]);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [holidayDates, setHolidayDates] = useState<string[]>([]);
  const [loadingServices, setLoadingServices] = useState(false);
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const [isJoining, setIsJoining] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<CheckoutError | null>(null);
  const [fee, setFee] = useState<number | null>(null);
  const [feesEnabled, setFeesEnabled] = useState<boolean>(true);
  const [barberId, setBarberId] = useState<string | null>(null);
  const [notifyRequested, setNotifyRequested] = useState(false);

  const generation = useRef(0);
  const joinLockRef = useRef(false);
  const shopId = shop?.id;

  const loadCatalog = useCallback(async () => {
    if (!shopId || !visible) return;
    const id = ++generation.current;
    setLoadingServices(true);
    setCatalogError(null);
    setCheckoutError(null);
    setBarberId(null);
    setSelectedServiceId(null);
    setFee(null);
    setServices([]);
    setBarbers([]);
    setHolidayDates([]);
    setNotifyRequested(false);
    try {
      const result = await fetchShopCatalog(shopId);
      if (id !== generation.current) return;
      setServices(result.services);
      setBarbers(result.barbers);
      setFee(result.fee);
      setFeesEnabled(result.feesEnabled);
      setHolidayDates(result.holidayDates);
      setSelectedServiceId(result.services[0]?.id ?? null);
    } catch (err: unknown) {
      if (id === generation.current) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to verify services and prices. Please retry.';
        setCatalogError(msg);
      }
    } finally {
      if (id === generation.current) setLoadingServices(false);
    }
  }, [visible, shopId]);

  useEffect(() => {
    const gen = generation;
    void loadCatalog();
    return () => {
      gen.current++;
    };
  }, [loadCatalog]);

  const openEvaluation = useMemo(() => {
    if (!shop) {
      return evaluateShopBookingAvailability({});
    }
    return evaluateShopBookingAvailability(shop, {
      holidayDates,
      queueLength,
      activeBarberCount: barbers.length,
      totalBarberCount: barbers.length
    });
  }, [shop, holidayDates, queueLength, barbers.length]);

  const handleNotifyWhenOpen = useCallback(async () => {
    if (!shop) return;
    try {
      const openMins = parseShopTimeToMinutes(shop.opening_time);
      const { minutesSinceMidnight } = getShopLocalClock(
        Date.now(),
        shop.timezone || 'Asia/Kolkata'
      );
      let triggerSeconds = 3600;
      if (openMins !== null) {
        const diffMins =
          openMins > minutesSinceMidnight
            ? openMins - minutesSinceMidnight
            : 1440 - minutesSinceMidnight + openMins;
        triggerSeconds = Math.max(60, diffMins * 60);
      }

      const perm = await Notifications.getPermissionsAsync();
      if (perm.status === 'granted') {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: `${shop.name} is opening`,
            body: 'You can now join the queue from QuickCut.',
            data: { shopId: shop.id }
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
            seconds: triggerSeconds
          }
        });
      }
      setNotifyRequested(true);
    } catch {
      setNotifyRequested(true);
    }
  }, [shop]);

  const handleJoinQueue = useCallback(async () => {
    if (joinLockRef.current || isJoining) return;

    if (!shop || !selectedServiceId || fee == null) {
      setCheckoutError(
        new CheckoutError({
          code: 'SERVICE_UNAVAILABLE',
          message: 'Please select a service and wait for pricing to finish loading.',
          canRetry: true
        })
      );
      return;
    }

    const currentAvailability = evaluateShopBookingAvailability(shop, {
      holidayDates,
      queueLength,
      activeBarberCount: barbers.length,
      totalBarberCount: barbers.length
    });

    if (!currentAvailability.isOpen) {
      setCheckoutError(
        new CheckoutError({
          code:
            currentAvailability.reason === 'holiday'
              ? 'SHOP_HOLIDAY'
              : currentAvailability.reason === 'paused' ||
                  currentAvailability.reason === 'emergency_closed'
                ? 'SHOP_PAUSED'
                : currentAvailability.reason === 'queue_full'
                  ? 'QUEUE_FULL'
                  : currentAvailability.reason === 'unapproved'
                    ? 'SHOP_UNAVAILABLE'
                    : 'SHOP_CLOSED',
          message:
            currentAvailability.bannerMessage?.replace('\n', ' ') ||
            'This barbershop is not accepting bookings right now.',
          canRetry: false
        })
      );
      return;
    }

    if (hasActiveTicket) {
      setCheckoutError(
        new CheckoutError({
          code: 'ALREADY_QUEUED',
          message: `You already hold active ticket #${activeTicketNumber || ''} at ${activeShopName || 'another shop'}. Open My Queue to manage it.`,
          canRetry: false,
          suggestHistory: true
        })
      );
      return;
    }

    joinLockRef.current = true;
    setIsJoining(true);
    setCheckoutError(null);

    try {
      const result = await joinShopQueue({
        shop_id: shop.id,
        service_id: selectedServiceId,
        barber_id: barberId,
        expected_fee_paise: fee,
        fees_enabled: feesEnabled
      });
      if (result.url) {
        await Linking.openURL(result.url);
        onClose();
      } else if (result.entryId) {
        onJoinedQueueSuccess(result.entryId);
        onClose();
      }
    } catch (err: unknown) {
      if (err instanceof CheckoutError) {
        setCheckoutError(err);
      } else {
        setCheckoutError(
          new CheckoutError({
            code: 'SERVER_ERROR',
            message: err instanceof Error ? err.message : 'Could not join queue. Please try again.'
          })
        );
      }
    } finally {
      joinLockRef.current = false;
      setIsJoining(false);
    }
  }, [
    shop,
    selectedServiceId,
    fee,
    feesEnabled,
    isJoining,
    holidayDates,
    queueLength,
    barbers.length,
    hasActiveTicket,
    activeTicketNumber,
    activeShopName,
    barberId,
    onJoinedQueueSuccess,
    onClose
  ]);

  const handleDismissCheckoutError = useCallback(() => {
    setCheckoutError(null);
  }, []);

  const showSignOutPrompt = useCallback(() => {
    Alert.alert(
      'Session Expired',
      'Your session expired. Sign out from Profile and sign back in to continue checkout.'
    );
  }, []);

  return {
    services,
    barbers,
    loadingServices,
    selectedServiceId,
    setSelectedServiceId: (id: string | null) => {
      setCheckoutError(null);
      setSelectedServiceId(id);
    },
    isJoining,
    catalogError,
    checkoutError,
    clearCheckoutError: handleDismissCheckoutError,
    fee,
    feesEnabled,
    openEvaluation,
    notifyRequested,
    handleNotifyWhenOpen,
    showSignOutPrompt,
    barberId,
    setBarberId: (id: string | null) => {
      setCheckoutError(null);
      setBarberId(id);
    },
    reloadCatalog: loadCatalog,
    handleJoinQueue
  };
}
