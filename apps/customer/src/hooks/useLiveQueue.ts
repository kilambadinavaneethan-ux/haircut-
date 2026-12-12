import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { QueueEntryWithDetails } from '@quickcut/shared';
import { LIVE_QUEUE_POLL_INTERVAL_MS } from '../constants/customer';
import { notifyTwoAhead, type NotifyTurnOptions } from '../services/notifications';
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
  const [peopleAhead, setPeopleAhead] = useState<number>(0);
  const [estimatedMinutes, setEstimatedMinutes] = useState<number>(0);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const notifiedTwoAheadRef = useRef(false);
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
    notifiedTwoAheadRef.current = false;
    setPeopleAhead(0);
    setEstimatedMinutes(0);
    setLastUpdatedAt(null);
    setErrorMessage(null);
  }, [activeEntryId]);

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
        setPeopleAhead(wait.peopleAhead);
        setEstimatedMinutes(wait.estimatedMinutes);
        setLastUpdatedAt(Date.now());
        setErrorMessage(null);

        if (wait.peopleAhead === 2 && !notifiedTwoAheadRef.current && queueNumber !== undefined) {
          notifiedTwoAheadRef.current = true;
          await notifyTwoAhead(shopName || 'the Barbershop', queueNumber, alertOptionsRef.current);
        }
      } catch (err) {
        if (!options?.silent) {
          const message = err instanceof Error ? err.message : 'Could not refresh queue status';
          console.warn('Error calculating live queue status:', err);
          setErrorMessage(message);
        }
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
