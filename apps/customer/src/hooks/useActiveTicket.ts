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
  fetchNextUpcomingAppointment,
  fetchPendingCheckoutOrder,
  fetchQueueEntryById,
  type PendingPaymentOrder,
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
  const [upcomingAppointment, setUpcomingAppointment] = useState<CustomerAppointmentItem | null>(
    null
  );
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
  const lastCustomerIdRef = useRef<string | undefined>(undefined);
  const prevActiveEntryRef = useRef<QueueEntryWithDetails | null>(null);
  const pendingTerminalIdRef = useRef<string | null>(null);

  const loadActiveTicket = useCallback(
    async (options?: { silent?: boolean }) => {
      const targetCustomerId = customerId;
      const silent = options?.silent ?? false;

      if (silent && inFlightRef.current) return;

      const reqSeq = ++requestSeqRef.current;

      if (!targetCustomerId) {
        prevActiveEntryRef.current = null;
        setActiveQueueEntry(null);
        setRecentTerminalEntry(null);
        setUpcomingAppointment(null);
        setPendingOrder(null);
        setTicketError(false);
        setErrorKind(null);
        setErrorMessage(null);
        setLoadingTicket(false);
        return;
      }

      inFlightRef.current = true;
      if (!silent) {
        setLoadingTicket(true);
      }

      const executeLoad = async () => {
        const [entry, pending, nextAppt] = await Promise.all([
          fetchActiveQueueEntry(targetCustomerId),
          fetchPendingCheckoutOrder(targetCustomerId),
          fetchNextUpcomingAppointment(targetCustomerId)
        ]);
        return { entry, pending, nextAppt };
      };

      try {
        let { entry, pending, nextAppt } = await executeLoad();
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
        setLastSyncedAt(Date.now());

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
              if (
                resolved &&
                (resolved.status === 'completed' ||
                  resolved.status === 'cancelled' ||
                  resolved.status === 'no_show')
              ) {
                pendingTerminalIdRef.current = null;
                setRecentTerminalEntry(resolved);
              }
            } catch {
              // Keep pendingTerminalIdRef intact so next reconnect/foreground retries
            }
          }
        }

        setActiveQueueEntry(prev =>
          prev === entry || (prev && entry && JSON.stringify(prev) === JSON.stringify(entry))
            ? prev
            : entry
        );
        setUpcomingAppointment(nextAppt);
        setPendingOrder(entry ? null : pending);
      } catch (err: unknown) {
        if (reqSeq !== requestSeqRef.current) return;
        let classified = classifyQueueFetchError(err);

        if (classified.kind === 'session_expired') {
          const refreshedOk = await tryRefreshCustomerSession();
          if (refreshedOk) {
            try {
              const { entry, pending, nextAppt } = await executeLoad();
              if (reqSeq !== requestSeqRef.current) return;
              setTicketError(false);
              setErrorKind(null);
              setErrorMessage(null);
              setLastSyncedAt(Date.now());
              prevActiveEntryRef.current = entry;
              if (entry) setRecentTerminalEntry(null);
              setActiveQueueEntry(entry);
              setUpcomingAppointment(nextAppt);
              setPendingOrder(entry ? null : pending);
              return;
            } catch (retryErr: unknown) {
              classified = classifyQueueFetchError(retryErr);
            }
          }
        }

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
        inFlightRef.current = false;
        if (reqSeq === requestSeqRef.current && !silent) {
          setLoadingTicket(false);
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
      setUpcomingAppointment(null);
      setPendingOrder(null);
      setTicketError(false);
      setErrorKind(null);
      setErrorMessage(null);
    }

    loadActiveTicket();

    if (!customerId) {
      return;
    }

    const unsubscribe = subscribeToCustomerQueue(customerId, () => {
      loadActiveTicket({ silent: true });
    });

    let appActive = AppState.currentState === 'active';
    const appStateSub = AppState.addEventListener('change', nextState => {
      const becameActive = nextState === 'active' && !appActive;
      appActive = nextState === 'active';
      if (becameActive) {
        loadActiveTicket({ silent: true });
      }
    });

    const interval = setInterval(() => {
      if (!appActive || !autoRefreshEnabled) return;
      loadActiveTicket({ silent: true });
    }, LIVE_QUEUE_POLL_INTERVAL_MS);

    return () => {
      unsubscribe();
      appStateSub.remove();
      clearInterval(interval);
    };
  }, [customerId, autoRefreshEnabled, loadActiveTicket]);

  const ticketState: ActiveTicketViewState = (() => {
    if (loadingTicket && !activeQueueEntry && !pendingOrder) return 'loading';
    if (activeQueueEntry) return 'active';
    if (pendingOrder) return 'payment_pending';
    if (ticketError) {
      if (errorKind === 'session_expired') return 'session_expired';
      if (errorKind === 'network_error') return 'network_error';
      return 'server_error';
    }
    return 'empty';
  })();

  return {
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
