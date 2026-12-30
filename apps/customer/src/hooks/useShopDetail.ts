import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { trimlyAlert } from '@quickcut/ui';
import { AppState, Linking } from 'react-native';
import { getNotificationsModule } from '../services/notifications';
import {
  type Appointment,
  Barber,
  calculateMultiServiceSummary,
  CheckoutError,
  evaluateShopBookingAvailability,
  generateAppointmentSlots,
  getEligibleAppointmentDates,
  getQualifiedStylistsForServices,
  getShopLocalClock,
  getSupabaseClient,
  parseShopTimeToMinutes,
  type SalonFacilities,
  Service,
  type ServiceAudience,
  type StaffService,
  type StylistPreferenceGender
} from '@quickcut/shared';
import {
  bookShopAppointment,
  checkoutAppointmentFee,
  fetchShopCatalog,
  joinShopQueue
} from '../services/shopsService';
import type { ShopWithQueueInfo } from '../utils/geo';

interface UseShopDetailOptions {
  visible: boolean;
  shop: ShopWithQueueInfo | null;
  queueLength: number | null;
  hasActiveTicket: boolean;
  activeTicketNumber?: number;
  activeShopName?: string;
  initialBookingMode?: BookingMode;
  initialSelectedServiceIds?: string[];
  onJoinedQueueSuccess: (queueEntryId: string) => void;
  onClose: () => void;
}

export type BookingMode = 'live_queue' | 'appointment';

