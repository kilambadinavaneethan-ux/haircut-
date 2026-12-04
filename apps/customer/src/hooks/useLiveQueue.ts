import { useCallback, useEffect, useRef, useState } from 'react';
import { QueueEntryWithDetails } from '@quickcut/shared';
import { LIVE_QUEUE_POLL_INTERVAL_MS } from '../constants/customer';
import { notifyTwoAhead } from '../services/notifications';
import {
  cancelQueueEntry,
  fetchEstimatedWait,
  subscribeToShopQueue
} from '../services/queueService';

export function useLiveQueue(
  activeEntry: QueueEntryWithDetails | null,
  onRefreshActiveEntry: () => Promise<void>
) {
  const [peopleAhead, setPeopleAhead] = useState<number>(0);
  const [estimatedMinutes, setEstimatedMinutes] = useState<number>(0);
  const [refreshing, setRefreshing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const notifiedTwoAheadRef = useRef(false);

  const activeEntryId = activeEntry?.id;
  const activeShopId = activeEntry?.shop_id;
  const activeStatus = activeEntry?.status;
  const shopName = activeEntry?.shop?.name;
  const queueNumber = activeEntry?.queue_number;

  useEffect(() => {
    notifiedTwoAheadRef.current = false;
  }, [activeEntryId]);

  const computeStatus = useCallback(async () => {
    if (!activeEntry || activeStatus !== 'waiting') {
      return;
    }

    setErrorMessage(null);
    try {
      const wait = await fetchEstimatedWait(activeEntry);
      setPeopleAhead(wait.peopleAhead);
      setEstimatedMinutes(wait.estimatedMinutes);

      if (wait.peopleAhead === 2 && !notifiedTwoAheadRef.current && queueNumber !== undefined) {
        notifiedTwoAheadRef.current = true;
        await notifyTwoAhead(shopName || 'the Barbershop', queueNumber);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not refresh queue status';
      console.warn('Error calculating live queue status:', err);
      setErrorMessage(message);
    }
  }, [activeEntry, activeStatus, queueNumber, shopName]);

  useEffect(() => {
    if (!activeEntryId || !activeShopId) return;

    computeStatus();

    const unsubscribe = subscribeToShopQueue(activeShopId, async () => {
      await computeStatus();
      await onRefreshActiveEntry();
    });

    const pollInterval = setInterval(() => {
      computeStatus();
    }, LIVE_QUEUE_POLL_INTERVAL_MS);

    return () => {
      unsubscribe();
      clearInterval(pollInterval);
    };
  }, [activeEntryId, activeShopId, computeStatus, onRefreshActiveEntry]);

  const handlePullRefresh = useCallback(async () => {
    setRefreshing(true);
    setErrorMessage(null);
    try {
      await Promise.all([computeStatus(), onRefreshActiveEntry()]);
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
    refreshing,
    cancelling,
    errorMessage,
    handlePullRefresh,
    leaveQueue,
    retrySync: computeStatus
  };
}
