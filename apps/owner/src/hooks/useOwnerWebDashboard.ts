import { useCallback, useEffect, useMemo, useState } from 'react';
import { Barber, QueueEntryWithDetails, Service, Shop } from '@quickcut/shared';
import {
  getCurrentOwnerSession,
  OwnerSessionUser,
  signOutOwner,
  subscribeToOwnerAuth
} from '../services/ownerWebAuthService';
import {
  fetchOwnerShops,
  fetchShopDetailsBundle,
  subscribeToShopQueueChanges
} from '../services/ownerWebDataService';
import {
  addOwnerWebWalkin,
  QueueStatusUpdate,
  updateQueueEntryStatus
} from '../services/ownerWebQueueService';
import {
  deleteShopService,
  setOwnerShopQueuePaused,
  updateOwnerShop
} from '../services/ownerWebShopService';
import {
  calculateOwnerWebStatistics,
  OwnerStaffMember,
  OwnerTabKey,
  OwnerToastMessage,
  QueueFilterKey
} from '../utils/ownerStats';

export function useOwnerWebDashboard() {
  const [sessionUser, setSessionUser] = useState<OwnerSessionUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<OwnerTabKey>('overview');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const [shops, setShops] = useState<Shop[]>([]);
  const [activeShopId, setActiveShopId] = useState<string | null>(null);

  const [services, setServices] = useState<Service[]>([]);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [staff, setStaff] = useState<OwnerStaffMember[]>([]);
  const [liveQueue, setLiveQueue] = useState<QueueEntryWithDetails[]>([]);
  const [allQueueEntries, setAllQueueEntries] = useState<QueueEntryWithDetails[]>([]);

  const [queueFilter, setQueueFilter] = useState<QueueFilterKey>('all');

  const [submitShopModalOpen, setSubmitShopModalOpen] = useState(false);
  const [walkinModalOpen, setWalkinModalOpen] = useState(false);
  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [serviceToEdit, setServiceToEdit] = useState<Service | null>(null);
  const [serviceToDelete, setServiceToDelete] = useState<Service | null>(null);
  const [toastMessage, setToastMessage] = useState<OwnerToastMessage | null>(null);

  const activeShop = shops.find(shop => shop.id === activeShopId) || shops[0] || null;

  const showToast = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ type, text });
    setTimeout(() => {
      setToastMessage(null);
    }, 4500);
  }, []);

  const clearToast = useCallback(() => {
    setToastMessage(null);
  }, []);

  useEffect(() => {
    const checkSession = async () => {
      try {
        const user = await getCurrentOwnerSession();
        setSessionUser(user);
      } catch (err) {
        console.warn('Session check error:', err);
      } finally {
        setAuthLoading(false);
      }
    };

    checkSession();

    const unsubscribe = subscribeToOwnerAuth(user => {
      setSessionUser(user);
      setAuthLoading(false);
    });

    return unsubscribe;
  }, []);

  const loadOwnerShops = useCallback(async () => {
    if (!sessionUser) return;
    try {
      const loadedShops = await fetchOwnerShops(sessionUser.id);
      setShops(loadedShops);
      if (loadedShops.length > 0 && !activeShopId) {
        setActiveShopId(loadedShops[0].id);
      }
    } catch (err) {
      console.warn('Error loading owner shops:', err);
    }
  }, [sessionUser, activeShopId]);

  useEffect(() => {
    if (sessionUser) {
      loadOwnerShops();
    }
  }, [sessionUser, loadOwnerShops]);

  const loadShopDetails = useCallback(async () => {
    if (!activeShop) return;
    try {
      const bundle = await fetchShopDetailsBundle(activeShop.id);
      setServices(bundle.services);
      setBarbers(bundle.barbers);
      setStaff(bundle.staff);
      setLiveQueue(bundle.liveQueue);
      setAllQueueEntries(bundle.allQueueEntries);
    } catch (err) {
      console.warn('Error loading shop data:', err);
    }
  }, [activeShop]);

  useEffect(() => {
    if (!activeShop) return;
    loadShopDetails();
    return subscribeToShopQueueChanges(activeShop.id, loadShopDetails);
  }, [activeShop, loadShopDetails]);

  const handleUpdateQueueStatus = useCallback(
    async (entryId: string, newStatus: QueueStatusUpdate) => {
      try {
        const entry = liveQueue.find(row => row.id === entryId && row.shop_id === activeShop?.id);
        if (!entry) throw Error('Refresh to see the current queue.');
        if (!(await updateQueueEntryStatus(entry, newStatus))) return;
        showToast(`Queue entry marked as ${newStatus.replace('_', ' ')}.`);
        loadShopDetails();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Error updating queue entry';
        showToast(msg, 'error');
      }
    },
    [loadShopDetails, showToast, liveQueue, activeShop?.id]
  );

  const handleAddWalkin = useCallback(
    async (submission: { guestName: string; serviceId: string; customerId?: string | null }) => {
      if (!activeShop) throw new Error('No active shop selected.');
      await addOwnerWebWalkin(activeShop.id, submission);
      showToast(`Added ${submission.guestName} to the live queue.`);
      loadShopDetails();
    },
    [activeShop, loadShopDetails, showToast]
  );

  const handleConfirmDeleteService = useCallback(async () => {
    if (!serviceToDelete) return;
    try {
      await deleteShopService(serviceToDelete.id);
      showToast(`Service "${serviceToDelete.name}" removed successfully.`);
      setServiceToDelete(null);
      loadShopDetails();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error removing service';
      showToast(msg, 'error');
    }
  }, [serviceToDelete, loadShopDetails, showToast]);

  const handleUpdateShopDetails = useCallback(
    async (values: {
      name: string;
      address: string;
      phone: string | null;
      openingTime: string;
      closingTime: string;
      city?: string | null;
      district?: string | null;
      queueCapacity?: number | null;
      emergencyClosed?: boolean;
      offerLabel?: string | null;
      weeklyHolidays?: number[];
    }) => {
      if (!sessionUser || !activeShop) {
        throw new Error('No active shop selected.');
      }
      const updated = await updateOwnerShop({
        shopId: activeShop.id,
        ownerId: sessionUser.id,
        name: values.name,
        address: values.address,
        phone: values.phone,
        openingTime: values.openingTime,
        closingTime: values.closingTime,
        city: values.city,
        district: values.district,
        queueCapacity: values.queueCapacity,
        emergencyClosed: values.emergencyClosed,
        offerLabel: values.offerLabel,
        weeklyHolidays: values.weeklyHolidays
      });
      setShops(prev => prev.map(s => (s.id === updated.id ? updated : s)));
      showToast('Shop settings & hours updated.');
    },
    [activeShop, sessionUser, showToast]
  );

  const isQueuePaused = Boolean(activeShop?.is_queue_paused);

  const setIsQueuePaused = useCallback(
    async (nextPaused: boolean) => {
      if (!activeShop || !sessionUser) return;
      try {
        const updated = await setOwnerShopQueuePaused(activeShop.id, sessionUser.id, nextPaused);
        setShops(prev => prev.map(s => (s.id === updated.id ? updated : s)));
        showToast(nextPaused ? 'Online queue paused.' : 'Online queue resumed.');
      } catch (err: unknown) {
        showToast(
          err instanceof Error ? err.message : 'Could not update queue pause state.',
          'error'
        );
      }
    },
    [activeShop, sessionUser, showToast]
  );

  const handleSignOut = useCallback(async () => {
    await signOutOwner();
  }, []);

  const [period, setPeriod] = useState<import('../utils/report').StatsPeriod>('7d');
  const statistics = useMemo(
    () =>
      calculateOwnerWebStatistics(
        allQueueEntries.filter(e => e.shop_id === activeShop?.id),
        period,
        activeShop?.timezone
      ),
    [allQueueEntries, period, activeShop]
  );

  const filteredLiveQueue = useMemo(() => {
    if (queueFilter === 'all') return liveQueue;
    return liveQueue.filter(entry => entry.status === queueFilter);
  }, [liveQueue, queueFilter]);

  return {
    sessionUser,
    authLoading,
    activeTab,
    setActiveTab,
    mobileSidebarOpen,
    setMobileSidebarOpen,
    shops,
    activeShopId,
    setActiveShopId,
    activeShop,
    services,
    barbers,
    staff,
    liveQueue,
    filteredLiveQueue,
    isQueuePaused,
    setIsQueuePaused,
    queueFilter,
    setQueueFilter,
    submitShopModalOpen,
    setSubmitShopModalOpen,
    walkinModalOpen,
    setWalkinModalOpen,
    serviceModalOpen,
    setServiceModalOpen,
    serviceToEdit,
    setServiceToEdit,
    serviceToDelete,
    setServiceToDelete,
    toastMessage,
    statistics,
    period,
    setPeriod,
    showToast,
    clearToast,
    loadOwnerShops,
    loadShopDetails,
    handleUpdateQueueStatus,
    handleAddWalkin,
    handleConfirmDeleteService,
    handleUpdateShopDetails,
    handleSignOut
  };
}
