import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearAllCustomerNotifications,
  clearNotificationCache,
  deleteCustomerNotifications,
  fetchCustomerNotificationsPage,
  fetchUnreadNotificationCount,
  getCachedNotifications,
  markAllNotificationsRead,
  NOTIFICATIONS_PAGE_SIZE,
  setCachedNotifications,
  setNotificationsReadState,
  subscribeToCustomerNotifications
} from '../services/notificationCenterService';
import {
  type CustomerNotificationRow,
  deduplicateNotifications
} from '../utils/notificationCenter';

const UNDO_GRACE_MS = 4500;

export function useCustomerNotifications(userId: string | undefined) {
  const initial = userId ? getCachedNotifications(userId) : null;
  const [items, setItems] = useState<CustomerNotificationRow[]>(initial?.items ?? []);
  const [unreadCount, setUnreadCount] = useState<number>(initial?.unreadCount ?? 0);
  const [hasMore, setHasMore] = useState<boolean>(initial?.hasMore ?? false);
  const [loading, setLoading] = useState<boolean>(Boolean(userId) && !initial);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newBellTick, setNewBellTick] = useState(0);
  const [pendingUndo, setPendingUndo] = useState<{
    rows: CustomerNotificationRow[];
    label: string;
  } | null>(null);

  const reqSeqRef = useRef(0);
  const inFlightRef = useRef(false);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDeleteIdsRef = useRef<string[]>([]);
  const lastUserIdRef = useRef<string | undefined>(undefined);
  const itemsRef = useRef<CustomerNotificationRow[]>(items);
  const unreadRef = useRef<number>(unreadCount);

  itemsRef.current = items;
  unreadRef.current = unreadCount;

  const commitCache = useCallback(
    (nextItems: CustomerNotificationRow[], nextUnread: number, nextHasMore: boolean) => {
      if (!userId) return;
      setCachedNotifications(userId, {
        items: nextItems,
        unreadCount: Math.max(0, nextUnread),
        hasMore: nextHasMore
      });
    },
    [userId]
  );

  const flushPendingDelete = useCallback(() => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    const ids = pendingDeleteIdsRef.current;
    pendingDeleteIdsRef.current = [];
    setPendingUndo(null);
    if (userId && ids.length > 0) {
      void deleteCustomerNotifications(userId, ids).catch(() => {
        // Non-fatal: will reconcile on next refresh
      });
    }
  }, [userId]);

  const loadInitial = useCallback(
    async (options?: { silent?: boolean }) => {
      const targetId = userId;
      const silent = options?.silent ?? false;
      if (!targetId) {
        reqSeqRef.current += 1;
        setItems([]);
        setUnreadCount(0);
        setHasMore(false);
        setLoading(false);
        setRefreshing(false);
        return;
      }
      if (silent && inFlightRef.current) return;
      const seq = ++reqSeqRef.current;
      inFlightRef.current = true;
      setError(null);
      try {
        const [rows, count] = await Promise.all([
          fetchCustomerNotificationsPage(targetId, { offset: 0, limit: NOTIFICATIONS_PAGE_SIZE }),
          fetchUnreadNotificationCount(targetId)
        ]);
        if (seq !== reqSeqRef.current) return;
        const deduped = deduplicateNotifications(rows);
        const nextHasMore = rows.length === NOTIFICATIONS_PAGE_SIZE;
        setItems(deduped);
        setUnreadCount(count);
        setHasMore(nextHasMore);
        commitCache(deduped, count, nextHasMore);
      } catch (err) {
        if (seq !== reqSeqRef.current) return;
        setError(err instanceof Error ? err.message : 'Unable to load notifications.');
      } finally {
        if (seq === reqSeqRef.current) {
          inFlightRef.current = false;
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [userId, commitCache]
  );

  // Account switch / logout isolation
  useEffect(() => {
    if (lastUserIdRef.current && lastUserIdRef.current !== userId) {
      flushPendingDelete();
      clearNotificationCache(lastUserIdRef.current);
    }
    lastUserIdRef.current = userId;

    if (!userId) {
      void loadInitial();
      return;
    }

    const cached = getCachedNotifications(userId);
    if (cached) {
      setItems(cached.items);
      setUnreadCount(cached.unreadCount);
      setHasMore(cached.hasMore);
      setLoading(false);
      void loadInitial({ silent: true });
    } else {
      setLoading(true);
      void loadInitial();
    }

    const unsubscribe = subscribeToCustomerNotifications(userId, {
      onInsert: incoming => {
        const next = deduplicateNotifications([incoming, ...itemsRef.current]);
        const wasNew = next.length > itemsRef.current.length;
        setItems(next);
        if (wasNew && !incoming.read) {
          const nextUnread = unreadRef.current + 1;
          setUnreadCount(nextUnread);
          setNewBellTick(t => t + 1);
          commitCache(next, nextUnread, hasMore);
        } else {
          commitCache(next, unreadRef.current, hasMore);
        }
      },
      onUpdate: updated => {
        const prevRow = itemsRef.current.find(r => r.id === updated.id);
        const next = itemsRef.current.map(r => (r.id === updated.id ? updated : r));
        let delta = 0;
        if (prevRow && prevRow.read !== updated.read) {
          delta = updated.read ? -1 : 1;
        }
        const nextUnread = Math.max(0, unreadRef.current + delta);
        setItems(next);
        setUnreadCount(nextUnread);
        commitCache(next, nextUnread, hasMore);
      },
      onDelete: deletedId => {
        const prevRow = itemsRef.current.find(r => r.id === deletedId);
        if (!prevRow) return;
        const next = itemsRef.current.filter(r => r.id !== deletedId);
        const nextUnread = Math.max(0, unreadRef.current - (prevRow.read ? 0 : 1));
        setItems(next);
        setUnreadCount(nextUnread);
        commitCache(next, nextUnread, hasMore);
      }
    });

    return () => {
      unsubscribe();
    };
  }, [userId, loadInitial, flushPendingDelete, commitCache, hasMore]);

  // Flush any pending delayed delete cleanly on unmount
  useEffect(() => {
    return () => {
      if (undoTimerRef.current) {
        clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await loadInitial();
  }, [loadInitial]);

  const loadMore = useCallback(async () => {
    if (!userId || loading || refreshing || loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const nextPage = await fetchCustomerNotificationsPage(userId, {
        offset: itemsRef.current.length,
        limit: NOTIFICATIONS_PAGE_SIZE
      });
      const nextHasMore = nextPage.length === NOTIFICATIONS_PAGE_SIZE;
      const merged = deduplicateNotifications([...itemsRef.current, ...nextPage]);
      setItems(merged);
      setHasMore(nextHasMore);
      commitCache(merged, unreadRef.current, nextHasMore);
    } catch {
      // Non-fatal: user can pull to refresh
    } finally {
      setLoadingMore(false);
    }
  }, [userId, loading, refreshing, loadingMore, hasMore, commitCache]);

  const markRead = useCallback(
    async (ids: readonly string[], read: boolean) => {
      if (!userId || ids.length === 0) return;
      const idSet = new Set(ids);
      let unreadDelta = 0;
      const next = itemsRef.current.map(r => {
        if (!idSet.has(r.id) || r.read === read) return r;
        unreadDelta += read ? -1 : 1;
        return { ...r, read };
      });
      const nextUnread = Math.max(0, unreadRef.current + unreadDelta);
      setItems(next);
      setUnreadCount(nextUnread);
      commitCache(next, nextUnread, hasMore);
      try {
        await setNotificationsReadState(userId, ids, read);
      } catch {
        void loadInitial({ silent: true });
      }
    },
    [userId, hasMore, commitCache, loadInitial]
  );

  const markAllRead = useCallback(async () => {
    if (!userId) return;
    const next = itemsRef.current.map(r => ({ ...r, read: true }));
    setItems(next);
    setUnreadCount(0);
    commitCache(next, 0, hasMore);
    try {
      await markAllNotificationsRead(userId);
    } catch {
      void loadInitial({ silent: true });
    }
  }, [userId, hasMore, commitCache, loadInitial]);

  const deleteWithUndo = useCallback(
    (ids: readonly string[]) => {
      if (!userId || ids.length === 0) return;
      // Flush any earlier pending delete before starting a new undo window
      if (pendingDeleteIdsRef.current.length > 0) {
        flushPendingDelete();
      }
      const idSet = new Set(ids);
      const removed = itemsRef.current.filter(r => idSet.has(r.id));
      if (removed.length === 0) return;
      const unreadRemoved = removed.filter(r => !r.read).length;
      const remaining = itemsRef.current.filter(r => !idSet.has(r.id));
      const nextUnread = Math.max(0, unreadRef.current - unreadRemoved);

      setItems(remaining);
      setUnreadCount(nextUnread);
      commitCache(remaining, nextUnread, hasMore);

      pendingDeleteIdsRef.current = removed.map(r => r.id);
      setPendingUndo({
        rows: removed,
        label:
          removed.length === 1
            ? 'Notification deleted'
            : `${removed.length} notifications deleted`
      });

      undoTimerRef.current = setTimeout(() => {
        flushPendingDelete();
      }, UNDO_GRACE_MS);
    },
    [userId, hasMore, commitCache, flushPendingDelete]
  );

  const undoDelete = useCallback(() => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    const restore = pendingUndo?.rows ?? [];
    pendingDeleteIdsRef.current = [];
    setPendingUndo(null);
    if (restore.length === 0) return;
    const merged = deduplicateNotifications([...restore, ...itemsRef.current]);
    const restoredUnread = restore.filter(r => !r.read).length;
    const nextUnread = unreadRef.current + restoredUnread;
    setItems(merged);
    setUnreadCount(nextUnread);
    commitCache(merged, nextUnread, hasMore);
  }, [pendingUndo, hasMore, commitCache]);

  const clearAll = useCallback(async () => {
    if (!userId) return;
    flushPendingDelete();
    setItems([]);
    setUnreadCount(0);
    setHasMore(false);
    commitCache([], 0, false);
    try {
      await clearAllCustomerNotifications(userId);
    } catch {
      void loadInitial({ silent: true });
    }
  }, [userId, flushPendingDelete, commitCache, loadInitial]);

  return {
    items,
    unreadCount,
    hasMore,
    loading,
    refreshing,
    loadingMore,
    error,
    newBellTick,
    pendingUndo,
    refresh,
    loadMore,
    markRead,
    markAllRead,
    deleteWithUndo,
    undoDelete,
    clearAll
  };
}
