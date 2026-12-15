import {
  type Barber,
  formatCurrencyINR,
  formatDurationLabel,
  formatShopTime12h,
  getShopLocalClock,
  type QueueEntryWithDetails
} from '@quickcut/shared';

export type QueueStatusTone = 'success' | 'warning' | 'danger' | 'accent' | 'neutral';

export interface QueueStatusBanner {
  key:
    | 'cancelled'
    | 'no_show'
    | 'completed'
    | 'in_service'
    | 'called'
    | 'skipped'
    | 'verified'
    | 'next'
    | 'approaching'
    | 'waiting';
  label: string;
  message: string;
  tone: QueueStatusTone;
  icon:
    | 'close-circle-outline'
    | 'alert-circle-outline'
    | 'checkmark-done-outline'
    | 'cut-outline'
    | 'notifications-outline'
    | 'checkmark-circle-outline'
    | 'flash-outline'
    | 'time-outline';
}

export type QueueProgressStepState = 'done' | 'active' | 'pending' | 'cancelled';

export interface QueueProgressStep {
  key: 'joined' | 'waiting' | 'checked_in' | 'in_service' | 'completed';
  label: string;
  state: QueueProgressStepState;
}

export interface QueueServiceLineSummary {
  id: string;
  name: string;
  pricePaise: number | null;
  durationMinutes: number | null;
  stylistName: string | null;
  statusKey: string;
  statusLabel: string;
}

export interface QueueBookingSummary {
  assignedBarberName: string;
  serviceCount: number;
  serviceCountLabel: string;
  totalDurationMinutes: number | null;
  totalDurationLabel: string | null;
  serviceSubtotalPaise: number | null;
  feePaise: number;
  totalAmountPaise: number | null;
  totalAmountLabel: string | null;
  hasConvenienceFee: boolean;
  lines: QueueServiceLineSummary[];
}

export type QrPassStatusKind = 'ready' | 'verified' | 'expired' | 'inactive';

export interface QrPassState {
  status: QrPassStatusKind;
  badgeLabel: string;
  description: string;
  verifiedAtText: string | null;
}

const DEFAULT_TIMEZONE = 'Asia/Kolkata';

export function resolveQueueStatusBanner(params: {
  status: QueueEntryWithDetails['status'];
  peopleAhead: number;
  checkedInAt?: string | null;
}): QueueStatusBanner {
  const { status, peopleAhead, checkedInAt } = params;

  if (status === 'cancelled') {
    return {
      key: 'cancelled',
      label: 'Cancelled',
      message: 'Queue cancelled',
      tone: 'danger',
      icon: 'close-circle-outline'
    };
  }

  if (status === 'no_show') {
    return {
      key: 'no_show',
      label: 'No Show',
      message: 'Ticket marked no-show',
      tone: 'warning',
      icon: 'alert-circle-outline'
    };
  }

  if (status === 'completed') {
    return {
      key: 'completed',
      label: 'Completed',
      message: 'Service completed',
      tone: 'success',
      icon: 'checkmark-done-outline'
    };
  }

  if (status === 'in_service') {
    return {
      key: 'in_service',
      label: 'In Service',
      message: 'Service in progress',
      tone: 'accent',
      icon: 'cut-outline'
    };
  }

  if (status === 'called') {
    return {
      key: 'called',
      label: 'Called',
      message: "It's your turn!",
      tone: 'success',
      icon: 'notifications-outline'
    };
  }

  if (status === 'skipped') {
    return {
      key: 'skipped',
      label: 'Skipped',
      message: 'Temporarily skipped — speak with staff',
      tone: 'warning',
      icon: 'alert-circle-outline'
    };
  }

  // Waiting with server-verified QR arrival
  if (checkedInAt) {
    return {
      key: 'verified',
      label: 'Checked In',
      message: 'Checked in successfully',
      tone: 'success',
      icon: 'checkmark-circle-outline'
    };
  }

  if (peopleAhead < 0) {
    return {
      key: 'waiting',
      label: 'Waiting',
      message: 'Waiting for queue update',
      tone: 'warning',
      icon: 'time-outline'
    };
  }

  if (peopleAhead === 0) {
    return {
      key: 'next',
      label: 'Next',
      message: "You're next",
      tone: 'success',
      icon: 'flash-outline'
    };
  }

  if (peopleAhead <= 2) {
    return {
      key: 'approaching',
      label: 'Approaching',
      message: 'Get ready, your turn is approaching',
      tone: 'warning',
      icon: 'time-outline'
    };
  }

  return {
    key: 'waiting',
    label: 'Waiting',
    message: `${peopleAhead} customers ahead`,
    tone: 'warning',
    icon: 'time-outline'
  };
}

