import { useSyncExternalStore, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getAppEnvironment } from '@quickcut/shared';
import {
  type CustomerAppointmentItem,
  fetchActiveQueueBookingsForHistory,
  fetchCustomerAppointments,
  fetchCustomerPaymentOrders,
  fetchVisitHistory,
  type HistoryPaymentOrderItem
} from '../services/queueService';
import {
  formatHistoryMonthYear,
  groupRecordsByMonth,
  type HistoryMonthSection,
  type HistoryQueueSource,
  type HistoryReviewData,
  normalizeAndClassifyBookings,
  type UnifiedBookingRecord
} from '../utils/historyUi';

export interface HistoryMonthGroup {
  monthYear: string;
  entries: HistoryQueueSource[];
}

const HISTORY_PAGE_SIZE = 25;

interface CachedHistorySnapshot {
  activeQueueEntries: HistoryQueueSource[];
  history: HistoryQueueSource[];
  appointments: CustomerAppointmentItem[];
  paymentOrders: HistoryPaymentOrderItem[];
  hasMoreHistory: boolean;
  historyOffset: number;
  cachedAt: number;
}

const historyCacheByKey = new Map<string, CachedHistorySnapshot>();

function getHistoryCacheKey(customerId: string): string {
  let envTag: string;
  try {
    envTag = String(getAppEnvironment());
  } catch {
    envTag = 'default';
  }
  return `${envTag}::${customerId}`;
}

