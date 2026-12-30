import {
  getApprovedSalonCoverUrl,
  getApprovedSalonLogoUrl,
  type AppointmentService,
  formatCurrencyINR,
  isAppointmentPastDue as checkAppointmentPastDue,
  type QueueEntryWithDetails
} from '@quickcut/shared';

export type HistoryTabKey = 'upcoming' | 'completed' | 'cancelled';

export type HistoryRecordStatus =
  | 'confirmed'
  | 'checked_in'
  | 'waiting'
  | 'called'
  | 'in_service'
  | 'pending'
  | 'completed'
  | 'cancelled'
  | 'no_show'
  | 'expired'
  | 'refund_pending'
  | 'refunded';

export type HistoryStatusTone = 'success' | 'warning' | 'danger' | 'neutral';

export interface HistoryStatusPresentation {
  label: string;
  tone: HistoryStatusTone;
  icon:
    | 'checkmark-circle-outline'
    | 'qr-code-outline'
    | 'time-outline'
    | 'checkmark-done-outline'
    | 'close-circle-outline'
    | 'alert-circle-outline'
    | 'refresh-outline'
    | 'cash-outline';
}

export interface HistoryServiceLine {
  serviceId?: string | null;
  name: string;
  pricePaise: number;
  durationMinutes?: number;
}

export interface HistoryReviewData {
  rating: number;
  comment: string;
}

export interface HistoryQueueSource extends QueueEntryWithDetails {
  shop_reviews?:
    | { rating: number; comment?: string | null }[]
    | { rating: number; comment?: string | null }
    | null;
}

type BookingSalon = {
  name: string;
  address?: string | null;
  timezone?: string | null;
  logo_url?: string | null;
  logo_status?: string | null;
  logo_path?: string | null;
  cover_photo_url?: string | null;
  cover_photo_status?: string | null;
  cover_photo_path?: string | null;
};
function bookingMedia(
  shop: BookingSalon | null | undefined,
  stylist: { name: string; avatar_url?: string | null } | null | undefined
) {
  return {
    shopLogoUrl: getApprovedSalonLogoUrl(shop),
    shopCoverUrl: getApprovedSalonCoverUrl(shop),
    stylistPhoto: stylist?.avatar_url || null
  };
}
export interface HistoryAppointmentSource {
  id: string;
  customer_id: string | null;
  shop_id: string;
  queue_id: string | null;
  selected_stylist_id: string | null;
  preferred_stylist_gender: string | null;
  appointment_date: string;
  appointment_start: string;
  appointment_end: string;
  total_duration_minutes: number;
  total_service_amount_paise: number;
  convenience_fee_paise: number;
  appointment_status: string;
  payment_status: string;
  qr_code_token: string;
  customer_notes: string | null;
  created_at: string;
  shop?: BookingSalon | null;
  barber?: { name: string; display_name?: string | null } | null;
  appointment_services?: AppointmentService[];
}

export interface HistoryPaymentOrderSource {
  id: string;
  shop_id: string;
  service_id: string | null;
  barber_id: string | null;
  amount_paise: number;
  status: string;
  created_at: string;
  checkout_url: string | null;
  expires_at: string;
  appointment_id?: string | null;
  queue_id?: string | null;
  shop?: { name: string; address?: string | null; timezone?: string | null } | null;
  service?: { name: string; avg_minutes?: number | null } | null;
}

export interface UnifiedBookingRecord {
  uniqueKey: string;
  recordId: string;
  source: 'queue' | 'appointment' | 'payment_order';
  tab: HistoryTabKey;
  displayStatus: HistoryRecordStatus;
  shopId: string;
  shopName: string;
  shopLogoUrl?: string | null;
  shopCoverUrl?: string | null;
  stylistPhoto?: string | null;
  shopAddress: string | null;
  shopTimezone: string;
  serviceName: string;
  services: HistoryServiceLine[];
  serviceIds: string[];
  barberId: string | null;
  barberName: string | null;
  ticketNumber: number | null;
  bookingReference: string;
  timestampIso: string;
  appointmentEndIso: string | null;
  sortMs: number;
  durationMinutes: number | null;
  serviceAmountPaise: number | null;
  feePaise: number;
  discountPaise: number;
  totalAmountPaise: number | null;
  checkedInAt: string | null;
  qrCodeToken: string | null;
  qrStatusText: string;
  paymentStatusText: string;
  review: HistoryReviewData | null;
  canRate: boolean;
  canCancelAppointment: boolean;
  canVerifyPayment: boolean;
  canCheckRefund: boolean;
  canResumeCheckout: boolean;
  canCancelPendingOrder: boolean;
  canRetryPayment: boolean;
  checkoutUrl: string | null;
  notes: string | null;
}

