import type { Appointment, Shop } from '../types/models';
import { getShopLocalClock, parseShopTimeToMinutes } from './shopHours';

export interface AppointmentSlot {
  startIso: string;
  endIso: string;
  label: string;
  period: 'morning' | 'afternoon' | 'evening';
  available: boolean;
  reason?: string;
}

export function hasAppointmentOverlap(
  candidateStartMs: number,
  candidateEndMs: number,
  appointments: readonly Pick<
    Appointment,
    'id' | 'selected_stylist_id' | 'appointment_start' | 'appointment_end' | 'appointment_status'
  >[],
  stylistId?: string | null,
  qualifiedStylistIds?: readonly string[]
): boolean {
  const activeAppts = appointments.filter(appt => {
    return (
      appt.appointment_status === 'pending_payment' ||
      appt.appointment_status === 'confirmed' ||
      appt.appointment_status === 'checked_in' ||
      appt.appointment_status === 'in_service'
    );
  });

  const overlapsStylist = (targetStylistId: string | null) =>
    activeAppts.some(appt => {
      if (
        targetStylistId &&
        appt.selected_stylist_id &&
        appt.selected_stylist_id !== targetStylistId
      ) {
        return false;
      }
      const existingStart = new Date(appt.appointment_start).getTime();
      const existingEnd = new Date(appt.appointment_end).getTime();
      if (!Number.isFinite(existingStart) || !Number.isFinite(existingEnd)) return false;
      return existingStart < candidateEndMs && existingEnd > candidateStartMs;
    });

  if (stylistId) {
    return overlapsStylist(stylistId);
  }

  // When "Any qualified stylist" is chosen, a slot is blocked ONLY if every qualified stylist is busy
  if (qualifiedStylistIds && qualifiedStylistIds.length > 0) {
    return qualifiedStylistIds.every(id => overlapsStylist(id));
  }

  return overlapsStylist(null);
}

