import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { type Barber, QueueEntryWithDetails } from '@quickcut/shared';
import { LIVE_QUEUE_POLL_INTERVAL_MS } from '../constants/customer';
import { notifyTurnProximity, type NotifyTurnOptions } from '../services/notifications';
import {
  cancelQueueEntry,
  fetchEstimatedWait,
  fetchShopBarbersForQueue,
  subscribeToShopQueue
} from '../services/queueService';

export function useLiveQueue(
  activeEntry: QueueEntryWithDetails | null,
  onRefreshActiveEntry: (options?: { silent?: boolean }) => Promise<void>,
  autoRefreshEnabled = true,
  alertOptions?: NotifyTurnOptions
) {
  const [peopleAhead, setPeopleAhead] = useState<number>(-1);
  const [estimatedMinutes, setEstimatedMinutes] = useState<number>(-1);
  const [shopBarbers, setShopBarbers] = useState<Barber[]>([]);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const alertedMilestonesRef = useRef<Set<string>>(new Set());
  const syncInFlightRef = useRef(false);
  const cancelInFlightRef = useRef(false);
  const activeEntryRef = useRef<QueueEntryWithDetails | null>(activeEntry);
  activeEntryRef.current = activeEntry;
  const alertOptionsRef = useRef<NotifyTurnOptions | undefined>(alertOptions);
  alertOptionsRef.current = alertOptions;

  const activeEntryId = activeEntry?.id;
  const activeShopId = activeEntry?.shop_id;
  const activeStatus = activeEntry?.status;
  const shopName = activeEntry?.shop?.name;
  const queueNumber = activeEntry?.queue_number;

  useEffect(() => {
    alertedMilestonesRef.current = new Set();
    setPeopleAhead(-1);
    setEstimatedMinutes(-1);
    setShopBarbers([]);
    setLastUpdatedAt(null);
    setErrorMessage(null);
  }, [activeEntryId]);

  useEffect(() => {
    if (!activeShopId) return;
    let active = true;
    void fetchShopBarbersForQueue(activeShopId).then(barbers => {
      if (active) setShopBarbers(barbers);
    });
    return () => {
      active = false;
    };
  }, [activeShopId]);

  const barbersById = useMemo(() => {
    const map = new Map<string, Barber>();
    for (const barber of shopBarbers) {
      map.set(barber.id, barber);
    }
    return map;
  }, [shopBarbers]);

  useEffect(() => {
    if (
      activeStatus === 'called' &&
      queueNumber !== undefined &&
      !alertedMilestonesRef.current.has('called')
    ) {
      alertedMilestonesRef.current.add('called');
      void notifyTurnProximity(
        shopName || 'the Barbershop',
        queueNumber,
        'called',
        alertOptionsRef.current
      );
    }
  }, [activeStatus, queueNumber, shopName]);

  const computeStatus = useCallback(
    async (options?: { silent?: boolean }) => {
      const currentEntry = activeEntryRef.current;
      if (!currentEntry || activeStatus !== 'waiting') {
        setPeopleAhead(0);
        setEstimatedMinutes(0);
        setLastUpdatedAt(Date.now());
        setErrorMessage(null);
        return;
      }

      if (syncInFlightRef.current) return;
      syncInFlightRef.current = true;

      if (!options?.silent) {
        setErrorMessage(null);
      }

      try {
        const wait = await fetchEstimatedWait(currentEntry);
        if (currentEntry.id !== activeEntryRef.current?.id) return;
        setPeopleAhead(wait.peopleAhead);
        setEstimatedMinutes(wait.estimatedMinutes);
        setLastUpdatedAt(Date.now());
        setErrorMessage(null);

        if (
          (wait.peopleAhead === 3 || wait.peopleAhead === 2 || wait.peopleAhead === 1) &&
          !alertedMilestonesRef.current.has(String(wait.peopleAhead)) &&
          queueNumber !== undefined
        ) {
          alertedMilestonesRef.current.add(String(wait.peopleAhead));
          await notifyTurnProximity(
            shopName || 'the Barbershop',
            queueNumber,
            wait.peopleAhead as 1 | 2 | 3,
            alertOptionsRef.current
          );
        }
      } catch {
        if (currentEntry.id === activeEntryRef.current?.id)
          setErrorMessage('Queue offline. Check your connection and retry.');
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [activeStatus, queueNumber, shopName]
  );

  useEffect(() => {
    if (!activeEntryId || !activeShopId) return;

    void computeStatus();

    const unsubscribe = subscribeToShopQueue(activeShopId, () => {
      void Promise.all([computeStatus({ silent: true }), onRefreshActiveEntry({ silent: true })]);
    });

    let appActive = AppState.currentState === 'active';
    const appStateSub = AppState.addEventListener('change', nextState => {
      const becameActive = nextState === 'active' && !appActive;
      appActive = nextState === 'active';
      if (becameActive) {
        void Promise.all([computeStatus({ silent: true }), onRefreshActiveEntry({ silent: true })]);
      }
    });

    const pollInterval = autoRefreshEnabled
      ? setInterval(() => {
          if (!appActive) return;
          void Promise.all([
            computeStatus({ silent: true }),
            onRefreshActiveEntry({ silent: true })
          ]);
        }, LIVE_QUEUE_POLL_INTERVAL_MS)
      : null;

    return () => {
      unsubscribe();
      appStateSub.remove();
      if (pollInterval) {
        clearInterval(pollInterval);
      }
    };
  }, [activeEntryId, activeShopId, autoRefreshEnabled, computeStatus, onRefreshActiveEntry]);

  const handlePullRefresh = useCallback(async () => {
    if (syncInFlightRef.current) return;
    setRefreshing(true);
    setErrorMessage(null);
    try {
      await Promise.all([computeStatus(), onRefreshActiveEntry({ silent: true })]);
    } finally {
      setRefreshing(false);
    }
  }, [computeStatus, onRefreshActiveEntry]);

  const leaveQueue = useCallback(async () => {
    if (!activeEntryId || cancelInFlightRef.current) return;
    cancelInFlightRef.current = true;
    setCancelling(true);
    setErrorMessage(null);
    try {
      await cancelQueueEntry(activeEntryId);
      await onRefreshActiveEntry();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Could not leave queue';
      setErrorMessage(message);
      throw err;
    } finally {
      cancelInFlightRef.current = false;
      setCancelling(false);
    }
  }, [activeEntryId, onRefreshActiveEntry]);

  return {
    peopleAhead,
    estimatedMinutes,
    barbersById,
    lastUpdatedAt,
    refreshing,
    cancelling,
    errorMessage,
    handlePullRefresh,
    leaveQueue,
    retrySync: computeStatus
  };
}