export function useShopDetail({
  visible,
  shop,
  queueLength,
  hasActiveTicket,
  activeTicketNumber,
  activeShopName,
  initialBookingMode,
  initialSelectedServiceIds,
  onJoinedQueueSuccess,
  onClose
}: UseShopDetailOptions) {
  const [services, setServices] = useState<Service[]>([]);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [staffServices, setStaffServices] = useState<StaffService[]>([]);
  const [facilities, setFacilities] = useState<SalonFacilities | null>(null);
  const [upcomingAppointments, setUpcomingAppointments] = useState<
    Pick<
      Appointment,
      'id' | 'selected_stylist_id' | 'appointment_start' | 'appointment_end' | 'appointment_status'
    >[]
  >([]);
  const [holidayDates, setHolidayDates] = useState<string[]>([]);
  const [loadingServices, setLoadingServices] = useState(false);

  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [audienceFilter, setAudienceFilter] = useState<'all' | ServiceAudience | 'common'>('all');
  const [preferredGender, setPreferredGender] = useState<StylistPreferenceGender>('any');
  const [bookingMode, setBookingMode] = useState<BookingMode>('live_queue');
  const [appointmentDate, setAppointmentDate] = useState<string>('');
  const [selectedSlotIso, setSelectedSlotIso] = useState<string | null>(null);
  const [customerNotes, setCustomerNotes] = useState('');
  const [holidayLoaded, setHolidayLoaded] = useState(false);
  const [availabilityNotice, setAvailabilityNotice] = useState<string | null>(null);
  const [scheduleEpoch, setScheduleEpoch] = useState(0);

  const [isJoining, setIsJoining] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<CheckoutError | null>(null);
  const [appointmentSuccessMsg, setAppointmentSuccessMsg] = useState<string | null>(null);
  const [fee, setFee] = useState<number | null>(null);
  const [feesEnabled, setFeesEnabled] = useState<boolean>(true);
  const [barberId, setBarberId] = useState<string | null>(null);
  const [notifyRequested, setNotifyRequested] = useState(false);

  const generation = useRef(0);
  const joinLockRef = useRef(false);
  const shopId = shop?.id;

  const loadCatalog = useCallback(async () => {
    if (!shopId || !visible) return;
    const id = ++generation.current;
    setLoadingServices(true);
    setCatalogError(null);
    setCheckoutError(null);
    setAppointmentSuccessMsg(null);
    setBarberId(null);
    setSelectedServiceIds(initialSelectedServiceIds ?? []);
    setAudienceFilter('all');
    setPreferredGender('any');
    setSelectedSlotIso(null);
    setAppointmentDate('');
    setCustomerNotes('');
    setAvailabilityNotice(null);
    setHolidayLoaded(false);
    setFee(null);
    setServices([]);
    setBarbers([]);
    setStaffServices([]);
    setFacilities(null);
    setUpcomingAppointments([]);
    setHolidayDates([]);
    setNotifyRequested(false);
    const preferredMode: BookingMode =
      initialBookingMode === 'appointment' && shop?.supports_appointments !== false
        ? 'appointment'
        : shop?.supports_live_queue === false && shop?.supports_appointments !== false
          ? 'appointment'
          : 'live_queue';
    setBookingMode(preferredMode);

    try {
      const result = await fetchShopCatalog(shopId);
      if (id !== generation.current) return;
      setServices(result.services);
      setBarbers(result.barbers);
      setFee(result.fee);
      setFeesEnabled(result.feesEnabled);
      setHolidayDates(result.holidayDates);
      setHolidayLoaded(true);
      setStaffServices(result.staffServices);
      setFacilities(result.facilities);
      setUpcomingAppointments(result.upcomingAppointments);
    } catch (err: unknown) {
      if (id === generation.current) {
        setHolidayLoaded(false);
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to load available dates. Please try again.';
        setCatalogError(msg);
      }
    } finally {
      if (id === generation.current) setLoadingServices(false);
    }
  }, [
    visible,
    shopId,
    shop?.supports_live_queue,
    shop?.supports_appointments,
    shop?.timezone,
    initialBookingMode,
    initialSelectedServiceIds
  ]);

  useEffect(() => {
    const gen = generation;
    void loadCatalog();
    return () => {
      gen.current++;
    };
  }, [loadCatalog]);

  const toggleServiceId = useCallback((serviceId: string) => {
    setCheckoutError(null);
    setAppointmentSuccessMsg(null);
    setSelectedServiceIds(prev =>
      prev.includes(serviceId) ? prev.filter(id => id !== serviceId) : [...prev, serviceId]
    );
  }, []);

  const selectedServices = useMemo(
    () => services.filter(s => selectedServiceIds.includes(s.id)),
    [services, selectedServiceIds]
  );

  const multiSummary = useMemo(
    () => calculateMultiServiceSummary(selectedServices, fee ?? 0),
    [selectedServices, fee]
  );

  // Auto-switch to appointment mode if shop or any selected service forbids live queue
  useEffect(() => {
    if (!shop) return;
    if (
      shop.supports_live_queue === false ||
      (selectedServices.length > 0 && !multiSummary.allSupportLiveQueue)
    ) {
      if (shop.supports_appointments !== false) {
        setBookingMode('appointment');
      }
    }
  }, [shop, selectedServices.length, multiSummary.allSupportLiveQueue]);

  const qualifiedStylists = useMemo(
    () =>
      getQualifiedStylistsForServices(barbers, selectedServiceIds, staffServices, preferredGender),
    [barbers, selectedServiceIds, staffServices, preferredGender]
  );

  useEffect(() => {
    if (barberId && !qualifiedStylists.some(b => b.id === barberId)) {
      setBarberId(null);
    }
  }, [barberId, qualifiedStylists]);

  const qualifiedStylistIds = useMemo(
    () => qualifiedStylists.map(b => b.id),
    [qualifiedStylists]
  );

  // Silent availability refresh (preserves selected services/notes) when owner changes holidays/hours or app resumes
  const refreshAvailabilitySilently = useCallback(async () => {
    if (!shopId || !visible) return;
    try {
      const result = await fetchShopCatalog(shopId);
      setServices(result.services);
      setBarbers(result.barbers);
      setFee(result.fee);
      setFeesEnabled(result.feesEnabled);
      setHolidayDates(result.holidayDates);
      setHolidayLoaded(true);
      setStaffServices(result.staffServices);
      setFacilities(result.facilities);
      setUpcomingAppointments(result.upcomingAppointments);
      setCatalogError(null);
      setScheduleEpoch(prev => prev + 1);
    } catch {
      // Keep last known state; explicit Retry handles persistent failures
    }
  }, [shopId, visible]);

  useEffect(() => {
    if (!visible || !shopId) return;
    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(`shop-availability-${shopId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'shop_holidays', filter: `shop_id=eq.${shopId}` },
        () => {
          void refreshAvailabilitySilently();
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'shops', filter: `id=eq.${shopId}` },
        () => {
          void refreshAvailabilitySilently();
        }
      )
      .subscribe();

    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        void refreshAvailabilitySilently();
      }
    });

    return () => {
      sub.remove();
      void supabase.removeChannel(channel);
    };
  }, [refreshAvailabilitySilently, shopId, visible]);

  const dateOptions = useMemo(() => {
    if (!shop || !holidayLoaded || loadingServices || catalogError) return [];
    return getEligibleAppointmentDates({
      shop,
      holidayDates,
      durationMinutes: Math.max(15, multiSummary.totalDurationMinutes || 30),
      existingAppointments: upcomingAppointments,
      stylistId: barberId,
      qualifiedStylistIds
    });
  }, [
    shop,
    holidayLoaded,
    loadingServices,
    catalogError,
    holidayDates,
    multiSummary.totalDurationMinutes,
    upcomingAppointments,
    barberId,
    qualifiedStylistIds,
    scheduleEpoch
  ]);

  // Auto-select first eligible working date; if previously chosen date becomes a holiday, clear & inform customer
  useEffect(() => {
    if (!holidayLoaded || loadingServices || catalogError) return;
    if (dateOptions.length === 0) {
      if (appointmentDate) {
        setAppointmentDate('');
        setSelectedSlotIso(null);
      }
      return;
    }
    const stillValid = dateOptions.some(d => d.date === appointmentDate);
    if (!stillValid) {
      if (appointmentDate) {
        setAvailabilityNotice(
          'The salon has updated its availability. Please select another appointment time.'
        );
        setSelectedSlotIso(null);
      }
      setAppointmentDate(dateOptions[0].date);
    }
  }, [appointmentDate, catalogError, dateOptions, holidayLoaded, loadingServices]);

  const appointmentSlots = useMemo(() => {
    if (!shop || !holidayLoaded || !appointmentDate || loadingServices || catalogError) return [];
    return generateAppointmentSlots({
      shop,
      localDate: appointmentDate,
      durationMinutes: Math.max(15, multiSummary.totalDurationMinutes || 30),
      holidayDates,
      existingAppointments: upcomingAppointments,
      stylistId: barberId,
      qualifiedStylistIds
    });
  }, [
    shop,
    holidayLoaded,
    appointmentDate,
    loadingServices,
    catalogError,
    multiSummary.totalDurationMinutes,
    holidayDates,
    upcomingAppointments,
    barberId,
    qualifiedStylistIds,
    scheduleEpoch
  ]);

  useEffect(() => {
    if (
      selectedSlotIso &&
      !appointmentSlots.some(s => s.startIso === selectedSlotIso && s.available)
    ) {
      setSelectedSlotIso(null);
    }
  }, [appointmentSlots, selectedSlotIso]);

  const openEvaluation = useMemo(() => {
    if (!shop) {
      return evaluateShopBookingAvailability({});
    }
    return evaluateShopBookingAvailability(shop, {
      holidayDates,
      queueLength,
      activeBarberCount: barbers.length,
      totalBarberCount: barbers.length
    });
  }, [shop, holidayDates, queueLength, barbers.length]);

  const handleNotifyWhenOpen = useCallback(async () => {
    if (!shop) return;
    try {
      const openMins = parseShopTimeToMinutes(shop.opening_time);
      const { minutesSinceMidnight } = getShopLocalClock(
        Date.now(),
        shop.timezone || 'Asia/Kolkata'
      );
      let triggerSeconds = 3600;
      if (openMins !== null) {
        const diffMins =
          openMins > minutesSinceMidnight
            ? openMins - minutesSinceMidnight
            : 1440 - minutesSinceMidnight + openMins;
        triggerSeconds = Math.max(60, diffMins * 60);
      }

      const Notifications = getNotificationsModule();
      if (Notifications && (await Notifications.getPermissionsAsync()).status === 'granted') {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: `${shop.name} is opening`,
            body: 'You can now join the queue from Trimmly.',
            data: { shopId: shop.id }
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
            seconds: triggerSeconds
          }
        });
      }
      setNotifyRequested(true);
    } catch {
      setNotifyRequested(true);
    }
  }, [shop]);

  const handleJoinQueue = useCallback(async () => {
    if (joinLockRef.current || isJoining) return;

    if (!shop || selectedServiceIds.length === 0 || fee == null) {
      setCheckoutError(
        new CheckoutError({
          code: 'SERVICE_UNAVAILABLE',
          message: 'Please select at least one service and wait for pricing to finish loading.',
          canRetry: true
        })
      );
      return;
    }

    if (barbers.length > 0 && qualifiedStylists.length === 0) {
      setCheckoutError(
        new CheckoutError({
          code: 'BARBER_UNAVAILABLE',
          message:
            'No qualified stylist is available for this selection. Choose another stylist preference or appointment time.',
          canRetry: false
        })
      );
      return;
    }

    if (bookingMode === 'appointment') {
      if (!selectedSlotIso) {
        setCheckoutError(
          new CheckoutError({
            code: 'SERVICE_UNAVAILABLE',
            message: 'Select an available appointment time slot first.',
            canRetry: false
          })
        );
        return;
      }
      if (
        multiSummary.requiresPrivateRoom &&
        !shop.private_room_available &&
        !facilities?.private_service_room &&
        !facilities?.bridal_makeup_room
      ) {
        setCheckoutError(
          new CheckoutError({
            code: 'SERVICE_UNAVAILABLE',
            message:
              'Private or bridal room required for a selected service is currently unavailable.',
            canRetry: false
          })
        );
        return;
      }

      joinLockRef.current = true;
      setIsJoining(true);
      setCheckoutError(null);
      try {
        const res = await bookShopAppointment({
          shop_id: shop.id,
          service_ids: selectedServiceIds,
          appointment_start: selectedSlotIso,
          stylist_id: barberId,
          preferred_gender: preferredGender,
          customer_notes: customerNotes.trim() || null
        });
        if (res.requiresPayment && res.convenienceFeePaise > 0) {
          const checkout = await checkoutAppointmentFee({
            shop_id: shop.id,
            appointment_id: res.appointmentId,
            expected_fee_paise: res.convenienceFeePaise
          });
          if (checkout.url) {
            await Linking.openURL(checkout.url);
            onClose();
            return;
          }
        }
        setAppointmentSuccessMsg(
          `Appointment booked (${res.appointmentStatus === 'confirmed' || !res.requiresPayment ? 'Confirmed' : 'Pending Payment'}) for ${new Date(selectedSlotIso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}.`
        );
        trimlyAlert(
          'Appointment Confirmed',
          `Your ${selectedServiceIds.length}-service appointment at ${shop.name} is confirmed!`,
          [{ text: 'Done', onPress: onClose }]
        );
      } catch (err: unknown) {
        setCheckoutError(
          err instanceof CheckoutError
            ? err
            : new CheckoutError({
                code: 'SERVER_ERROR',
                message: err instanceof Error ? err.message : 'Could not book appointment.'
              })
        );
      } finally {
        joinLockRef.current = false;
        setIsJoining(false);
      }
      return;
    }

    const currentAvailability = evaluateShopBookingAvailability(shop, {
      holidayDates,
      queueLength,
      activeBarberCount: barbers.length,
      totalBarberCount: barbers.length
    });

    if (!currentAvailability.isOpen) {
      setCheckoutError(
        new CheckoutError({
          code:
            currentAvailability.reason === 'holiday'
              ? 'SHOP_HOLIDAY'
              : currentAvailability.reason === 'paused' ||
                  currentAvailability.reason === 'emergency_closed'
                ? 'SHOP_PAUSED'
                : currentAvailability.reason === 'queue_full'
                  ? 'QUEUE_FULL'
                  : currentAvailability.reason === 'unapproved'
                    ? 'SHOP_UNAVAILABLE'
                    : 'SHOP_CLOSED',
          message:
            currentAvailability.bannerMessage?.replace('\n', ' ') ||
            'This salon is not accepting live queue bookings right now.',
          canRetry: false
        })
      );
      return;
    }

    if (hasActiveTicket) {
      setCheckoutError(
        new CheckoutError({
          code: 'ALREADY_QUEUED',
          message: `You already hold active ticket #${activeTicketNumber || ''} at ${activeShopName || 'another salon'}. Open My Queue to manage it.`,
          canRetry: false,
          suggestHistory: true
        })
      );
      return;
    }

    joinLockRef.current = true;
    setIsJoining(true);
    setCheckoutError(null);

    try {
      const result = await joinShopQueue({
        shop_id: shop.id,
        service_id: selectedServiceIds[0],
        service_ids: selectedServiceIds,
        barber_id: barberId,
        preferred_gender: preferredGender,
        customer_notes: customerNotes.trim() || null,
        expected_fee_paise: fee,
        fees_enabled: feesEnabled
      });
      if (result.url) {
        await Linking.openURL(result.url);
        onClose();
      } else if (result.entryId) {
        onJoinedQueueSuccess(result.entryId);
        onClose();
      }
    } catch (err: unknown) {
      if (err instanceof CheckoutError) {
        setCheckoutError(err);
      } else {
        setCheckoutError(
          new CheckoutError({
            code: 'SERVER_ERROR',
            message: err instanceof Error ? err.message : 'Could not join queue. Please try again.'
          })
        );
      }
    } finally {
      joinLockRef.current = false;
      setIsJoining(false);
    }
  }, [
    shop,
    selectedServiceIds,
    fee,
    feesEnabled,
    isJoining,
    bookingMode,
    selectedSlotIso,
    multiSummary.requiresPrivateRoom,
    facilities,
    barbers.length,
    qualifiedStylists.length,
    preferredGender,
    customerNotes,
    holidayDates,
    queueLength,
    hasActiveTicket,
    activeTicketNumber,
    activeShopName,
    barberId,
    onJoinedQueueSuccess,
    onClose
  ]);

  const handleDismissCheckoutError = useCallback(() => {
    setCheckoutError(null);
  }, []);

  return {
    services,
    barbers,
    staffServices,
    facilities,
    qualifiedStylists,
    loadingServices,
    selectedServiceIds,
    selectedServiceId: selectedServiceIds[0] ?? null,
    selectedServices,
    multiSummary,
    toggleServiceId,
    setSelectedServiceId: (id: string | null) => {
      setCheckoutError(null);
      setSelectedServiceIds(id ? [id] : []);
    },
    audienceFilter,
    setAudienceFilter,
    preferredGender,
    setPreferredGender,
    bookingMode,
    setBookingMode,
    dateOptions,
    appointmentDate,
    setAppointmentDate,
    appointmentSlots,
    selectedSlotIso,
    setSelectedSlotIso,
    customerNotes,
    setCustomerNotes,
    appointmentSuccessMsg,
    availabilityNotice,
    isJoining,
    catalogError,
    checkoutError,
    clearCheckoutError: handleDismissCheckoutError,
    fee,
    feesEnabled,
    openEvaluation,
    notifyRequested,
    handleNotifyWhenOpen,
    barberId,
    setBarberId: (id: string | null) => {
      setCheckoutError(null);
      setBarberId(id);
    },
    reloadCatalog: loadCatalog,
    handleJoinQueue
  };
}
