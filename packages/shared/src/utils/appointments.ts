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
  stylistId?: string | null
): boolean {
  return appointments.some(appt => {
    if (
      appt.appointment_status !== 'pending_payment' &&
      appt.appointment_status !== 'confirmed' &&
      appt.appointment_status !== 'checked_in' &&
      appt.appointment_status !== 'in_service'
    ) {
      return false;
    }
    if (stylistId && appt.selected_stylist_id && appt.selected_stylist_id !== stylistId) {
      return false;
    }
    const existingStart = new Date(appt.appointment_start).getTime();
    const existingEnd = new Date(appt.appointment_end).getTime();
    if (!Number.isFinite(existingStart) || !Number.isFinite(existingEnd)) return false;
    return existingStart < candidateEndMs && existingEnd > candidateStartMs;
  });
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
  >;
  localDate: string; // YYYY-MM-DD
  durationMinutes: number;
  holidayDates?: readonly string[];
  existingAppointments?: readonly Pick<
    Appointment,
    'id' | 'selected_stylist_id' | 'appointment_start' | 'appointment_end' | 'appointment_status'
  >[];
  stylistId?: string | null;
  nowMs?: number;
}): AppointmentSlot[] {
  const {
    shop,
    localDate,
    durationMinutes,
    holidayDates = [],
    existingAppointments = [],
    stylistId = null,
    nowMs = Date.now()
  } = params;

  const tz = shop.timezone || 'Asia/Kolkata';
  const safeDuration = Math.max(10, Math.round(durationMinutes || 30));
  const interval = shop.slot_interval_minutes || 30;
  const minPrep = shop.min_prep_minutes ?? 15;

  if (holidayDates.includes(localDate)) return [];

  const [yr, mo, dy] = localDate.split('-').map(Number);
  if (!yr || !mo || !dy) return [];
  // Compute UTC midnight equivalent of IST (+05:30 default) or generic shop date checks
  const dateObj = new Date(Date.UTC(yr, mo - 1, dy, 12, 0, 0));
  const dow = dateObj.getUTCDay();
  if (Array.isArray(shop.weekly_holidays) && shop.weekly_holidays.includes(dow)) {
    return [];
  }

  const openMins = parseShopTimeToMinutes(shop.opening_time) ?? 9 * 60;
  const closeMins = parseShopTimeToMinutes(shop.closing_time) ?? 21 * 60;
  if (closeMins <= openMins) return [];

  const clock = getShopLocalClock(nowMs, tz);
  const minStartForToday =
    clock.localDate === localDate ? clock.minutesSinceMidnight + minPrep : -1;

  // Offset from UTC for Asia/Kolkata (+330m) — generalized via Intl
  const sampleUtc = Date.UTC(yr, mo - 1, dy, 0, 0, 0);
  const sampleClock = getShopLocalClock(sampleUtc, tz);
  const tzOffsetMinutes = sampleClock.minutesSinceMidnight;

  const slots: AppointmentSlot[] = [];
  for (let startMin = openMins; startMin + safeDuration <= closeMins; startMin += interval) {
    if (localDate < clock.localDate) continue;
    if (localDate === clock.localDate && startMin < minStartForToday) continue;

    const startUtcMs = Date.UTC(yr, mo - 1, dy, 0, 0, 0) + (startMin - tzOffsetMinutes) * 60_000;
    const endUtcMs = startUtcMs + safeDuration * 60_000;
    if (startUtcMs <= nowMs) continue;

    const blocked = hasAppointmentOverlap(startUtcMs, endUtcMs, existingAppointments, stylistId);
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