function formatSlotTimeLabel(minutesSinceMidnight: number): string {
  const hour24 = Math.floor(minutesSinceMidnight / 60) % 24;
  const mins = minutesSinceMidnight % 60;
  const meridiem = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${String(mins).padStart(2, '0')} ${meridiem}`;
}

function getSlotPeriod(minutesSinceMidnight: number): 'morning' | 'afternoon' | 'evening' {
  if (minutesSinceMidnight < 12 * 60) return 'morning';
  if (minutesSinceMidnight < 17 * 60) return 'afternoon';
  return 'evening';
}

/**
 * Generates timezone-aware appointment time slots for a given local date (`YYYY-MM-DD`).
 * Checks operating hours, holidays, prep buffer, total multi-service duration, and overlaps.
 */
export function generateAppointmentSlots(params: {
  shop: Pick<
    Shop,
    | 'opening_time'
    | 'closing_time'
    | 'timezone'
    | 'weekly_holidays'
    | 'slot_interval_minutes'
    | 'min_prep_minutes'
    | 'advance_booking_days'
  > & { emergency_closed?: boolean | null };
  localDate: string; // YYYY-MM-DD
  durationMinutes: number;
  holidayDates?: readonly string[];
  existingAppointments?: readonly Pick<
    Appointment,
    'id' | 'selected_stylist_id' | 'appointment_start' | 'appointment_end' | 'appointment_status'
  >[];
  stylistId?: string | null;
  qualifiedStylistIds?: readonly string[];
  nowMs?: number;
}): AppointmentSlot[] {
  const {
    shop,
    localDate,
    durationMinutes,
    holidayDates = [],
    existingAppointments = [],
    stylistId = null,
    qualifiedStylistIds,
    nowMs = Date.now()
  } = params;

  const tz = shop.timezone || 'Asia/Kolkata';
  const safeDuration = Math.max(10, Math.round(durationMinutes || 30));
  const interval = shop.slot_interval_minutes || 30;
  const minPrep = shop.min_prep_minutes ?? 15;

  const normalizedHolidaySet = new Set(holidayDates.map(d => String(d).slice(0, 10)));
  if (normalizedHolidaySet.has(localDate)) return [];

  const [yr, mo, dy] = localDate.split('-').map(Number);
  if (!yr || !mo || !dy) return [];
  const dateObj = new Date(Date.UTC(yr, mo - 1, dy, 12, 0, 0));
  const dow = dateObj.getUTCDay();
  if (Array.isArray(shop.weekly_holidays) && shop.weekly_holidays.includes(dow)) {
    return [];
  }

  const clock = getShopLocalClock(nowMs, tz);
  if (localDate < clock.localDate) return [];
  if (shop.emergency_closed && localDate === clock.localDate) return [];

  const openMins = parseShopTimeToMinutes(shop.opening_time) ?? 9 * 60;
  const closeMins = parseShopTimeToMinutes(shop.closing_time) ?? 21 * 60;
  if (closeMins <= openMins) return [];

  const minStartForToday =
    clock.localDate === localDate ? clock.minutesSinceMidnight + minPrep : -1;

  // Offset from UTC for Asia/Kolkata (+330m) — generalized via Intl
  const sampleUtc = Date.UTC(yr, mo - 1, dy, 0, 0, 0);
  const sampleClock = getShopLocalClock(sampleUtc, tz);
  const tzOffsetMinutes = sampleClock.minutesSinceMidnight;

  const slots: AppointmentSlot[] = [];
  for (let startMin = openMins; startMin + safeDuration <= closeMins; startMin += interval) {
    if (localDate === clock.localDate && startMin < minStartForToday) continue;

    const startUtcMs = Date.UTC(yr, mo - 1, dy, 0, 0, 0) + (startMin - tzOffsetMinutes) * 60_000;
    const endUtcMs = startUtcMs + safeDuration * 60_000;
    if (startUtcMs <= nowMs) continue;

    const blocked = hasAppointmentOverlap(
      startUtcMs,
      endUtcMs,
      existingAppointments,
      stylistId,
      qualifiedStylistIds
    );
    slots.push({
      startIso: new Date(startUtcMs).toISOString(),
      endIso: new Date(endUtcMs).toISOString(),
      label: formatSlotTimeLabel(startMin),
      period: getSlotPeriod(startMin),
      available: !blocked,
      reason: blocked ? 'Booked' : undefined
    });
  }

  return slots;
}

export interface EligibleAppointmentDateOption {
  date: string; // YYYY-MM-DD in salon timezone
  label: string;
}

/**
 * Returns ONLY eligible working dates within the salon's advance booking window (strictly
 * without extending the window to replace excluded holidays).
 * Excludes individual `shop_holidays`, `weekly_holidays`, today if `emergency_closed`, past dates,
 * and dates with zero remaining available slots for the requested duration.
 */
export function getEligibleAppointmentDates(params: {
  shop: Pick<
    Shop,
    | 'opening_time'
    | 'closing_time'
    | 'timezone'
    | 'weekly_holidays'
    | 'slot_interval_minutes'
    | 'min_prep_minutes'
    | 'advance_booking_days'
  > & {
    emergency_closed?: boolean | null;
    supports_appointments?: boolean | null;
  };
  holidayDates?: readonly string[];
  durationMinutes: number;
  existingAppointments?: readonly Pick<
    Appointment,
    'id' | 'selected_stylist_id' | 'appointment_start' | 'appointment_end' | 'appointment_status'
  >[];
  stylistId?: string | null;
  qualifiedStylistIds?: readonly string[];
  maxDays?: number;
  nowMs?: number;
}): EligibleAppointmentDateOption[] {
  const {
    shop,
    holidayDates = [],
    durationMinutes,
    existingAppointments = [],
    stylistId = null,
    qualifiedStylistIds,
    nowMs = Date.now()
  } = params;

  if (shop.supports_appointments === false) return [];

  const tz = shop.timezone || 'Asia/Kolkata';
  const windowDays = Math.max(1, Math.min(params.maxDays ?? shop.advance_booking_days ?? 7, 14));
  const todayLocal = getShopLocalClock(nowMs, tz).localDate;
  const [yr, mo, dy] = todayLocal.split('-').map(Number);
  if (!yr || !mo || !dy) return [];

  const out: EligibleAppointmentDateOption[] = [];
  for (let i = 0; i < windowDays; i++) {
    // Anchor at noon UTC of each salon-local calendar day to avoid DST/midnight roll errors
    const utcNoonMs = Date.UTC(yr, mo - 1, dy + i, 12, 0, 0);
    const localDate = new Date(utcNoonMs).toISOString().slice(0, 10);

    const slots = generateAppointmentSlots({
      shop,
      localDate,
      durationMinutes,
      holidayDates,
      existingAppointments,
      stylistId,
      qualifiedStylistIds,
      nowMs
    });

    if (!slots.some(s => s.available)) continue;

    const label =
      i === 0
        ? 'Today'
        : i === 1
          ? 'Tomorrow'
          : new Date(utcNoonMs).toLocaleDateString('en-IN', {
              timeZone: tz,
              weekday: 'short',
              day: 'numeric',
              month: 'short'
            });

    out.push({ date: localDate, label });
  }

  return out;
}

export type AppointmentDueCheckInput = Pick<
  Appointment,
  'appointment_date' | 'appointment_start' | 'appointment_end' | 'appointment_status'
>;

/**
 * Computes the effective check-in/expiration cutoff timestamp (in UTC ms) for an appointment,
 * taking the shop's arrival grace window into account.
 */
export function getAppointmentGraceCutoffMs(
  appt: Pick<AppointmentDueCheckInput, 'appointment_start' | 'appointment_end'>,
  graceMinutes: number = 0
): number {
  const startMs = Date.parse(appt.appointment_start);
  const endMs = Date.parse(appt.appointment_end || appt.appointment_start);
  if (!Number.isFinite(endMs)) return Number.NaN;
  const safeGraceMs = Number.isFinite(graceMinutes) && graceMinutes > 0 ? graceMinutes * 60_000 : 0;
  if (Number.isFinite(startMs) && safeGraceMs > 0) {
    return Math.max(endMs, startMs + safeGraceMs);
  }
  return endMs;
}

/**
 * Returns true if an uncompleted/unchecked-in appointment's scheduled window (and optional grace)
 * has already passed in the shop's timezone.
 * Never marks resolved ('completed', 'cancelled', 'no_show', etc.) or active ('checked_in', 'in_service') rows past-due.
 */
export function isAppointmentPastDue(
  appt: AppointmentDueCheckInput,
  shopTimezone: string = 'Asia/Kolkata',
  nowMs: number = Date.now(),
  graceMinutes: number = 0
): boolean {
  const status = appt.appointment_status;
  if (
    status === 'completed' ||
    status === 'cancelled' ||
    status === 'no_show' ||
    status === 'expired' ||
    status === 'rescheduled'
  ) {
    return false;
  }
  if (status === 'checked_in' || status === 'in_service') {
    return false;
  }

  const cutoffMs = getAppointmentGraceCutoffMs(appt, graceMinutes);
  if (Number.isFinite(cutoffMs) && cutoffMs <= nowMs) {
    return true;
  }

  const { localDate } = getShopLocalClock(nowMs, shopTimezone || 'Asia/Kolkata');
  if (appt.appointment_date && appt.appointment_date < localDate) {
    return true;
  }

  return false;
}

/**
 * Returns true when an unstarted confirmed appointment is past its scheduled start
 * but still within the shop's late arrival grace window.
 */
export function isAppointmentInGraceWindow(
  appt: AppointmentDueCheckInput,
  shopTimezone: string = 'Asia/Kolkata',
  nowMs: number = Date.now(),
  graceMinutes: number = 15
): boolean {
  if (appt.appointment_status !== 'confirmed') return false;
  const startMs = Date.parse(appt.appointment_start);
  if (!Number.isFinite(startMs) || nowMs <= startMs) return false;
  return !isAppointmentPastDue(appt, shopTimezone, nowMs, graceMinutes);
}

/**
 * Separates active shop appointments into:
 * - upcoming: confirmed/checked_in/in_service within valid window
 * - overdue: confirmed/pending_payment whose scheduled window & grace have elapsed
 */
export function splitShopAppointments<T extends AppointmentDueCheckInput>(
  appointments: readonly T[],
  shopTimezone: string = 'Asia/Kolkata',
  nowMs: number = Date.now(),
  graceMinutes: number = 0
): { upcoming: T[]; overdue: T[] } {
  const upcoming: T[] = [];
  const overdue: T[] = [];

  for (const appt of appointments) {
    const status = appt.appointment_status;
    if (status === 'checked_in' || status === 'in_service') {
      upcoming.push(appt);
      continue;
    }
    if (status === 'confirmed' || status === 'pending_payment') {
      if (isAppointmentPastDue(appt, shopTimezone, nowMs, graceMinutes)) {
        overdue.push(appt);
      } else if (status === 'confirmed') {
        upcoming.push(appt);
      }
    }
  }

  const byStartAsc = (a: T, b: T) =>
    (Date.parse(a.appointment_start) || 0) - (Date.parse(b.appointment_start) || 0);

  return {
    upcoming: upcoming.sort(byStartAsc),
    overdue: overdue.sort(byStartAsc)
  };
}

/**
 * Filters shop appointments strictly to active upcoming/in-progress slots (excluding expired past bookings)
 * and sorts nearest start time first.
 */
export function filterUpcomingShopAppointments<T extends AppointmentDueCheckInput>(
  appointments: readonly T[],
  shopTimezone: string = 'Asia/Kolkata',
  nowMs: number = Date.now(),
  graceMinutes: number = 0
): T[] {
  return splitShopAppointments(appointments, shopTimezone, nowMs, graceMinutes).upcoming;
}
