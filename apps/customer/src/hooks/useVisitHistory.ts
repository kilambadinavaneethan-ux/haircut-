import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

export function useVisitHistory(customerId: string, refreshKey = 0) {
  const [activeQueueEntries, setActiveQueueEntries] = useState<HistoryQueueSource[]>([]);
  const [history, setHistory] = useState<HistoryQueueSource[]>([]);
  const [appointments, setAppointments] = useState<CustomerAppointmentItem[]>([]);
  const [paymentOrders, setPaymentOrders] = useState<HistoryPaymentOrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMoreHistory, setHasMoreHistory] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fetchingMoreRef = useRef(false);
  const historyOffsetRef = useRef(0);

  const loadInitial = useCallback(async () => {
    if (!customerId) {
      setActiveQueueEntries([]);
      setHistory([]);
      setAppointments([]);
      setPaymentOrders([]);
      setHasMoreHistory(false);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    setErrorMessage(null);
    const [historyRes, activeQueueRes, apptRes, orderRes] = await Promise.allSettled([
      fetchVisitHistory(customerId, { offset: 0, limit: HISTORY_PAGE_SIZE }),
      fetchActiveQueueBookingsForHistory(customerId),
      fetchCustomerAppointments(customerId),
      fetchCustomerPaymentOrders(customerId)
    ]);

    if (historyRes.status === 'fulfilled') {
      const typedQueue = historyRes.value as HistoryQueueSource[];
      historyOffsetRef.current = typedQueue.length;
      setHistory(typedQueue);
      setHasMoreHistory(typedQueue.length === HISTORY_PAGE_SIZE);
    } else {
      const err = historyRes.reason;
      const message =
        err instanceof Error ? err.message : 'Could not load completed bookings right now.';
      setErrorMessage(message);
    }

    if (activeQueueRes.status === 'fulfilled') {
      setActiveQueueEntries(activeQueueRes.value as HistoryQueueSource[]);
    }

    if (apptRes.status === 'fulfilled') {
      setAppointments(apptRes.value);
    }

    if (orderRes.status === 'fulfilled') {
      setPaymentOrders(orderRes.value);
    }

    setLoading(false);
    setRefreshing(false);
  }, [customerId]);

  useEffect(() => {
    setLoading(true);
    void loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    if (refreshKey > 0) {
      void loadInitial();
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
    const groupOrder: string[] = [];

    history.forEach(entry => {
      const monthYear = formatHistoryMonthYear(
        entry.created_at,
        entry.shop?.timezone || 'Asia/Kolkata'
      );
      if (!groups[monthYear]) {
        groups[monthYear] = [];
        groupOrder.push(monthYear);
      }
      groups[monthYear].push(entry);
    });

    return groupOrder.map(monthYear => ({
      monthYear,
      entries: groups[monthYear]
    }));
  }, [history]);

  const findRecordByKey = useCallback(
    (uniqueKey: string | null): UnifiedBookingRecord | null => {
      if (!uniqueKey) return null;
      return (
        classified.upcoming.find(r => r.uniqueKey === uniqueKey) ||
        classified.completed.find(r => r.uniqueKey === uniqueKey) ||
        classified.cancelled.find(r => r.uniqueKey === uniqueKey) ||
        null
      );
    },
    [classified]
  );

  return {
    history,
    groupedHistory,
    upcomingCount: classified.upcoming.length,
    upcomingRecords: classified.upcoming,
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
    reloadHistory: loadInitial,
    updateReviewLocally,
    markOrderExpiredLocally
  };
}
