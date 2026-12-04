import { useCallback, useEffect, useState } from 'react';
import { QueueEntryWithDetails } from '@quickcut/shared';
import { fetchActiveQueueEntry } from '../services/queueService';

export function useActiveTicket(customerId: string | undefined) {
  const [activeQueueEntry, setActiveQueueEntry] = useState<QueueEntryWithDetails | null>(null);
  const [loadingTicket, setLoadingTicket] = useState(false);

  const loadActiveTicket = useCallback(async () => {
    if (!customerId) {
      setActiveQueueEntry(null);
      return;
    }
    setLoadingTicket(true);
    try {
      const entry = await fetchActiveQueueEntry(customerId);
      setActiveQueueEntry(entry);
    } catch (err) {
      console.warn('Error loading active ticket:', err);
    } finally {
      setLoadingTicket(false);
    }
  }, [customerId]);

  useEffect(() => {
    loadActiveTicket();
  }, [loadActiveTicket]);

  return {
    activeQueueEntry,
    loadingTicket,
    loadActiveTicket
  };
}
