import { useCallback, useEffect, useMemo, useState } from 'react';
import { QueueEntryWithDetails } from '@quickcut/shared';
import { fetchVisitHistory } from '../services/queueService';

export interface HistoryMonthGroup {
  monthYear: string;
  entries: QueueEntryWithDetails[];
}

export function useVisitHistory(customerId: string) {
  const [history, setHistory] = useState<QueueEntryWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setErrorMessage(null);
    try {
      const data = await fetchVisitHistory(customerId);
      setHistory(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not load visit history';
      console.warn('Error fetching queue history:', err);
      setErrorMessage(message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [customerId]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadHistory();
  }, [loadHistory]);

  const groupedHistory = useMemo<HistoryMonthGroup[]>(() => {
    const groups: Record<string, QueueEntryWithDetails[]> = {};
    const groupOrder: string[] = [];

    history.forEach(entry => {
      const date = new Date(entry.created_at);
      const monthYear = date.toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric'
      });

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

  return {
    history,
    groupedHistory,
    loading,
    refreshing,
    errorMessage,
    onRefresh,
    reloadHistory: loadHistory
  };
}
