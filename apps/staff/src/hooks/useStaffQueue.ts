import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { trimlyAlert } from '@quickcut/ui';
import { AppState, Share } from 'react-native';
import {
  type Barber,
  calculateShopCurrentWait,
  formatAppointmentActionError,
  formatCurrencyIndianPaise,
  formatEstimatedWaitDisplay,
  getQueueEntryCustomerDisplayName,
  PLATFORM_CONFIG,
  QueueEntryWithDetails,
  Service,
  Shop,
  splitShopAppointments
} from '@quickcut/shared';
import {
  addWalkinCustomer,
  advanceServiceStage,
  callQueueEntry,
  completeQueueService,
  fetchRawShopAppointments,
  fetchShopStylists,
  fetchTodayQueue,
  recallSkippedEntry,
  reassignQueueEntryStylist,
  reportQueueIssue,
  skipQueueEntry,
  type StaffAppointmentItem,
  startQueueService,
  subscribeToStaffShopQueue,
  updateQueueEntryStatus,
  updateStaffAppointmentStatus,
  verifyQueueQRCheckin
} from '../services/staffQueueService';
import { toggleShopQueuePaused } from '../services/staffShopService';

interface UseStaffQueueOptions {
  chair: string | null;
  userId: string | undefined;
  assignedShop: Shop | null;
  setAssignedShop: React.Dispatch<React.SetStateAction<Shop | null>>;
  services: Service[];
  activeBarbersCount: number;
  isQueuePaused: boolean;
  setIsQueuePaused: React.Dispatch<React.SetStateAction<boolean>>;
  refreshStats: () => Promise<void>;
  autoRefreshEnabled?: boolean;
  targetEntryForQR: QueueEntryWithDetails | null;
  setTargetEntryForQR: React.Dispatch<React.SetStateAction<QueueEntryWithDetails | null>>;
  onOpenScannerForEntry: (entry: QueueEntryWithDetails) => void;
}

