import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { QueueEntryWithDetails } from '@quickcut/shared';
import { LIVE_QUEUE_POLL_INTERVAL_MS } from '../constants/customer';
import { fetchActiveQueueEntry, subscribeToCustomerQueue } from '../services/queueService';

export function useActiveTicket(customerId: string | undefined, autoRefreshEnabled = true) {
  const [activeQueueEntry, setActiveQueueEntry] = useState<QueueEntryWithDetails | null>(null);
  const [loadingTicket, setLoadingTicket] = useState(false);
  const requestSeqRef = useRef(0);
  const inFlightRef = useRef(false);
  const lastCustomerIdRef = useRef<string | undefined>(undefined);

  const loadActiveTicket = useCallback(
    async (options?: { silent?: boolean }) => {
      const targetCustomerId = customerId;
      const silent = options?.silent ?? false;

      if (silent && inFlightRef.current) return;

      const reqSeq = ++requestSeqRef.current;

      if (!targetCustomerId) {
        setActiveQueueEntry(null);
        setLoadingTicket(false);
        return;
      }

      inFlightRef.current = true;
      if (!silent) {
        setLoadingTicket(true);
      }

      try {
        const entry = await fetchActiveQueueEntry(targetCustomerId);
        if (reqSeq !== requestSeqRef.current) return;
        setActiveQueueEntry(prev =>
          prev === entry || (prev && entry && JSON.stringify(prev) === JSON.stringify(entry))
            ? prev
            : entry
        );
      } catch (err) {
        if (reqSeq !== requestSeqRef.current) return;
        if (!silent) {
          console.warn('Error loading active ticket:', err);
        }
      } finally {
        inFlightRef.current = false;
        if (reqSeq === requestSeqRef.current && !silent) {
          setLoadingTicket(false);
        }
      }
    },
    [customerId]
  );

  useEffect(() => {
    if (lastCustomerIdRef.current !== customerId) {
      lastCustomerIdRef.current = customerId;
      setActiveQueueEntry(null);
    }

    loadActiveTicket();

    if (!customerId) {
      return;
    }

    const unsubscribe = subscribeToCustomerQueue(customerId, () => {
      loadActiveTicket({ silent: true });
    });

    if (!autoRefreshEnabled) {
      return unsubscribe;
    }

    let appActive = AppState.currentState === 'active';
    const appStateSub = AppState.addEventListener('change', nextState => {
      const becameActive = nextState === 'active' && !appActive;
      appActive = nextState === 'active';
      if (becameActive) {
        loadActiveTicket({ silent: true });
      }
    });

    const interval = setInterval(() => {
      if (!appActive) return;
      loadActiveTicket({ silent: true });
    }, LIVE_QUEUE_POLL_INTERVAL_MS);

    return () => {
      unsubscribe();
      appStateSub.remove();
      clearInterval(interval);
    };
  }, [customerId, autoRefreshEnabled, loadActiveTicket]);

  return {
    activeQueueEntry,
    loadingTicket,
    loadActiveTicket
  };
}