const listeners = new Set<() => void>();
function subscribeHistory(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function notifyHistory() {
  listeners.forEach(listener => listener());
}
export function useCachedVisits(customerId: string) {
  const key = getHistoryCacheKey(customerId);
  return useSyncExternalStore(
    subscribeHistory,
    () => historyCacheByKey.get(key)?.history,
    () => undefined
  );
}

/** Clears cached visit history on logout or account switch to protect privacy. */
export function clearVisitHistoryCache(customerId?: string): void {
  if (!customerId) {
    historyCacheByKey.clear();
    notifyHistory();
    return;
  }
  historyCacheByKey.delete(getHistoryCacheKey(customerId));
  notifyHistory();
}

export function useVisitHistory(customerId: string, refreshKey = 0) {
  const initialCache = customerId
    ? historyCacheByKey.get(getHistoryCacheKey(customerId))
    : undefined;

  const [activeQueueEntries, setActiveQueueEntries] = useState<HistoryQueueSource[]>(
    initialCache?.activeQueueEntries ?? []
  );
  const [history, setHistory] = useState<HistoryQueueSource[]>(initialCache?.history ?? []);
  const [appointments, setAppointments] = useState<CustomerAppointmentItem[]>(
    initialCache?.appointments ?? []
  );
  const [paymentOrders, setPaymentOrders] = useState<HistoryPaymentOrderItem[]>(
    initialCache?.paymentOrders ?? []
  );
  const [loading, setLoading] = useState<boolean>(Boolean(customerId) && !initialCache);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMoreHistory, setHasMoreHistory] = useState<boolean>(
    initialCache?.hasMoreHistory ?? true
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fetchingMoreRef = useRef(false);
  const inFlightRef = useRef(false);
  const reqSeqRef = useRef(0);
  const historyOffsetRef = useRef(initialCache?.historyOffset ?? 0);

  const loadInitial = useCallback(
    async (options?: { silent?: boolean }) => {
      const targetId = customerId;
      const silent = options?.silent ?? false;

      if (!targetId) {
        reqSeqRef.current += 1;
        inFlightRef.current = false;
        setActiveQueueEntries([]);
        setHistory([]);
        setAppointments([]);
        setPaymentOrders([]);
        setHasMoreHistory(false);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (silent && inFlightRef.current) return;

      const seq = ++reqSeqRef.current;
      inFlightRef.current = true;
      setErrorMessage(null);

      try {
        const [historyRes, activeQueueRes, apptRes, orderRes] = await Promise.allSettled([
          fetchVisitHistory(targetId, { offset: 0, limit: HISTORY_PAGE_SIZE }),
          fetchActiveQueueBookingsForHistory(targetId),
          fetchCustomerAppointments(targetId),
          fetchCustomerPaymentOrders(targetId)
        ]);

        if (seq !== reqSeqRef.current) return;

        const cacheKey = getHistoryCacheKey(targetId);
        const existing = historyCacheByKey.get(cacheKey);
        const nextHistory =
          historyRes.status === 'fulfilled'
            ? (historyRes.value as HistoryQueueSource[])
            : (existing?.history ?? []);
        const nextActive =
          activeQueueRes.status === 'fulfilled'
            ? (activeQueueRes.value as HistoryQueueSource[])
            : (existing?.activeQueueEntries ?? []);
        const nextAppts =
          apptRes.status === 'fulfilled' ? apptRes.value : (existing?.appointments ?? []);
        const nextOrders =
          orderRes.status === 'fulfilled' ? orderRes.value : (existing?.paymentOrders ?? []);

        if (historyRes.status === 'fulfilled') {
          historyOffsetRef.current = nextHistory.length;
          setHistory(nextHistory);
          setHasMoreHistory(nextHistory.length === HISTORY_PAGE_SIZE);
        } else {
          const err = historyRes.reason;
          const message =
            err instanceof Error ? err.message : 'Could not load completed bookings right now.';
          setErrorMessage(message);
        }

        if (activeQueueRes.status === 'fulfilled') {
          setActiveQueueEntries(nextActive);
        }
        if (apptRes.status === 'fulfilled') {
          setAppointments(nextAppts);
        }
        if (orderRes.status === 'fulfilled') {
          setPaymentOrders(nextOrders);
        }

        if (historyRes.status === 'fulfilled' || apptRes.status === 'fulfilled') {
          historyCacheByKey.set(cacheKey, {
            activeQueueEntries: nextActive,
            history: nextHistory,
            appointments: nextAppts,
            paymentOrders: nextOrders,
            hasMoreHistory: nextHistory.length === HISTORY_PAGE_SIZE,
            historyOffset: nextHistory.length,
            cachedAt: Date.now()
          });
          notifyHistory();
        }
      } finally {
        if (seq === reqSeqRef.current) {
          inFlightRef.current = false;
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [customerId]
  );

  useEffect(() => {
    if (!customerId) {
      void loadInitial();
      return;
    }
    const cached = historyCacheByKey.get(getHistoryCacheKey(customerId));
    if (cached) {
      // Hydrate immediately from cache (zero full-screen spinner!) and refresh silently in background
      setActiveQueueEntries(cached.activeQueueEntries);
      setHistory(cached.history);
      setAppointments(cached.appointments);
      setPaymentOrders(cached.paymentOrders);
      setHasMoreHistory(cached.hasMoreHistory);
      historyOffsetRef.current = cached.historyOffset;
      setLoading(false);
      void loadInitial({ silent: true });
    } else {
      setLoading(true);
      void loadInitial();
    }
  }, [customerId, loadInitial]);

  useEffect(() => {
    if (refreshKey > 0) {
      void loadInitial({ silent: true });
    }
  }, [refreshKey, loadInitial]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void loadInitial();
  }, [loadInitial]);

  const loadMore = useCallback(async () => {
    if (!customerId || loading || refreshing || loadingMore || !hasMoreHistory) return;
    if (fetchingMoreRef.current) return;

    fetchingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const nextPage = (await fetchVisitHistory(customerId, {
        offset: historyOffsetRef.current,
        limit: HISTORY_PAGE_SIZE
      })) as HistoryQueueSource[];

      if (nextPage.length < HISTORY_PAGE_SIZE) {
        setHasMoreHistory(false);
      }

      if (nextPage.length > 0) {
        historyOffsetRef.current += nextPage.length;
        setHistory(prev => {
          const existingIds = new Set(prev.map(item => item.id));
          const uniqueNext = nextPage.filter(item => !existingIds.has(item.id));
          return uniqueNext.length > 0 ? [...prev, ...uniqueNext] : prev;
        });
      }
    } catch {
      // Non-fatal: user can pull to refresh or scroll again
    } finally {
      fetchingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [customerId, hasMoreHistory, loading, loadingMore, refreshing]);

  const updateReviewLocally = useCallback((queueId: string, review: HistoryReviewData) => {
    setHistory(prev =>
      prev.map(item =>
        item.id === queueId
          ? {
              ...item,
              shop_reviews: { rating: review.rating, comment: review.comment }
            }
          : item
      )
    );
  }, []);

  const markOrderExpiredLocally = useCallback((orderId: string) => {
    setPaymentOrders(prev =>
      prev.map(order => (order.id === orderId ? { ...order, status: 'expired' } : order))
    );
  }, []);

  const classified = useMemo(() => {
    return normalizeAndClassifyBookings({
      activeQueueEntries,
      queueEntries: history,
      appointments,
      paymentOrders
    });
  }, [activeQueueEntries, appointments, history, paymentOrders]);

  const completedSections = useMemo<HistoryMonthSection[]>(
    () => groupRecordsByMonth(classified.completed),
    [classified.completed]
  );

  const cancelledSections = useMemo<HistoryMonthSection[]>(
    () => groupRecordsByMonth(classified.cancelled),
    [classified.cancelled]
  );

  const upcomingSections = useMemo<HistoryMonthSection[]>(
    () => (classified.upcoming.length > 0 ? [{ title: '', data: classified.upcoming }] : []),
    [classified.upcoming]
  );

  const groupedHistory = useMemo<HistoryMonthGroup[]>(() => {
    const groups: Record<string, HistoryQueueSource[]> = {};
    for (const item of history) {
      const month = formatHistoryMonthYear(item.completed_at || item.created_at);
      if (!groups[month]) groups[month] = [];
      groups[month].push(item);
    }
    return Object.entries(groups).map(([monthYear, entries]) => ({ monthYear, entries }));
  }, [history]);

  const findRecordByKey = useCallback(
    (key: string | null): UnifiedBookingRecord | null => {
      if (!key) return null;
      return (
        classified.upcoming.find(r => r.uniqueKey === key) ??
        classified.completed.find(r => r.uniqueKey === key) ??
        classified.cancelled.find(r => r.uniqueKey === key) ??
        null
      );
    },
    [classified.cancelled, classified.completed, classified.upcoming]
  );

  return {
    history,
    groupedHistory,
    upcomingCount: classified.upcoming.length,
    upcomingSections,
    completedSections,
    cancelledSections,
    findRecordByKey,
    loading,
    refreshing,
    loadingMore,
    hasMoreHistory,
    errorMessage,
    onRefresh,
    loadMore,
    reloadHistory: () => loadInitial({ silent: false }),
    updateReviewLocally,
    markOrderExpiredLocally
  };
}