export interface HistoryMonthSection {
  title: string;
  data: UnifiedBookingRecord[];
}

const DEFAULT_TIMEZONE = 'Asia/Kolkata';

export function formatHistoryDateTime(
  isoString: string,
  timeZone: string = DEFAULT_TIMEZONE
): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  const tz = timeZone?.trim() || DEFAULT_TIMEZONE;
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: tz,
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    }).format(date);
  } catch {
    return date.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });
  }
}

export function formatHistoryMonthYear(
  isoString: string,
  timeZone: string = DEFAULT_TIMEZONE
): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Recent';
  const tz = timeZone?.trim() || DEFAULT_TIMEZONE;
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: tz,
      month: 'long',
      year: 'numeric'
    }).format(date);
  } catch {
    return date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  }
}

export function getHistoryStatusPresentation(
  status: HistoryRecordStatus
): HistoryStatusPresentation {
  switch (status) {
    case 'confirmed':
      return {
        label: 'Confirmed',
        tone: 'success',
        icon: 'checkmark-circle-outline'
      };
    case 'checked_in':
      return {
        label: 'Checked In',
        tone: 'success',
        icon: 'qr-code-outline'
      };
    case 'waiting':
      return {
        label: 'In Queue',
        tone: 'success',
        icon: 'time-outline'
      };
    case 'called':
      return {
        label: 'Called Next',
        tone: 'success',
        icon: 'checkmark-circle-outline'
      };
    case 'in_service':
      return {
        label: 'In Service',
        tone: 'success',
        icon: 'checkmark-circle-outline'
      };
    case 'pending':
      return {
        label: 'Pending',
        tone: 'warning',
        icon: 'time-outline'
      };
    case 'refund_pending':
      return {
        label: 'Refund Pending',
        tone: 'warning',
        icon: 'refresh-outline'
      };
    case 'completed':
      return {
        label: 'Completed',
        tone: 'success',
        icon: 'checkmark-done-outline'
      };
    case 'cancelled':
      return {
        label: 'Cancelled',
        tone: 'danger',
        icon: 'close-circle-outline'
      };
    case 'no_show':
      return {
        label: 'No Show',
        tone: 'warning',
        icon: 'alert-circle-outline'
      };
    case 'expired':
      return {
        label: 'Expired',
        tone: 'neutral',
        icon: 'time-outline'
      };
    case 'refunded':
      return {
        label: 'Refunded',
        tone: 'neutral',
        icon: 'cash-outline'
      };
  }
}

export function isAppointmentPastDue(
  appt: Pick<
    HistoryAppointmentSource,
    'appointment_date' | 'appointment_start' | 'appointment_end' | 'appointment_status' | 'shop'
  >,
  nowMs: number = Date.now()
): boolean {
  return checkAppointmentPastDue(appt, appt.shop?.timezone || DEFAULT_TIMEZONE, nowMs);
}

export function isVisitEligibleForReview(
  record: Pick<UnifiedBookingRecord, 'source' | 'displayStatus'>
): boolean {
  return record.source === 'queue' && record.displayStatus === 'completed';
}

function extractQueueReview(raw: HistoryQueueSource['shop_reviews']): HistoryReviewData | null {
  if (!raw) return null;
  const item = Array.isArray(raw) ? raw[0] : raw;
  if (!item || typeof item.rating !== 'number' || item.rating < 1 || item.rating > 5) {
    return null;
  }
  return {
    rating: item.rating,
    comment: item.comment?.trim() || ''
  };
}

