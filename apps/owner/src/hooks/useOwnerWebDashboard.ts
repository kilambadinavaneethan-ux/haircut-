import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type Appointment,
  Barber,
  QueueEntryWithDetails,
  type SalonType,
  Service,
  Shop,
  type StaffService,
  formatAppointmentActionError,
  splitShopAppointments
} from '@quickcut/shared';
import {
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
  updateQueueEntryStatus,
  updateWebAppointmentStatus
} from '../services/ownerWebQueueService';
import {
  deleteShopService,
  saveOwnerWebSalonProfileAndFacilities,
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
  const [staffServices, setStaffServices] = useState<StaffService[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [liveQueue, setLiveQueue] = useState<QueueEntryWithDetails[]>([]);
  const [allQueueEntries, setAllQueueEntries] = useState<QueueEntryWithDetails[]>([]);

  const [queueFilter, setQueueFilter] = useState<QueueFilterKey>('all');

  const [submitShopModalOpen, setSubmitShopModalOpen] = useState(false);
  const [walkinModalOpen, setWalkinModalOpen] = useState(false);
  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [serviceToEdit, setServiceToEdit] = useState<Service | null>(null);
  const [serviceToDelete, setServiceToDelete] = useState<Service | null>(null);
  const [toastMessage, setToastMessage] = useState<OwnerToastMessage | null>(null);
  const [processingAppointmentId, setProcessingAppointmentId] = useState<string | null>(null);
  const [clockTick, setClockTick] = useState(() => Date.now());
  const processingApptRef = useRef<string | null>(null);

  const activeOwner = useRef<string | null>(null);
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
    // INITIAL_SESSION and subsequent sign-ins go through the same role check.
    return subscribeToOwnerAuth(user => {
      const next = user?.id ?? null;
      if (activeOwner.current !== next) {
        activeOwner.current = next;
        setShops([]);
        setActiveShopId(null);
        setServices([]);
        setBarbers([]);
        setStaff([]);
        setStaffServices([]);
        setAppointments([]);
        setLiveQueue([]);
        setAllQueueEntries([]);
        setServiceToEdit(null);
        setServiceToDelete(null);
        setSubmitShopModalOpen(false);
        setWalkinModalOpen(false);
        setServiceModalOpen(false);
      }
      setSessionUser(user);
      setAuthLoading(false);
    });
  }, []);

  const loadOwnerShops = useCallback(async () => {
    if (!sessionUser) return;
    try {
      const loadedShops = await fetchOwnerShops(sessionUser.id);
      if (activeOwner.current !== sessionUser.id) return;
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
      if (!activeOwner.current || activeOwner.current !== activeShop.owner_id) return;
      setServices(bundle.services);
      setBarbers(bundle.barbers);
      setStaff(bundle.staff);
      setStaffServices(bundle.staffServices);
      setAppointments(bundle.appointments);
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
    async (submission: {
      guestName: string;
      serviceId: string;
      serviceIds?: string[];
      customerId?: string | null;
    }) => {
      if (!activeShop) throw new Error('No active shop selected.');
      await addOwnerWebWalkin(activeShop.id, submission);
      showToast(`Added ${submission.guestName} to the live queue.`);
      loadShopDetails();
    },
    [activeShop, loadShopDetails, showToast]
  );

  useEffect(() => {
    const timer = setInterval(() => setClockTick(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const handleUpdateAppointmentStatus = useCallback(
    async (
      appointmentId: string,
      nextStatus: 'confirmed' | 'checked_in' | 'in_service' | 'completed' | 'cancelled' | 'no_show'
    ) => {
      if (processingApptRef.current === appointmentId) return;
      processingApptRef.current = appointmentId;
      setProcessingAppointmentId(appointmentId);
      try {
        await updateWebAppointmentStatus(appointmentId, nextStatus);
        showToast(`Appointment updated to ${nextStatus.replaceAll('_', ' ')}.`);
        loadShopDetails();
      } catch (err: unknown) {
        showToast(formatAppointmentActionError(err, nextStatus), 'error');
      } finally {
        processingApptRef.current = null;
        setProcessingAppointmentId(null);
      }
    },
    [loadShopDetails, showToast]
  );

  const { upcoming: upcomingAppointments, overdue: overdueAppointments } = useMemo(
    () =>
      splitShopAppointments(
        appointments,
        activeShop?.timezone || 'Asia/Kolkata',
        clockTick,
        activeShop?.arrival_grace_minutes ?? 15
      ),
    [activeShop?.arrival_grace_minutes, activeShop?.timezone, appointments, clockTick]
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
      salonType?: SalonType | null;
      supportsLiveQueue?: boolean;
      supportsAppointments?: boolean;
      supportsWalkins?: boolean;
      privateRoomAvailable?: boolean;
      facilities?: Record<string, boolean>;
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
      const res = await saveOwnerWebSalonProfileAndFacilities(activeShop.id, {
        salon_type: values.salonType,
        supports_live_queue: values.supportsLiveQueue,
        supports_appointments: values.supportsAppointments,
        supports_walkins: values.supportsWalkins,
        private_room_available: values.privateRoomAvailable,
        facilities: values.facilities
      });
      const merged = {
        ...updated,
        salon_type: (res.salon_type as SalonType | null | undefined) ?? updated.salon_type,
        pending_salon_type: (res.pending_salon_type as SalonType | null | undefined) ?? null,
        salon_type_confirmed: Boolean(res.salon_type || updated.salon_type_confirmed),
        supports_live_queue: values.supportsLiveQueue ?? updated.supports_live_queue,
        supports_appointments: values.supportsAppointments ?? updated.supports_appointments,
        supports_walkins: values.supportsWalkins ?? updated.supports_walkins,
        private_room_available: values.privateRoomAvailable ?? updated.private_room_available
      };
      setShops(prev => prev.map(s => (s.id === merged.id ? merged : s)));
      showToast('Salon settings, classification & facilities updated.');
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
    staffServices,
    appointments: upcomingAppointments,
    overdueAppointments,
    processingAppointmentId,
    liveQueue,
    allQueueEntries,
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
    handleUpdateAppointmentStatus,
    handleAddWalkin,
    handleConfirmDeleteService,
    handleUpdateShopDetails,
    handleSignOut
  };
}
