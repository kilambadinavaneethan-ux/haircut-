import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  classifyQueueFetchError,
  logSafeDiagnostic,
  QueueEntryWithDetails,
  type QueueErrorKind
} from '@quickcut/shared';
import { LIVE_QUEUE_POLL_INTERVAL_MS } from '../constants/customer';
import {
  type CustomerAppointmentItem,
  fetchActiveQueueEntry,
  fetchUpcomingAppointments,
  fetchPendingCheckoutOrder,
  fetchQueueEntryById,
  type PendingPaymentOrder,
  type QueueSyncState,
  subscribeToCustomerQueue,
  tryRefreshCustomerSession
} from '../services/queueService';
import { cancelPendingCheckout, verifyPendingOrder } from '../services/shopsService';

export type ActiveTicketViewState =
  | 'loading'
  | 'empty'
  | 'payment_pending'
  | 'active'
  | 'network_error'
  | 'session_expired'
  | 'server_error';

export function useActiveTicket(customerId: string | undefined, autoRefreshEnabled = true) {
  const [activeQueueEntry, setActiveQueueEntry] = useState<QueueEntryWithDetails | null>(null);
  const [recentTerminalEntry, setRecentTerminalEntry] = useState<QueueEntryWithDetails | null>(
    null
  );
  const [upcomingAppointments, setUpcomingAppointments] = useState<CustomerAppointmentItem[]>([]);
  const upcomingAppointment = upcomingAppointments[0] ?? null;
  const [connection, setConnection] = useState<QueueSyncState>('updating');
  const [syncing, setSyncing] = useState(false);
  const [pendingOrder, setPendingOrder] = useState<PendingPaymentOrder | null>(null);
  const [loadingTicket, setLoadingTicket] = useState(false);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [ticketError, setTicketError] = useState(false);
  const [errorKind, setErrorKind] = useState<QueueErrorKind | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [paymentActionError, setPaymentActionError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const requestSeqRef = useRef(0);
  const inFlightRef = useRef(false);
  const reloadRequested = useRef(false);
  const lastCustomerIdRef = useRef<string | undefined>(undefined);
  const prevActiveEntryRef = useRef<QueueEntryWithDetails | null>(null);
  const pendingTerminalIdRef = useRef<string | null>(null);

  const loadActiveTicket = useCallback(
    async (options?: { silent?: boolean }) => {
      const targetCustomerId = customerId;
      const silent = options?.silent ?? false;

      if (silent && inFlightRef.current) {
        reloadRequested.current = true;
        return;
      }

      const reqSeq = ++requestSeqRef.current;

      if (!targetCustomerId) {
        prevActiveEntryRef.current = null;
        setActiveQueueEntry(null);
        setRecentTerminalEntry(null);
        setUpcomingAppointments([]);
        setPendingOrder(null);
        setTicketError(false);
        setErrorKind(null);
        setErrorMessage(null);
        setLoadingTicket(false);
        return;
      }

      inFlightRef.current = true;
      setSyncing(true);
      if (!silent) {
        setLoadingTicket(true);
      }

      const executeLoad = async () => {
        const [entry, pending, nextAppt] = await Promise.all([
          fetchActiveQueueEntry(targetCustomerId),
          fetchPendingCheckoutOrder(targetCustomerId),
          fetchUpcomingAppointments(targetCustomerId)
        ]);
        return { entry, pending, nextAppt };
      };

      try {
        const snapshot = await executeLoad().catch(async (err: unknown) => {
          if (
            reqSeq === requestSeqRef.current &&
            classifyQueueFetchError(err).kind === 'session_expired' &&
            (await tryRefreshCustomerSession())
          )
            return executeLoad();
          throw err;
        });
        let { entry, pending, nextAppt } = snapshot;
        if (reqSeq !== requestSeqRef.current) return;

        // If no ticket yet and a pending checkout exists, try silent background verification once
        // in case customer just returned from Razorpay or webhook was delayed.
        if (!entry && pending && pending.status === 'pending') {
          const verified = await verifyPendingOrder(pending.id).catch(() => null);
          if (verified && (verified.status === 'paid' || verified.queueId)) {
            const refreshed = await executeLoad();
            entry = refreshed.entry;
            pending = refreshed.pending;
            nextAppt = refreshed.nextAppt;
          }
        }

        if (reqSeq !== requestSeqRef.current) return;
        setTicketError(false);
        setErrorKind(null);
        setErrorMessage(null);
        setPaymentActionError(null);

        const prevEntry = prevActiveEntryRef.current;
        if (entry) {
          prevActiveEntryRef.current = entry;
          pendingTerminalIdRef.current = null;
          setRecentTerminalEntry(null);
        } else {
          const unresolvedId = prevEntry?.id ?? pendingTerminalIdRef.current;
          if (unresolvedId) {
            prevActiveEntryRef.current = null;
            pendingTerminalIdRef.current = unresolvedId;
            try {
              const resolved = await fetchQueueEntryById(unresolvedId);
              if (reqSeq !== requestSeqRef.current) return;
              if (
                resolved &&
                (resolved.status === 'completed' ||
                  resolved.status === 'cancelled' ||
                  resolved.status === 'no_show' ||
                  String(resolved.status) === 'expired')
              ) {
                pendingTerminalIdRef.current = null;
                setRecentTerminalEntry(resolved);
              }
            } catch {
              // Keep pendingTerminalIdRef intact so next reconnect/foreground retries
            }
            if (reqSeq !== requestSeqRef.current) return;
            if (pendingTerminalIdRef.current) {
              setTicketError(true);
              setErrorMessage('Could not confirm the final ticket status. Please refresh.');
            }
          }
        }

        if (!pendingTerminalIdRef.current) setLastSyncedAt(Date.now());
        setActiveQueueEntry(prev =>
          prev === entry || (prev && entry && JSON.stringify(prev) === JSON.stringify(entry))
            ? prev
            : entry
        );
        setUpcomingAppointments(prev =>
          JSON.stringify(prev) === JSON.stringify(nextAppt) ? prev : nextAppt
        );
        setPendingOrder(entry ? null : pending);
      } catch (err: unknown) {
        if (reqSeq !== requestSeqRef.current) return;
        const classified = classifyQueueFetchError(err);

        logSafeDiagnostic({
          operation: 'useActiveTicket.loadActiveTicket',
          code: classified.kind,
          dbCode: classified.dbCode,
          httpStatus: classified.httpStatus,
          sanitizedMessage: classified.message
        });

        setTicketError(true);
        setErrorKind(classified.kind);
        setErrorMessage(classified.message);
      } finally {
        if (reqSeq === requestSeqRef.current) {
          inFlightRef.current = false;
          setSyncing(false);
          setLoadingTicket(false);
          // A change can arrive after the query has read its snapshot.
          if (reloadRequested.current) {
            reloadRequested.current = false;
            void loadActiveTicket({ silent: true });
          }
        }
      }
    },
    [customerId]
  );

  const dismissTerminalEntry = useCallback(() => {
    setRecentTerminalEntry(null);
  }, []);

  const checkPendingPaymentStatus = useCallback(async () => {
    if (!pendingOrder || checkingPayment) return;
    setCheckingPayment(true);
    setPaymentActionError(null);
    try {
      await verifyPendingOrder(pendingOrder.id);
      await loadActiveTicket();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to verify payment status right now.';
      setPaymentActionError(msg);
      await loadActiveTicket({ silent: true });
    } finally {
      setCheckingPayment(false);
    }
  }, [pendingOrder, checkingPayment, loadActiveTicket]);

  const cancelPendingOrderNow = useCallback(async () => {
    if (!pendingOrder || checkingPayment) return;
    setCheckingPayment(true);
    setPaymentActionError(null);
    try {
      await cancelPendingCheckout(pendingOrder.id);
      setPendingOrder(null);
      await loadActiveTicket();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Could not cancel pending payment right now.';
      setPaymentActionError(msg);
    } finally {
      setCheckingPayment(false);
    }
  }, [pendingOrder, checkingPayment, loadActiveTicket]);

  useEffect(() => {
    if (lastCustomerIdRef.current !== customerId) {
      lastCustomerIdRef.current = customerId;
      prevActiveEntryRef.current = null;
      pendingTerminalIdRef.current = null;
      setActiveQueueEntry(null);
      setRecentTerminalEntry(null);
      setUpcomingAppointments([]);
      setLastSyncedAt(null);
      setPaymentActionError(null);
      setConnection('updating');
      setSyncing(false);
      setPendingOrder(null);
      setTicketError(false);
      setErrorKind(null);
      setErrorMessage(null);
    }

    loadActiveTicket();

    if (!customerId) {
      return;
    }

    let disposed = false;
    let appActive = AppState.currentState === 'active';
    let reconnecting = false;
    const refresh = () => {
      if (!disposed && appActive) void loadActiveTicket({ silent: true });
    };
    const unsubscribe = subscribeToCustomerQueue(customerId, refresh, connected => {
      if (disposed) return;
      setConnection(connected ? 'live' : 'reconnecting');
      if (connected && reconnecting) refresh();
      reconnecting = !connected;
    });
    const appStateSub = AppState.addEventListener('change', nextState => {
      const becameActive = nextState === 'active' && !appActive;
      appActive = nextState === 'active';
      if (becameActive) {
        loadActiveTicket({ silent: true });
      }
    });

    return () => {
      disposed = true;
      requestSeqRef.current++;
      inFlightRef.current = false;
      reloadRequested.current = false;
      unsubscribe();
      appStateSub.remove();
    };
  }, [customerId, loadActiveTicket]);

  // Retain a fallback for disconnected channels and unverified payments. Normal
  // queue changes arrive via Realtime, not a second ticket poll from the screen.
  useEffect(() => {
    if (
      !customerId ||
      !autoRefreshEnabled ||
      (connection === 'live' && !ticketError && !pendingOrder)
    )
      return;
    const interval = setInterval(() => {
      if (AppState.currentState === 'active' && !inFlightRef.current) {
        void loadActiveTicket({ silent: true });
      }
    }, LIVE_QUEUE_POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [customerId, autoRefreshEnabled, connection, ticketError, pendingOrder, loadActiveTicket]);

  const ticketState: ActiveTicketViewState = (() => {
    if (loadingTicket && !lastSyncedAt && !activeQueueEntry && !pendingOrder) return 'loading';
    if (activeQueueEntry) return 'active';
    if (pendingOrder) return 'payment_pending';
    if (ticketError) {
      if (errorKind === 'session_expired') return 'session_expired';
      if (errorKind === 'network_error') return 'network_error';
      return 'server_error';
    }
    return 'empty';
  })();

  const customerSync: QueueSyncState =
    errorKind === 'network_error'
      ? 'offline'
      : ticketError || connection === 'reconnecting'
        ? 'reconnecting'
        : syncing || !lastSyncedAt
          ? 'updating'
          : connection;

  return {
    customerSync,
    upcomingAppointments,
    ticketState,
    ticketError,
    errorKind,
    errorMessage,
    lastSyncedAt,
    activeQueueEntry,
    recentTerminalEntry,
    upcomingAppointment,
    dismissTerminalEntry,
    pendingOrder,
    loadingTicket,
    checkingPayment,
    paymentActionError,
    loadActiveTicket,
    checkPendingPaymentStatus,
    cancelPendingOrderNow
  };
}
