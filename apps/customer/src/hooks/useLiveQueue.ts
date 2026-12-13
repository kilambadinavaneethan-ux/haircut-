import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { QueueEntryWithDetails } from '@quickcut/shared';
import { LIVE_QUEUE_POLL_INTERVAL_MS } from '../constants/customer';
import { notifyTurnProximity, type NotifyTurnOptions } from '../services/notifications';
import {
  cancelQueueEntry,
  fetchEstimatedWait,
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
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const alertedMilestonesRef = useRef<Set<string>>(new Set());
  const syncInFlightRef = useRef(false);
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
    setLastUpdatedAt(null);
    setErrorMessage(null);
  }, [activeEntryId]);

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
        return;
      }

      if (options?.silent && syncInFlightRef.current) return;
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

    computeStatus();

    const unsubscribe = subscribeToShopQueue(activeShopId, async () => {
      await Promise.all([computeStatus({ silent: true }), onRefreshActiveEntry({ silent: true })]);
    });

    if (!autoRefreshEnabled) {
      return unsubscribe;
    }

    let appActive = AppState.currentState === 'active';
    const appStateSub = AppState.addEventListener('change', nextState => {
      const becameActive = nextState === 'active' && !appActive;
      appActive = nextState === 'active';
      if (becameActive) {
        void Promise.all([computeStatus({ silent: true }), onRefreshActiveEntry({ silent: true })]);
      }
    });

    const pollInterval = setInterval(() => {
      if (!appActive) return;
      void Promise.all([computeStatus({ silent: true }), onRefreshActiveEntry({ silent: true })]);
    }, LIVE_QUEUE_POLL_INTERVAL_MS);

    return () => {
      unsubscribe();
      appStateSub.remove();
      clearInterval(pollInterval);
    };
  }, [activeEntryId, activeShopId, autoRefreshEnabled, computeStatus, onRefreshActiveEntry]);

  const handlePullRefresh = useCallback(async () => {
    setRefreshing(true);
    setErrorMessage(null);
    try {
      await Promise.all([computeStatus(), onRefreshActiveEntry({ silent: true })]);
    } finally {
      setRefreshing(false);
    }
  }, [computeStatus, onRefreshActiveEntry]);

  const leaveQueue = useCallback(async () => {
    if (!activeEntryId) return;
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
      setCancelling(false);
    }
  }, [activeEntryId, onRefreshActiveEntry]);

  return {
    peopleAhead,
    estimatedMinutes,
    lastUpdatedAt,
    refreshing,
    cancelling,
    errorMessage,
    handlePullRefresh,
    leaveQueue,
    retrySync: computeStatus
  };
}