export function useStaffQueue({
  chair,
  userId,
  assignedShop,
  setAssignedShop,
  services,
  activeBarbersCount,
  isQueuePaused,
  setIsQueuePaused,
  refreshStats,
  autoRefreshEnabled = true,
  targetEntryForQR,
  setTargetEntryForQR,
  onOpenScannerForEntry
}: UseStaffQueueOptions) {
  const [queue, setQueue] = useState<QueueEntryWithDetails[]>([]);
  const [todayAppointments, setTodayAppointments] = useState<StaffAppointmentItem[]>([]);
  const [shopStylists, setShopStylists] = useState<Barber[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [clockTick, setClockTick] = useState(() => Date.now());
  const [processingAppointmentId, setProcessingAppointmentId] = useState<string | null>(null);
  const requestSeqRef = useRef(0);
  const inFlightRef = useRef(false);
  const queuedSilentRefreshRef = useRef(false);
  const processingApptRef = useRef<string | null>(null);

  const loadTodayQueue = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!assignedShop) return;
      const silent = options?.silent ?? false;
      if (silent && inFlightRef.current) {
        queuedSilentRefreshRef.current = true;
        return;
      }

      const reqSeq = ++requestSeqRef.current;
      inFlightRef.current = true;
      queuedSilentRefreshRef.current = false;
      if (!silent) {
        setLoadingQueue(true);
      }
      setQueueError(null);
      try {
        const [data, appts, stylists] = await Promise.all([
          fetchTodayQueue(assignedShop.id),
          fetchRawShopAppointments(assignedShop.id),
          fetchShopStylists(assignedShop.id)
        ]);
        if (reqSeq !== requestSeqRef.current) return;
        setQueue(prev =>
          prev === data || JSON.stringify(prev) === JSON.stringify(data) ? prev : data
        );
        setTodayAppointments(appts);
        setShopStylists(stylists);
      } catch (err) {
        if (reqSeq !== requestSeqRef.current) return;
        const msg = err instanceof Error ? err.message : 'Could not load queue';
        if (!silent) {
          console.warn('Error loading queue:', err);
          setQueueError(msg);
        }
      } finally {
        inFlightRef.current = false;
        if (reqSeq === requestSeqRef.current && !silent) {
          setLoadingQueue(false);
          setRefreshing(false);
        }
        if (queuedSilentRefreshRef.current) {
          queuedSilentRefreshRef.current = false;
          void loadTodayQueue({ silent: true });
        }
      }
    },
    [assignedShop]
  );

  useEffect(() => {
    if (!assignedShop) {
      setQueue([]);
      setQueueError(null);
      setTargetEntryForQR(null);
      return;
    }

    void loadTodayQueue();

    const unsubscribe = subscribeToStaffShopQueue(assignedShop.id, () => {
      void loadTodayQueue({ silent: true });
      void refreshStats();
      setClockTick(Date.now());
    });

    let appActive = AppState.currentState === 'active';
    const appStateSub = AppState.addEventListener('change', nextState => {
      const becameActive = nextState === 'active' && !appActive;
      appActive = nextState === 'active';
      if (becameActive) {
        void loadTodayQueue({ silent: true });
        void refreshStats();
        setClockTick(Date.now());
      }
    });

    const waitTickInterval = autoRefreshEnabled
      ? setInterval(() => {
          if (!appActive) return;
          void loadTodayQueue({ silent: true });
          void refreshStats();
          setClockTick(Date.now());
        }, PLATFORM_CONFIG.QUEUE_FALLBACK_POLL_INTERVAL_MS)
      : null;

    return () => {
      unsubscribe();
      appStateSub.remove();
      if (waitTickInterval) {
        clearInterval(waitTickInterval);
      }
    };
  }, [assignedShop, autoRefreshEnabled, loadTodayQueue, refreshStats, setTargetEntryForQR]);

  const handleRefresh = useCallback(async () => {
    if (!assignedShop) return;
    setRefreshing(true);
    await Promise.all([loadTodayQueue(), refreshStats()]);
    setRefreshing(false);
  }, [assignedShop, loadTodayQueue, refreshStats]);

  const inChairEntry = useMemo(
    () =>
      queue.find(
        e => e.status === 'in_service' && (!chair || !e.barber_id || e.barber_id === chair)
      ) ?? null,
    [queue, chair]
  );

  const waitingEntries = useMemo(
    () => queue.filter(e => e.status === 'waiting' || e.status === 'called'),
    [queue]
  );

  const skippedEntries = useMemo(() => queue.filter(e => e.status === 'skipped'), [queue]);

  const { upcoming: upcomingAppointments, overdue: overdueAppointments } = useMemo(
    () =>
      splitShopAppointments(
        todayAppointments,
        assignedShop?.timezone || 'Asia/Kolkata',
        clockTick,
        assignedShop?.arrival_grace_minutes ?? 15
      ),
    [assignedShop?.arrival_grace_minutes, assignedShop?.timezone, clockTick, todayAppointments]
  );

  const handleCallEntry = useCallback(
    async (entry: QueueEntryWithDetails) => {
      if (!userId) return;
      try {
        await callQueueEntry(userId, entry, chair);
        await handleRefresh();
      } catch (err: unknown) {
        trimlyAlert('Cannot Call Customer', err instanceof Error ? err.message : 'Retry later');
      }
    },
    [chair, handleRefresh, userId]
  );

  const handleSkipEntry = useCallback(
    async (entry: QueueEntryWithDetails) => {
      if (!userId) return;
      try {
        await skipQueueEntry(userId, entry);
        await handleRefresh();
      } catch (err: unknown) {
        trimlyAlert('Cannot Skip Customer', err instanceof Error ? err.message : 'Retry later');
      }
    },
    [handleRefresh, userId]
  );

  const handleRecallEntry = useCallback(
    async (entry: QueueEntryWithDetails) => {
      if (!userId) return;
      try {
        await recallSkippedEntry(userId, entry);
        await handleRefresh();
      } catch (err: unknown) {
        trimlyAlert('Cannot Recall Customer', err instanceof Error ? err.message : 'Retry later');
      }
    },
    [handleRefresh, userId]
  );

  const estimatedWaitLabel = useMemo(() => {
    const servicesMap: Record<string, Pick<Service, 'id' | 'avg_minutes'>> = {};
    services.forEach(svc => {
      servicesMap[svc.id] = { id: svc.id, avg_minutes: svc.avg_minutes };
    });
    const calc = calculateShopCurrentWait(queue, servicesMap, activeBarbersCount, clockTick);
    return formatEstimatedWaitDisplay(calc.estimatedMinutes);
  }, [activeBarbersCount, clockTick, queue, services]);

  const handleStartService = useCallback(
    async (entry: QueueEntryWithDetails) => {
      if (!userId) return;
      try {
        if (chair && entry.barber_id && entry.barber_id !== chair)
          throw new Error('This ticket is assigned to another barber.');
        await startQueueService(userId, { ...entry, barber_id: entry.barber_id ?? chair });
        await handleRefresh();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Could not start service';
        trimlyAlert('Cannot Start Service', msg);
      }
    },
    [handleRefresh, userId, chair]
  );

  const handleCompleteService = useCallback(
    (entry: QueueEntryWithDetails) => {
      if (!userId) return;
      const isCheckedIn = !!entry.checked_in_at;
      const isOnlineCustomer = !entry.is_walkin;

      const performComplete = () => {
        const fee = entry.is_walkin ? (entry.fee_paise ?? 0) : 0;
        const choose = (collect: boolean) =>
          trimlyAlert(
            'Confirm service payment',
            entry.final_price_paise == null
              ? 'Unknown price. Reconcile separately.'
              : 'Collect Rs ' + (entry.final_price_paise + (collect ? fee : 0)) / 100,
            [
              { text: 'Cash', onPress: () => void finish('cash', collect) },
              { text: 'UPI', onPress: () => void finish('upi', collect) },
              { text: 'Cancel', style: 'cancel' }
            ]
          );
        trimlyAlert(
          'Complete ticket #' + entry.queue_number,
          fee > 0
            ? 'Walk-in convenience fee ₹' + fee / 100
            : 'Convenience Fee: FREE (₹0) · Collect service amount only',
          [
            { text: fee > 0 ? 'Service + fee' : 'Service Paid', onPress: () => choose(fee > 0) },
            ...(fee > 0 ? [{ text: 'Service only', onPress: () => choose(false) }] : []),
            { text: 'Unpaid', onPress: () => void finish('unpaid', false) },
            { text: 'Cancel', style: 'cancel' }
          ],
          { cancelable: true }
        );
      };
      const finish = async (method: 'cash' | 'upi' | 'unpaid', collect: boolean) => {
        try {
          await completeQueueService(userId, entry, method, collect);
          await handleRefresh();
          const servicePaise = entry.final_price_paise ?? 0;
          const feePaise = entry.is_walkin && collect ? (entry.fee_paise ?? 0) : 0;
          const totalPaise = servicePaise + feePaise;
          trimlyAlert(
            'Service Completed',
            `Ticket #${entry.queue_number} marked ${method.toUpperCase()} (${formatCurrencyIndianPaise(totalPaise, { decimals: 2 })}).`,
            [
              {
                text: 'Share Receipt',
                onPress: () => {
                  const receipt = [
                    `Trimmly Digital Receipt`,
                    `Shop: ${assignedShop?.name || 'Trimmly Salon'}`,
                    `Ticket: #${entry.queue_number}`,
                    `Service: ${entry.service?.name || 'Haircut'}`,
                    `Service Amount: ₹${(servicePaise / 100).toFixed(2)}`,
                    `Convenience Fee: ${feePaise > 0 ? `₹${(feePaise / 100).toFixed(2)}` : 'FREE (₹0.00)'}`,
                    `Total: ₹${(totalPaise / 100).toFixed(2)}`,
                    `Method: ${method.toUpperCase()}`,
                    `Time: ${new Date().toLocaleString()}`
                  ].join('\n');
                  void Share.share({ message: receipt });
                }
              },
              { text: 'Done' }
            ]
          );
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Could not complete service';
          trimlyAlert('Error', msg);
        }
      };

      if (isOnlineCustomer && !isCheckedIn && entry.status !== 'in_service') {
        trimlyAlert(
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
    [assignedShop?.name, handleRefresh, onOpenScannerForEntry, userId]
  );

  const handleMarkCancelled = useCallback(
    (entry: QueueEntryWithDetails) => {
      if (!userId) return;
      trimlyAlert(
        'Cancel Ticket',
        `Cancel ticket #${entry.queue_number} (${getQueueEntryCustomerDisplayName(entry, 'Customer')})?`,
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
                trimlyAlert('Error', 'Could not cancel ticket');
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
      trimlyAlert('Mark Customer No-Show', `Customer #${entry.queue_number} did not show up?`, [
        { text: 'Back', style: 'cancel' },
        {
          text: 'Mark No-Show',
          style: 'destructive',
          onPress: async () => {
            try {
              await updateQueueEntryStatus(userId, entry, 'no_show', 'CUSTOMER_MARKED_NO_SHOW');
              await handleRefresh();
            } catch {
              trimlyAlert('Error', 'Could not mark no-show');
            }
          }
        }
      ]);
    },
    [handleRefresh, userId]
  );

  const handleAddWalkin = useCallback(
    async (submission: {
      guestName: string;
      serviceId: string;
      serviceIds?: string[];
      customerId?: string | null;
      barberId?: string | null;
    }) => {
      if (!assignedShop || !userId) return;
      await addWalkinCustomer(
        userId,
        assignedShop.id,
        submission.guestName,
        submission.serviceId,
        submission.customerId,
        submission.serviceIds,
        submission.barberId
      );
      await handleRefresh();
    },
    [assignedShop, handleRefresh, userId]
  );

  const handleReassignStylist = useCallback(
    async (entry: QueueEntryWithDetails, barberId: string | null) => {
      if (!userId) return;
      try {
        await reassignQueueEntryStylist(userId, entry, barberId);
        await handleRefresh();
      } catch (err: unknown) {
        trimlyAlert(
          'Reassign Failed',
          err instanceof Error ? err.message : 'Could not reassign stylist'
        );
      }
    },
    [handleRefresh, userId]
  );

  const handleReportIssue = useCallback(
    async (entry: QueueEntryWithDetails, reason: string) => {
      if (!userId) return;
      try {
        await reportQueueIssue(userId, entry, reason);
        trimlyAlert('Issue Reported', `Logged issue for ticket #${entry.queue_number}.`);
      } catch {
        trimlyAlert('Error', 'Could not submit issue report.');
      }
    },
    [userId]
  );

  const handleVerifyQRScan = useCallback(
    async (codeOrToken: string) => {
      if (!assignedShop || !userId) return;
      await verifyQueueQRCheckin(
        userId,
        assignedShop.id,
        queue,
        targetEntryForQR,
        codeOrToken,
        upcomingAppointments
      );
      setTargetEntryForQR(null);
      await handleRefresh();
    },
    [
      assignedShop,
      handleRefresh,
      queue,
      setTargetEntryForQR,
      targetEntryForQR,
      upcomingAppointments,
      userId
    ]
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
      trimlyAlert('Error', msg);
    }
  }, [assignedShop, isQueuePaused, setAssignedShop, setIsQueuePaused, userId]);

  const handleAdvanceStage = useCallback(
    async (
      entryServiceId: string,
      status: 'in_progress' | 'completed',
      nextStylistId?: string | null
    ) => {
      if (!userId) return;
      try {
        await advanceServiceStage(userId, entryServiceId, status, nextStylistId);
        await handleRefresh();
      } catch (err: unknown) {
        trimlyAlert(
          'Stage Update Failed',
          err instanceof Error ? err.message : 'Could not update service stage'
        );
      }
    },
    [handleRefresh, userId]
  );

  const handleUpdateAppointmentStatus = useCallback(
    (
      appt: StaffAppointmentItem,
      nextStatus: 'checked_in' | 'in_service' | 'completed' | 'no_show'
    ) => {
      if (!userId || processingApptRef.current === appt.id) return;
      const runUpdate = async () => {
        processingApptRef.current = appt.id;
        setProcessingAppointmentId(appt.id);
        try {
          await updateStaffAppointmentStatus(
            userId,
            appt.id,
            nextStatus,
            appt.selected_stylist_id ?? chair
          );
          await handleRefresh();
        } catch (err: unknown) {
          trimlyAlert('Appointment Update Failed', formatAppointmentActionError(err, nextStatus));
        } finally {
          processingApptRef.current = null;
          setProcessingAppointmentId(null);
        }
      };

      if (nextStatus === 'no_show') {
        trimlyAlert('Mark No Show?', 'Are you sure this customer missed their appointment?', [
          { text: 'Keep', style: 'cancel' },
          { text: 'Mark No Show', style: 'destructive', onPress: () => void runUpdate() }
        ]);
        return;
      }

      void runUpdate();
    },
    [chair, handleRefresh, userId]
  );

  return {
    inChairEntry,
    waitingEntries,
    skippedEntries,
    todayAppointments: upcomingAppointments,
    overdueAppointments,
    processingAppointmentId,
    shopStylists,
    estimatedWaitLabel,
    loadingQueue,
    refreshing,
    queueError,
    handleRefresh,
    handleCallEntry,
    handleSkipEntry,
    handleRecallEntry,
    handleStartService,
    handleCompleteService,
    handleAdvanceStage,
    handleUpdateAppointmentStatus,
    handleMarkCancelled,
    handleMarkNoShow,
    handleAddWalkin,
    handleReassignStylist,
    handleReportIssue,
    handleVerifyQRScan,
    handleTogglePauseQueue
  };
}
