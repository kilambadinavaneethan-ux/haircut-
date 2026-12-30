import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { type Barber, classifyQueueFetchError, QueueEntryWithDetails } from '@quickcut/shared';
import { LIVE_QUEUE_POLL_INTERVAL_MS } from '../constants/customer';
import { notifyTurnProximity, type NotifyTurnOptions } from '../services/notifications';
import {
  cancelQueueEntry,
  fetchEstimatedWait,
  fetchShopBarbersForQueue,
  type QueueSyncState,
  subscribeToShopQueue
} from '../services/queueService';

export function useLiveQueue(
  activeEntry: QueueEntryWithDetails | null,
  onRefreshActiveEntry: (options?: { silent?: boolean }) => Promise<void>,
  autoRefreshEnabled = true,
  alertOptions?: NotifyTurnOptions,
  focused = true
) {
  const [peopleAhead, setPeopleAhead] = useState<number>(-1);
  const [estimatedMinutes, setEstimatedMinutes] = useState<number>(-1);
  const [estimateUnavailable, setEstimateUnavailable] = useState(false);
  const [connection, setConnection] = useState<QueueSyncState>('updating');
  const [estimateSync, setEstimateSync] = useState<QueueSyncState>('updating');
  const [shopBarbers, setShopBarbers] = useState<Barber[]>([]);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const alertedMilestonesRef = useRef<Set<string>>(new Set());
  const syncInFlightRef = useRef<symbol | null>(null);
  const pendingSync = useRef(false);
  const cancelInFlightRef = useRef(false);
  const activeEntryRef = useRef<QueueEntryWithDetails | null>(activeEntry);
  activeEntryRef.current = activeEntry;
  const alertOptionsRef = useRef<NotifyTurnOptions | undefined>(alertOptions);
  alertOptionsRef.current = alertOptions;

  const activeEntryId = activeEntry?.id;
  const activeShopId = activeEntry?.shop_id;
  const activeStatus = activeEntry?.status;
  // Keep opted-in turn alerts working while customers browse another tab.
  const trackTurn = focused || alertOptions?.enabled === true;
  const shopName = activeEntry?.shop?.name;
  const queueNumber = activeEntry?.queue_number;

  useEffect(() => {
    alertedMilestonesRef.current = new Set();
    setPeopleAhead(-1);
    setEstimatedMinutes(-1);
    setEstimateUnavailable(false);
    setLastUpdatedAt(null);
    setErrorMessage(null);
  }, [activeEntryId]);

  useEffect(() => {
    setShopBarbers([]);
    if (!activeShopId || !focused) return;
    let active = true;
    void fetchShopBarbersForQueue(activeShopId).then(barbers => {
      if (active) setShopBarbers(barbers);
    });
    return () => {
      active = false;
    };
  }, [activeShopId, focused]);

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
      if (!currentEntry || currentEntry.status !== 'waiting') {
        setPeopleAhead(-1);
        setEstimatedMinutes(-1);
        setLastUpdatedAt(null);
        setEstimateUnavailable(false);
        setEstimateSync('live');
        setErrorMessage(null);
        return;
      }

      if (syncInFlightRef.current) {
        pendingSync.current = true;
        return;
      }
      const request = Symbol();
      syncInFlightRef.current = request;

      if (!options?.silent) {
        setErrorMessage(null);
        setEstimateSync('updating');
      }

      try {
        const wait = await fetchEstimatedWait(currentEntry);
        if (
          request !== syncInFlightRef.current ||
          currentEntry.id !== activeEntryRef.current?.id ||
          activeEntryRef.current.status !== 'waiting'
        )
          return;
        setPeopleAhead(wait.peopleAhead);
        setEstimatedMinutes(wait.estimatedMinutes);
        setEstimateUnavailable(wait.estimateUnavailable);
        setEstimateSync('live');
        setLastUpdatedAt(Date.now());
        setErrorMessage(null);

        if (
          (wait.peopleAhead === 3 || wait.peopleAhead === 2 || wait.peopleAhead === 1) &&
          !alertedMilestonesRef.current.has(String(wait.peopleAhead)) &&
          queueNumber !== undefined
        ) {
          alertedMilestonesRef.current.add(String(wait.peopleAhead));
          void notifyTurnProximity(
            shopName || 'the Barbershop',
            queueNumber,
            wait.peopleAhead as 1 | 2 | 3,
            alertOptionsRef.current
          );
        }
      } catch (err) {
        if (
          request === syncInFlightRef.current &&
          currentEntry.id === activeEntryRef.current?.id &&
          activeEntryRef.current.status === 'waiting'
        ) {
          const offline = classifyQueueFetchError(err).kind === 'network_error';
          setEstimateSync(offline ? 'offline' : 'reconnecting');
          setErrorMessage(
            offline
              ? 'Queue offline. Check your connection and retry.'
              : 'Could not refresh your wait estimate.'
          );
        }
      } finally {
        if (request === syncInFlightRef.current) {
          syncInFlightRef.current = null;
          if (pendingSync.current) {
            pendingSync.current = false;
            void computeStatus({ silent: true });
          }
        }
      }
    },
    [queueNumber, shopName]
  );

  useEffect(() => {
    if (!activeEntryId || !activeShopId || !trackTurn) return;
    setConnection('updating');
    let disposed = false;
    let reconnecting = false;
    let appActive = AppState.currentState === 'active';
    const unsubscribe = subscribeToShopQueue(
      activeShopId,
      servicesChanged => {
        if (disposed || !appActive) return;
        void computeStatus({ silent: true });
        // Customer queue_entries already has a dedicated, filtered channel.
        if (servicesChanged) void onRefreshActiveEntry({ silent: true });
      },
      connected => {
        if (disposed) return;
        setConnection(connected ? 'live' : 'reconnecting');
        if (connected && reconnecting && appActive) {
          void computeStatus({ silent: true });
          void onRefreshActiveEntry({ silent: true });
        }
        reconnecting = !connected;
      }
    );
    const appStateSub = AppState.addEventListener('change', nextState => {
      const becameActive = nextState === 'active' && !appActive;
      appActive = nextState === 'active';
      if (becameActive) {
        void computeStatus({ silent: true });
      }
    });

    const pollInterval = autoRefreshEnabled
      ? setInterval(() => {
          if (!appActive || activeEntryRef.current?.status !== 'waiting' || syncInFlightRef.current)
            return;
          void computeStatus({ silent: true });
        }, LIVE_QUEUE_POLL_INTERVAL_MS)
      : null;

    return () => {
      disposed = true;
      syncInFlightRef.current = null;
      pendingSync.current = false;
      unsubscribe();
      appStateSub.remove();
      if (pollInterval) {
        clearInterval(pollInterval);
      }
    };
  }, [
    activeEntryId,
    activeShopId,
    autoRefreshEnabled,
    computeStatus,
    onRefreshActiveEntry,
    trackTurn
  ]);

  useEffect(() => {
    if (activeEntryId && trackTurn) void computeStatus();
  }, [activeEntryId, activeStatus, computeStatus, trackTurn, autoRefreshEnabled]);

  const handlePullRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    setErrorMessage(null);
    try {
      await Promise.all([computeStatus(), onRefreshActiveEntry({ silent: true })]);
    } finally {
      setRefreshing(false);
    }
  }, [computeStatus, onRefreshActiveEntry, refreshing]);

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
    shopSync: estimateSync !== 'live' ? estimateSync : connection,
    estimateUnavailable,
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