export function resolveQueueProgressSteps(params: {
  status: QueueEntryWithDetails['status'];
  checkedInAt?: string | null;
}): QueueProgressStep[] {
  const { status, checkedInAt } = params;
  const isVerified = Boolean(checkedInAt);

  if (status === 'cancelled' || status === 'no_show') {
    return [
      { key: 'joined', label: 'Joined', state: 'done' },
      { key: 'waiting', label: 'Waiting', state: 'cancelled' },
      { key: 'checked_in', label: 'Checked in', state: isVerified ? 'done' : 'pending' },
      { key: 'in_service', label: 'In service', state: 'pending' },
      { key: 'completed', label: 'Completed', state: 'pending' }
    ];
  }

  if (status === 'completed') {
    return [
      { key: 'joined', label: 'Joined', state: 'done' },
      { key: 'waiting', label: 'Waiting', state: 'done' },
      { key: 'checked_in', label: 'Checked in', state: 'done' },
      { key: 'in_service', label: 'In service', state: 'done' },
      { key: 'completed', label: 'Completed', state: 'done' }
    ];
  }

  if (status === 'in_service') {
    return [
      { key: 'joined', label: 'Joined', state: 'done' },
      { key: 'waiting', label: 'Waiting', state: 'done' },
      { key: 'checked_in', label: 'Checked in', state: 'done' },
      { key: 'in_service', label: 'In service', state: 'active' },
      { key: 'completed', label: 'Completed', state: 'pending' }
    ];
  }

  if (isVerified) {
    return [
      { key: 'joined', label: 'Joined', state: 'done' },
      { key: 'waiting', label: 'Waiting', state: 'done' },
      { key: 'checked_in', label: 'Checked in', state: 'done' },
      { key: 'in_service', label: 'In service', state: 'pending' },
      { key: 'completed', label: 'Completed', state: 'pending' }
    ];
  }

  if (status === 'called') {
    return [
      { key: 'joined', label: 'Joined', state: 'done' },
      { key: 'waiting', label: 'Waiting', state: 'done' },
      { key: 'checked_in', label: 'Checked in', state: 'active' },
      { key: 'in_service', label: 'In service', state: 'pending' },
      { key: 'completed', label: 'Completed', state: 'pending' }
    ];
  }

  return [
    { key: 'joined', label: 'Joined', state: 'done' },
    { key: 'waiting', label: 'Waiting', state: 'active' },
    { key: 'checked_in', label: 'Checked in', state: 'pending' },
    { key: 'in_service', label: 'In service', state: 'pending' },
    { key: 'completed', label: 'Completed', state: 'pending' }
  ];
}

export function formatCompactWaitMetric(estimatedMinutes: number): string {
  if (!Number.isFinite(estimatedMinutes) || estimatedMinutes < 0) {
    return '—';
  }
  if (estimatedMinutes < 5) {
    return '< 5 min';
  }
  if (estimatedMinutes < 60) {
    return `${Math.round(estimatedMinutes)} min`;
  }
  const hrs = Math.floor(estimatedMinutes / 60);
  const mins = Math.round(estimatedMinutes % 60);
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

export function formatEstimatedStartTime(
  estimatedMinutes: number,
  nowMs: number = Date.now(),
  timeZone: string = DEFAULT_TIMEZONE
): string | null {
  if (!Number.isFinite(estimatedMinutes) || estimatedMinutes < 0) {
    return null;
  }
  const target = new Date(nowMs + estimatedMinutes * 60_000);
  const tz = timeZone?.trim() || DEFAULT_TIMEZONE;
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: tz,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    }).format(target);
  } catch {
    return target.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
}

function formatServiceStageStatus(rawStatus?: string | null): string {
  switch (rawStatus) {
    case 'in_progress':
      return 'In Progress';
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
    case 'ready':
      return 'Ready';
    default:
      return 'Pending';
  }
}

