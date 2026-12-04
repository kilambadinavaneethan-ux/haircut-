import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import {
  calculateShopCurrentWait,
  formatEstimatedWaitDisplay,
  QueueEntryWithDetails,
  Service,
  Shop
} from '@quickcut/shared';
import {
  addWalkinCustomer,
  completeQueueService,
  fetchTodayQueue,
  startQueueService,
  subscribeToStaffShopQueue,
  updateQueueEntryStatus,
  verifyQueueQRCheckin
} from '../services/staffQueueService';
import { toggleShopQueuePaused } from '../services/staffShopService';

interface UseStaffQueueOptions {
  userId: string | undefined;
  assignedShop: Shop | null;
  setAssignedShop: React.Dispatch<React.SetStateAction<Shop | null>>;
  services: Service[];
  activeBarbersCount: number;
  isQueuePaused: boolean;
  setIsQueuePaused: React.Dispatch<React.SetStateAction<boolean>>;
  refreshStats: () => Promise<void>;
  targetEntryForQR: QueueEntryWithDetails | null;
  setTargetEntryForQR: React.Dispatch<React.SetStateAction<QueueEntryWithDetails | null>>;
  onOpenScannerForEntry: (entry: QueueEntryWithDetails) => void;
}

export function useStaffQueue({
  userId,
  assignedShop,
  setAssignedShop,
  services,
  activeBarbersCount,
  isQueuePaused,
  setIsQueuePaused,
  refreshStats,
  targetEntryForQR,
  setTargetEntryForQR,
  onOpenScannerForEntry
}: UseStaffQueueOptions) {
  const [queue, setQueue] = useState<QueueEntryWithDetails[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);

  const loadTodayQueue = useCallback(async () => {
    if (!assignedShop) return;
    setLoadingQueue(true);
    setQueueError(null);
    try {
      const data = await fetchTodayQueue(assignedShop.id);
      setQueue(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not load queue';
      console.warn('Error loading queue:', err);
      setQueueError(msg);
    } finally {
      setLoadingQueue(false);
      setRefreshing(false);
    }
  }, [assignedShop]);

  useEffect(() => {
    if (!assignedShop) {
      setQueue([]);
      setQueueError(null);
      setTargetEntryForQR(null);
      return;
    }

    loadTodayQueue();

    const unsubscribe = subscribeToStaffShopQueue(assignedShop.id, () => {
      loadTodayQueue();
      refreshStats();
    });

    return unsubscribe;
  }, [assignedShop, loadTodayQueue, refreshStats, setTargetEntryForQR]);

  const handleRefresh = useCallback(async () => {
    if (!assignedShop) return;
    setRefreshing(true);
    await Promise.all([loadTodayQueue(), refreshStats()]);
    setRefreshing(false);
  }, [assignedShop, loadTodayQueue, refreshStats]);

  const inChairEntry = useMemo(() => queue.find(e => e.status === 'in_service') ?? null, [queue]);

  const waitingEntries = useMemo(() => queue.filter(e => e.status === 'waiting'), [queue]);

  const estimatedWaitLabel = useMemo(() => {
    const servicesMap: Record<string, Pick<Service, 'id' | 'avg_minutes'>> = {};
    services.forEach(svc => {
      servicesMap[svc.id] = { id: svc.id, avg_minutes: svc.avg_minutes };
    });
    const calc = calculateShopCurrentWait(queue, servicesMap, activeBarbersCount);
    return formatEstimatedWaitDisplay(calc.estimatedMinutes);
  }, [activeBarbersCount, queue, services]);

  const handleStartService = useCallback(
    async (entry: QueueEntryWithDetails) => {
      if (!userId) return;
      try {
        await startQueueService(userId, entry);
        await handleRefresh();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Could not start service';
        Alert.alert('Cannot Start Service', msg);
      }
    },
    [handleRefresh, userId]
  );

  const handleCompleteService = useCallback(
    (entry: QueueEntryWithDetails) => {
      if (!userId) return;
      const isCheckedIn = !!entry.checked_in_at;
      const isOnlineCustomer = !entry.is_walkin;

      const performComplete = async () => {
        try {
          await completeQueueService(userId, entry);
          await handleRefresh();
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Could not complete service';
          Alert.alert('Error', msg);
        }
      };

      if (isOnlineCustomer && !isCheckedIn) {
        Alert.alert(
          'Arrival Unverified',
          `Customer #${entry.queue_number} has not scanned their arrival QR pass. Verify arrival now?`,
          [
            {
              text: 'Verify QR Now',
              onPress: () => onOpenScannerForEntry(entry)
            },
            {
              text: 'Complete Service',
              style: 'destructive',
              onPress: performComplete
            },
            { text: 'Cancel', style: 'cancel' }
          ]
        );
      } else {
        performComplete();
      }
    },
    [handleRefresh, onOpenScannerForEntry, userId]
  );

  const handleMarkCancelled = useCallback(
    (entry: QueueEntryWithDetails) => {
      if (!userId) return;
      Alert.alert(
        'Cancel Ticket',
        `Cancel ticket #${entry.queue_number} (${entry.guest_name || 'Customer'})?`,
        [
          { text: 'Back', style: 'cancel' },
          {
            text: 'Confirm Cancel',
            style: 'destructive',
            onPress: async () => {
              try {
                await updateQueueEntryStatus(
                  userId,
                  entry,
                  'cancelled',
                  'QUEUE_ENTRY_CANCELLED_BY_STAFF'
                );
                await handleRefresh();
              } catch {
                Alert.alert('Error', 'Could not cancel ticket');
              }
            }
          }
        ]
      );
    },
    [handleRefresh, userId]
  );

  const handleMarkNoShow = useCallback(
    (entry: QueueEntryWithDetails) => {
      if (!userId) return;
      Alert.alert('Mark Customer No-Show', `Customer #${entry.queue_number} did not show up?`, [
        { text: 'Back', style: 'cancel' },
        {
          text: 'Mark No-Show',
          style: 'destructive',
          onPress: async () => {
            try {
              await updateQueueEntryStatus(userId, entry, 'no_show', 'CUSTOMER_MARKED_NO_SHOW');
              await handleRefresh();
            } catch {
              Alert.alert('Error', 'Could not mark no-show');
            }
          }
        }
      ]);
    },
    [handleRefresh, userId]
  );

  const handleAddWalkin = useCallback(
    async (guestName: string, serviceId: string) => {
      if (!assignedShop || !userId) return;
      await addWalkinCustomer(userId, assignedShop.id, guestName, serviceId);
      await handleRefresh();
    },
    [assignedShop, handleRefresh, userId]
  );

  const handleVerifyQRScan = useCallback(
    async (codeOrToken: string) => {
      if (!assignedShop || !userId) return;
      await verifyQueueQRCheckin(userId, assignedShop.id, queue, targetEntryForQR, codeOrToken);
      setTargetEntryForQR(null);
      await handleRefresh();
    },
    [assignedShop, handleRefresh, queue, setTargetEntryForQR, targetEntryForQR, userId]
  );

  const handleTogglePauseQueue = useCallback(async () => {
    if (!assignedShop || !userId) return;
    const nextState = !isQueuePaused;
    try {
      await toggleShopQueuePaused(userId, assignedShop.id, nextState);
      setIsQueuePaused(nextState);
      setAssignedShop(prev => (prev ? { ...prev, is_queue_paused: nextState } : prev));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update pause state';
      Alert.alert('Error', msg);
    }
  }, [assignedShop, isQueuePaused, setAssignedShop, setIsQueuePaused, userId]);

  return {
    inChairEntry,
    waitingEntries,
    estimatedWaitLabel,
    loadingQueue,
    refreshing,
    queueError,
    handleRefresh,
    handleStartService,
    handleCompleteService,
    handleMarkCancelled,
    handleMarkNoShow,
    handleAddWalkin,
    handleVerifyQRScan,
    handleTogglePauseQueue
  };
}