export function formatPaymentStatusLabel(rawStatus?: string | null, feePaise = 0): string {
  if (!rawStatus) {
    return feePaise > 0 ? 'Convenience fee paid' : 'Pay at salon';
  }
  switch (rawStatus) {
    case 'paid':
    case 'settled':
      return 'Paid';
    case 'pending':
    case 'pending_payment':
      return 'Payment pending';
    case 'free':
    case 'not_required':
      return 'Free booking · Pay service amount at salon';
    case 'refund_pending':
    case 'refunding':
      return 'Refund pending';
    case 'refunded':
      return 'Refunded';
    case 'expired':
      return 'Payment expired';
    default:
      return rawStatus.replaceAll('_', ' ');
  }
}

export function formatRecordCurrency(paise: number | null | undefined): string | null {
  if (paise == null || !Number.isFinite(paise)) return null;
  return formatCurrencyINR(paise);
}

export function normalizeAndClassifyBookings(params: {
  activeQueueEntries?: HistoryQueueSource[];
  queueEntries?: HistoryQueueSource[];
  appointments?: HistoryAppointmentSource[];
  paymentOrders?: HistoryPaymentOrderSource[];
  nowMs?: number;
}): {
  upcoming: UnifiedBookingRecord[];
  completed: UnifiedBookingRecord[];
  cancelled: UnifiedBookingRecord[];
} {
  const {
    activeQueueEntries = [],
    queueEntries = [],
    appointments = [],
    paymentOrders = [],
    nowMs = Date.now()
  } = params;

  const apptByQueueId = new Map<string, HistoryAppointmentSource>();
  const seenApptIds = new Set<string>();
  const uniqueAppointments: HistoryAppointmentSource[] = [];
  for (const appt of appointments) {
    if (!appt?.id || seenApptIds.has(appt.id)) continue;
    seenApptIds.add(appt.id);
    uniqueAppointments.push(appt);
    if (appt.queue_id) {
      apptByQueueId.set(appt.queue_id, appt);
    }
  }

  const upcoming: UnifiedBookingRecord[] = [];
  const completed: UnifiedBookingRecord[] = [];
  const cancelled: UnifiedBookingRecord[] = [];
  const seenQueueIds = new Set<string>();

  const allQueueEntries = [...activeQueueEntries, ...queueEntries];
  for (const entry of allQueueEntries) {
    if (!entry?.id || seenQueueIds.has(entry.id)) continue;
    seenQueueIds.add(entry.id);

    const linkedAppt = apptByQueueId.get(entry.id);
    const shopTz = entry.shop?.timezone || linkedAppt?.shop?.timezone || DEFAULT_TIMEZONE;
    let status: HistoryRecordStatus;
    let tab: HistoryTabKey;
    if (entry.status === 'waiting') {
      status = 'waiting';
      tab = 'upcoming';
    } else if (entry.status === 'called') {
      status = 'called';
      tab = 'upcoming';
    } else if (entry.status === 'in_service') {
      status = 'in_service';
      tab = 'upcoming';
    } else if (entry.status === 'skipped') {
      status = 'pending';
      tab = 'upcoming';
    } else if (entry.status === 'completed') {
      status = 'completed';
      tab = 'completed';
    } else if (entry.status === 'no_show') {
      status = 'no_show';
      tab = 'cancelled';
    } else {
      status = 'cancelled';
      tab = 'cancelled';
    }

    const serviceLines: HistoryServiceLine[] =
      Array.isArray(entry.services_list) && entry.services_list.length > 0
        ? [...entry.services_list]
            .sort((a, b) => a.sequence_number - b.sequence_number)
            .map(s => ({
              serviceId: s.service_id,
              name: s.service_name_snapshot,
              pricePaise: s.price_snapshot_paise,
              durationMinutes: s.duration_snapshot_minutes
            }))
        : linkedAppt?.appointment_services && linkedAppt.appointment_services.length > 0
          ? [...linkedAppt.appointment_services]
              .sort((a, b) => a.sequence_number - b.sequence_number)
              .map(s => ({
                serviceId: s.service_id,
                name: s.service_name_snapshot,
                pricePaise: s.price_snapshot_paise,
                durationMinutes: s.duration_snapshot_minutes
              }))
          : [
              {
                serviceId: entry.service_id,
                name: entry.service?.name || 'Salon Service',
                pricePaise: entry.final_price_paise ?? entry.original_price_paise ?? 0,
                durationMinutes: entry.service?.avg_minutes ?? undefined
              }
            ];

    const serviceNames = serviceLines.map(s => s.name);
    const serviceName =
      serviceNames.length > 1
        ? `${serviceNames[0]} + ${serviceNames.length - 1} more`
        : serviceNames[0] || 'Salon Service';

    const serviceIds = Array.from(
      new Set(serviceLines.map(s => s.serviceId).filter((id): id is string => Boolean(id)))
    );

    const totalDuration = serviceLines.reduce((sum, s) => sum + (s.durationMinutes ?? 0), 0);
    const durationMinutes =
      totalDuration > 0
        ? totalDuration
        : (linkedAppt?.total_duration_minutes ?? entry.service?.avg_minutes ?? null);

    const serviceAmountPaise =
      entry.final_price_paise != null
        ? entry.final_price_paise
        : serviceLines.reduce((sum, s) => sum + s.pricePaise, 0) || null;
    const feePaise = entry.fee_paise ?? 0;
    const discountPaise = entry.discount_paise ?? 0;
    const totalAmountPaise =
      serviceAmountPaise != null ? serviceAmountPaise + feePaise : feePaise > 0 ? feePaise : null;

    const timestampIso = entry.completed_at || entry.created_at;
    const sortMs = Date.parse(entry.created_at) || Date.parse(timestampIso) || 0;
    const review = extractQueueReview(entry.shop_reviews);

    const qrStatusText = entry.checked_in_at
      ? `Verified · ${formatHistoryDateTime(entry.checked_in_at, shopTz)}`
      : tab === 'upcoming'
        ? 'Ready for arrival scan'
        : status === 'completed'
          ? 'Completed at salon'
          : 'Not checked in';

    const record: UnifiedBookingRecord = {
      uniqueKey: `queue:${entry.id}`,
      recordId: entry.id,
      source: 'queue',
      tab,
      displayStatus: status,
      shopId: entry.shop_id,
      ...bookingMedia(entry.shop ?? linkedAppt?.shop, entry.barber ?? linkedAppt?.barber),
      shopName: entry.shop?.name || linkedAppt?.shop?.name || 'Trimmly Salon',
      shopAddress: entry.shop?.address || linkedAppt?.shop?.address || null,
      shopTimezone: shopTz,
      serviceName,
      services: serviceLines,
      serviceIds,
      barberId: entry.barber_id ?? linkedAppt?.selected_stylist_id ?? null,
      barberName:
        entry.barber?.display_name ||
        entry.barber?.name ||
        linkedAppt?.barber?.display_name ||
        linkedAppt?.barber?.name ||
        null,
      ticketNumber: entry.queue_number,
      bookingReference: entry.id.slice(0, 8).toUpperCase(),
      timestampIso,
      appointmentEndIso: null,
      sortMs,
      durationMinutes,
      serviceAmountPaise,
      feePaise,
      discountPaise,
      totalAmountPaise,
      checkedInAt: entry.checked_in_at ?? null,
      qrCodeToken: entry.qr_code_token ?? null,
      qrStatusText,
      paymentStatusText: formatPaymentStatusLabel(entry.payment_status, feePaise),
      review,
      canRate: status === 'completed',
      canCancelAppointment: false,
      canVerifyPayment: false,
      canCheckRefund: false,
      canResumeCheckout: false,
      canCancelPendingOrder: false,
      canRetryPayment: false,
      checkoutUrl: null,
      notes: linkedAppt?.customer_notes ?? null
    };

    if (tab === 'upcoming') {
      upcoming.push(record);
    } else if (tab === 'completed') {
      completed.push(record);
    } else {
      cancelled.push(record);
    }
  }

  for (const appt of uniqueAppointments) {
    // Do not duplicate an appointment already represented by its linked queue entry
    if (appt.queue_id && seenQueueIds.has(appt.queue_id)) {
      continue;
    }

    const shopTz = appt.shop?.timezone || DEFAULT_TIMEZONE;
    const pastDue = isAppointmentPastDue(appt, nowMs);

    let displayStatus: HistoryRecordStatus;
    let tab: HistoryTabKey;

    if (appt.appointment_status === 'completed') {
      displayStatus = 'completed';
      tab = 'completed';
    } else if (
      appt.appointment_status === 'cancelled' ||
      appt.appointment_status === 'rescheduled'
    ) {
      displayStatus = 'cancelled';
      tab = 'cancelled';
    } else if (appt.appointment_status === 'no_show') {
      displayStatus = 'no_show';
      tab = 'cancelled';
    } else if (appt.appointment_status === 'expired' || pastDue) {
      displayStatus = 'expired';
      tab = 'cancelled';
    } else if (appt.appointment_status === 'in_service') {
      displayStatus = 'in_service';
      tab = 'upcoming';
    } else if (appt.appointment_status === 'checked_in') {
      displayStatus = 'checked_in';
      tab = 'upcoming';
    } else if (appt.appointment_status === 'pending_payment') {
      displayStatus = 'pending';
      tab = 'upcoming';
    } else {
      displayStatus = 'confirmed';
      tab = 'upcoming';
    }

    const serviceLines: HistoryServiceLine[] =
      Array.isArray(appt.appointment_services) && appt.appointment_services.length > 0
        ? [...appt.appointment_services]
            .sort((a, b) => a.sequence_number - b.sequence_number)
            .map(s => ({
              serviceId: s.service_id,
              name: s.service_name_snapshot,
              pricePaise: s.price_snapshot_paise,
              durationMinutes: s.duration_snapshot_minutes
            }))
        : [
            {
              name: 'Scheduled Appointment',
              pricePaise: appt.total_service_amount_paise,
              durationMinutes: appt.total_duration_minutes
            }
          ];

    const serviceNames = serviceLines.map(s => s.name);
    const serviceName =
      serviceNames.length > 1
        ? `${serviceNames[0]} + ${serviceNames.length - 1} more`
        : serviceNames[0] || 'Scheduled Appointment';

    const serviceIds = Array.from(
      new Set(serviceLines.map(s => s.serviceId).filter((id): id is string => Boolean(id)))
    );

    const feePaise = appt.convenience_fee_paise ?? 0;
    const serviceAmountPaise = appt.total_service_amount_paise;
    const totalAmountPaise = serviceAmountPaise + feePaise;

    const qrStatusText =
      displayStatus === 'checked_in'
        ? 'Verified · Checked in'
        : tab === 'upcoming'
          ? 'Ready for arrival scan'
          : displayStatus === 'expired'
            ? 'Not scanned (window elapsed)'
            : 'Not checked in';

    const canCancelAppointment =
      tab === 'upcoming' &&
      (appt.appointment_status === 'confirmed' || appt.appointment_status === 'pending_payment');

    const record: UnifiedBookingRecord = {
      uniqueKey: `appt:${appt.id}`,
      recordId: appt.id,
      source: 'appointment',
      tab,
      displayStatus,
      shopId: appt.shop_id,
      ...bookingMedia(appt.shop, appt.barber),
      shopName: appt.shop?.name || 'Trimmly Salon',
      shopAddress: appt.shop?.address || null,
      shopTimezone: shopTz,
      serviceName,
      services: serviceLines,
      serviceIds,
      barberId: appt.selected_stylist_id,
      barberName: appt.barber?.display_name || appt.barber?.name || null,
      ticketNumber: null,
      bookingReference: appt.id.slice(0, 8).toUpperCase(),
      timestampIso: appt.appointment_start,
      appointmentEndIso: appt.appointment_end,
      sortMs: Date.parse(appt.appointment_start) || Date.parse(appt.created_at) || 0,
      durationMinutes: appt.total_duration_minutes,
      serviceAmountPaise,
      feePaise,
      discountPaise: 0,
      totalAmountPaise,
      checkedInAt: null,
      qrCodeToken: appt.qr_code_token || null,
      qrStatusText,
      paymentStatusText: formatPaymentStatusLabel(appt.payment_status, feePaise),
      review: null,
      canRate: false,
      canCancelAppointment,
      canVerifyPayment: false,
      canCheckRefund: false,
      canResumeCheckout: false,
      canCancelPendingOrder: false,
      canRetryPayment: false,
      checkoutUrl: null,
      notes: appt.customer_notes
    };

    if (tab === 'upcoming') {
      upcoming.push(record);
    } else if (tab === 'completed') {
      completed.push(record);
    } else {
      cancelled.push(record);
    }
  }

  const seenOrderIds = new Set<string>();
  for (const order of paymentOrders) {
    if (!order?.id || seenOrderIds.has(order.id)) continue;
    seenOrderIds.add(order.id);

    // Do not duplicate orders that already materialised into a queue entry or appointment
    if (order.queue_id && seenQueueIds.has(order.queue_id)) continue;
    if (order.appointment_id && seenApptIds.has(order.appointment_id)) continue;

    // Only surface actionable/historical non-completed orders not represented elsewhere
    if (order.status === 'paid') continue;

    const shopTz = order.shop?.timezone || DEFAULT_TIMEZONE;
    const isOrderExpired =
      order.status === 'expired' ||
      (order.status === 'pending' && Date.parse(order.expires_at) <= nowMs);
    const isRefundPending = order.status === 'refund_pending' || order.status === 'refunding';
    const isRefunded = order.status === 'refunded';

    let displayStatus: HistoryRecordStatus;
    let tab: HistoryTabKey;
    if (isRefundPending) {
      displayStatus = 'refund_pending';
      tab = 'cancelled';
    } else if (isRefunded) {
      displayStatus = 'refunded';
      tab = 'cancelled';
    } else if (isOrderExpired) {
      displayStatus = 'expired';
      tab = 'cancelled';
    } else {
      displayStatus = 'pending';
      tab = 'upcoming';
    }

    const serviceName = order.service?.name || 'Trimmly Booking Fee';
    const record: UnifiedBookingRecord = {
      uniqueKey: `order:${order.id}`,
      recordId: order.id,
      source: 'payment_order',
      tab,
      displayStatus,
      shopId: order.shop_id,
      shopName: order.shop?.name || 'Trimmly Salon',
      shopAddress: order.shop?.address || null,
      shopTimezone: shopTz,
      serviceName,
      services: [
        {
          serviceId: order.service_id,
          name: serviceName,
          pricePaise: order.amount_paise,
          durationMinutes: order.service?.avg_minutes ?? undefined
        }
      ],
      serviceIds: order.service_id ? [order.service_id] : [],
      barberId: order.barber_id,
      barberName: null,
      ticketNumber: null,
      bookingReference: order.id.slice(0, 8).toUpperCase(),
      timestampIso: order.created_at,
      appointmentEndIso: order.expires_at,
      sortMs: Date.parse(order.created_at) || 0,
      durationMinutes: order.service?.avg_minutes ?? null,
      serviceAmountPaise: null,
      feePaise: order.amount_paise,
      discountPaise: 0,
      totalAmountPaise: order.amount_paise,
      checkedInAt: null,
      qrCodeToken: null,
      qrStatusText: 'Pending payment verification',
      paymentStatusText: formatPaymentStatusLabel(
        isOrderExpired ? 'expired' : order.status,
        order.amount_paise
      ),
      review: null,
      canRate: false,
      canCancelAppointment: false,
      canVerifyPayment: displayStatus === 'pending',
      canCheckRefund: displayStatus === 'refund_pending',
      canResumeCheckout: displayStatus === 'pending' && Boolean(order.checkout_url),
      canCancelPendingOrder: displayStatus === 'pending',
      canRetryPayment: displayStatus === 'expired' && Boolean(order.service_id),
      checkoutUrl: order.checkout_url,
      notes: null
    };

    if (tab === 'upcoming') {
      upcoming.push(record);
    } else {
      cancelled.push(record);
    }
  }

  upcoming.sort((a, b) => a.sortMs - b.sortMs);
  completed.sort((a, b) => b.sortMs - a.sortMs);
  cancelled.sort((a, b) => b.sortMs - a.sortMs);

  return { upcoming, completed, cancelled };
}

export function groupRecordsByMonth(
  records: readonly UnifiedBookingRecord[]
): HistoryMonthSection[] {
  const sections: HistoryMonthSection[] = [];
  const byTitle = new Map<string, UnifiedBookingRecord[]>();

  for (const record of records) {
    const title = formatHistoryMonthYear(record.timestampIso, record.shopTimezone);
    const existing = byTitle.get(title);
    if (existing) {
      existing.push(record);
    } else {
      const bucket = [record];
      byTitle.set(title, bucket);
      sections.push({ title, data: bucket });
    }
  }

  return sections;
}