export function buildQueueServiceSummary(
  entry: QueueEntryWithDetails,
  barbersById: ReadonlyMap<string, Barber> = new Map()
): QueueBookingSummary {
  const defaultBarberName =
    entry.barber?.display_name || entry.barber?.name || 'Any qualified stylist';

  let lines: QueueServiceLineSummary[];

  if (Array.isArray(entry.services_list) && entry.services_list.length > 0) {
    const seenIds = new Set<string>();
    const ordered = [...entry.services_list].sort((a, b) => a.sequence_number - b.sequence_number);
    lines = [];
    for (const item of ordered) {
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      const assignedBarber = item.assigned_stylist_id
        ? barbersById.get(item.assigned_stylist_id)
        : undefined;
      const stylistName =
        assignedBarber?.display_name ||
        assignedBarber?.name ||
        (entry.barber_id && item.assigned_stylist_id === entry.barber_id
          ? defaultBarberName
          : null);

      lines.push({
        id: item.id,
        name: item.service_name_snapshot,
        pricePaise: item.price_snapshot_paise ?? null,
        durationMinutes: item.duration_snapshot_minutes ?? null,
        stylistName,
        statusKey: item.service_status || 'pending',
        statusLabel: formatServiceStageStatus(item.service_status)
      });
    }
  } else {
    const singlePricePaise =
      entry.final_price_paise != null
        ? entry.final_price_paise
        : entry.service?.price != null
          ? Math.round(entry.service.price * 100)
          : null;
    const singleDuration = entry.total_duration_minutes ?? entry.service?.avg_minutes ?? null;
    const inferredStage =
      entry.status === 'completed'
        ? 'completed'
        : entry.status === 'in_service'
          ? 'in_progress'
          : entry.status === 'cancelled'
            ? 'cancelled'
            : 'pending';

    lines = [
      {
        id: entry.service_id || entry.id,
        name: entry.service?.name || 'Salon Service',
        pricePaise: singlePricePaise,
        durationMinutes: singleDuration,
        stylistName: defaultBarberName,
        statusKey: inferredStage,
        statusLabel: formatServiceStageStatus(inferredStage)
      }
    ];
  }

  const serviceCount = lines.length;
  const serviceCountLabel = serviceCount === 1 ? '1 service' : `${serviceCount} services`;

  const summedDuration = lines.reduce((sum, l) => sum + (l.durationMinutes ?? 0), 0);
  const totalDurationMinutes =
    entry.total_duration_minutes && entry.total_duration_minutes > 0
      ? entry.total_duration_minutes
      : summedDuration > 0
        ? summedDuration
        : null;
  const totalDurationLabel = totalDurationMinutes
    ? formatDurationLabel(totalDurationMinutes)
    : null;

  const hasAllPrices = lines.some(l => l.pricePaise != null);
  const summedPrices = lines.reduce((sum, l) => sum + (l.pricePaise ?? 0), 0);
  const serviceSubtotalPaise =
    entry.final_price_paise != null ? entry.final_price_paise : hasAllPrices ? summedPrices : null;

  const feePaise = entry.fee_paise && entry.fee_paise > 0 ? entry.fee_paise : 0;
  const hasConvenienceFee = feePaise > 0;
  const totalAmountPaise =
    serviceSubtotalPaise != null ? serviceSubtotalPaise + feePaise : feePaise > 0 ? feePaise : null;
  const totalAmountLabel = totalAmountPaise != null ? formatCurrencyINR(totalAmountPaise) : null;

  return {
    assignedBarberName: defaultBarberName,
    serviceCount,
    serviceCountLabel,
    totalDurationMinutes,
    totalDurationLabel,
    serviceSubtotalPaise,
    feePaise,
    totalAmountPaise,
    totalAmountLabel,
    hasConvenienceFee,
    lines
  };
}

export function evaluateQrPassState(
  entry: Pick<
    QueueEntryWithDetails,
    'status' | 'checked_in_at' | 'queue_date' | 'created_at' | 'shop'
  >,
  nowMs: number = Date.now()
): QrPassState {
  const tz = entry.shop?.timezone || DEFAULT_TIMEZONE;

  if (entry.checked_in_at) {
    let verifiedAtText: string | null = null;
    const parsed = new Date(entry.checked_in_at);
    if (!Number.isNaN(parsed.getTime())) {
      try {
        verifiedAtText = new Intl.DateTimeFormat('en-IN', {
          timeZone: tz,
          hour: 'numeric',
          minute: '2-digit',
          hour12: true
        }).format(parsed);
      } catch {
        verifiedAtText = parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      }
    }
    return {
      status: 'verified',
      badgeLabel: 'Checked In',
      description: verifiedAtText
        ? `Verified by staff at ${verifiedAtText}`
        : 'Arrival verified by staff',
      verifiedAtText
    };
  }

  if (entry.status === 'completed' || entry.status === 'cancelled' || entry.status === 'no_show') {
    return {
      status: 'inactive',
      badgeLabel: 'Inactive',
      description: 'Check-in pass is no longer active for this ticket.',
      verifiedAtText: null
    };
  }

  const { localDate } = getShopLocalClock(nowMs, tz);
  const ticketDate =
    entry.queue_date || getShopLocalClock(Date.parse(entry.created_at) || nowMs, tz).localDate;
  if (ticketDate && ticketDate < localDate) {
    return {
      status: 'expired',
      badgeLabel: 'QR Expired',
      description: 'This queue pass expired after the previous business day.',
      verifiedAtText: null
    };
  }

  return {
    status: 'ready',
    badgeLabel: 'Ready to Scan',
    description: 'Show this QR code to your barber when you arrive.',
    verifiedAtText: null
  };
}

export function canLeaveQueueEntry(
  entry: Pick<QueueEntryWithDetails, 'status'> | null | undefined
): boolean {
  if (!entry) return false;
  return entry.status === 'waiting' || entry.status === 'called' || entry.status === 'skipped';
}

export function formatShopHoursRange(entry: QueueEntryWithDetails): string | null {
  if (!entry.shop?.opening_time || !entry.shop?.closing_time) return null;
  return `${formatShopTime12h(entry.shop.opening_time)} – ${formatShopTime12h(entry.shop.closing_time)}`;
}
