/**
 * Parses a "HH:MM" or "HH:MM:SS" string into total minutes since midnight.
 */
export function parseShopTimeToMinutes(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  const parts = timeStr.trim().split(':');
  if (parts.length < 2) return null;
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }
  return hours * 60 + minutes;
}

/**
 * Formats a database TIME string ("09:00:00") into "HH:MM" ("09:00").
 */
export function formatShopTimeHHMM(time?: string | null, fallback = '09:00'): string {
  const mins = parseShopTimeToMinutes(time);
  if (mins === null) return fallback;
  const hh = String(Math.floor(mins / 60)).padStart(2, '0');
  const mm = String(mins % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export type TimePeriod = 'AM' | 'PM';

export interface ShopTime12hParts {
  hour12: number;
  minute: number;
  period: TimePeriod;
}

/**
 * Formats a database TIME string ("09:00:00" or "21:00:00") into "9:00 AM" / "9:00 PM".
 */
export function formatShopTime12h(timeStr?: string | null): string {
  const totalMinutes = parseShopTimeToMinutes(timeStr);
  if (totalMinutes === null) return '--:--';

  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const hours24 = Math.floor(normalized / 60);
  const mins = normalized % 60;
  const period: TimePeriod = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;

  return `${hours12}:${mins.toString().padStart(2, '0')} ${period}`;
}

/**
 * Splits a time string ("09:00:00", "21:30", or "9:30 PM") into 12-hour AM/PM parts.
 */
export function parseShopTime12hParts(
  timeStr?: string | null,
  fallbackHHMMSS = '09:00:00'
): ShopTime12hParts {
  const normalized =
    (timeStr ? parseAndFormatShopTime(timeStr) : null) ||
    parseAndFormatShopTime(fallbackHHMMSS) ||
    '09:00:00';
  const totalMinutes = parseShopTimeToMinutes(normalized) ?? 540;
  const hours24 = Math.floor(totalMinutes / 60) % 24;
  const minute = totalMinutes % 60;
  const period: TimePeriod = hours24 >= 12 ? 'PM' : 'AM';
  const hour12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return { hour12, minute, period };
}

/**
 * Converts 12-hour AM/PM parts into PostgreSQL TIME format ("HH:MM:00").
 */
export function buildShopTimeFrom12h(hour12: number, minute: number, period: TimePeriod): string {
  const clampedHour = Math.max(1, Math.min(12, Math.trunc(hour12)));
  const clampedMin = ((Math.trunc(minute) % 60) + 60) % 60;
  let hours24 = clampedHour % 12;
  if (period === 'PM') {
    hours24 += 12;
  }
  return `${String(hours24).padStart(2, '0')}:${String(clampedMin).padStart(2, '0')}:00`;
}

/**
 * Validates and normalizes user-entered shop time ("09:00", "21:30", or "9:30 PM")
 * into PostgreSQL TIME format ("HH:MM:00"), or returns null if invalid.
 */
export function parseAndFormatShopTime(raw: string): string | null {
  const trimmed = raw.trim();
  const match24 = trimmed.match(/^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/);
  if (match24) {
    const hh = match24[1].padStart(2, '0');
    const mm = match24[2];
    return `${hh}:${mm}:00`;
  }

  const match12 = trimmed.match(/^(1[0-2]|0?[1-9]):([0-5]\d)\s*(am|pm)$/i);
  if (match12) {
    let hours = Number(match12[1]);
    const mm = match12[2];
    const meridiem = match12[3].toLowerCase();
    if (meridiem === 'am') {
      if (hours === 12) hours = 0;
    } else if (hours !== 12) {
      hours += 12;
    }
    return `${String(hours).padStart(2, '0')}:${mm}:00`;
  }

  return null;
}

export interface ShopOpenInput {
  status?: string | null;
  opening_time?: string | null;
  closing_time?: string | null;
  is_queue_paused?: boolean | null;
  emergency_closed?: boolean | null;
  weekly_holidays?: number[] | null;
  timezone?: string | null;
  queue_capacity?: number | null;
}

export interface ShopOpenEvaluation {
  isOpen: boolean;
  withinHours: boolean;
  reason:
    | 'open'
    | 'unapproved'
    | 'emergency_closed'
    | 'paused'
    | 'holiday'
    | 'outside_hours'
    | 'queue_full'
    | 'no_barbers';
  opensLabel: string | null;
  closesLabel: string | null;
  bannerMessage: string | null;
  buttonLabel: string;
}

/**
 * Computes shop-local date string (YYYY-MM-DD), day of week (0=Sun..6=Sat),
 * and minutes since midnight using Intl.DateTimeFormat (defaults to Asia/Kolkata).
 */
export function getShopLocalClock(
  now: Date | number = Date.now(),
  timeZone = 'Asia/Kolkata'
): { localDate: string; dayOfWeek: number; minutesSinceMidnight: number } {
  const dateObj = now instanceof Date ? now : new Date(now);
  let resolvedTz = timeZone?.trim() || 'Asia/Kolkata';

  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: resolvedTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(dateObj);
  } catch {
    resolvedTz = 'Asia/Kolkata';
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: resolvedTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(dateObj);
  }

  const getPart = (t: string) => parts.find(p => p.type === t)?.value ?? '00';
  const year = getPart('year');
  const month = getPart('month');
  const day = getPart('day');
  const hour = Number(getPart('hour')) % 24;
  const minute = Number(getPart('minute'));
  const localDate = `${year}-${month}-${day}`;
  const dayOfWeek = new Date(`${localDate}T12:00:00Z`).getUTCDay();

  return {
    localDate,
    dayOfWeek,
    minutesSinceMidnight: hour * 60 + minute
  };
}

/**
 * Checks whether a timestamp falls within a shop's opening..closing schedule
 * in the shop's configured timezone (defaults to Asia/Kolkata).
 */
export function isWithinShopOperatingHours(
  shop: Pick<ShopOpenInput, 'opening_time' | 'closing_time' | 'timezone'>,
  now: Date | number = Date.now()
): boolean {
  const openMins = parseShopTimeToMinutes(shop.opening_time);
  const closeMins = parseShopTimeToMinutes(shop.closing_time);
  if (openMins === null || closeMins === null || openMins === closeMins) {
    return true;
  }

  // Treat 00:00 .. 23:59 as 24-hour open for all-day schedules.
  if (openMins === 0 && closeMins >= 23 * 60 + 59) {
    return true;
  }

  const { minutesSinceMidnight } = getShopLocalClock(now, shop.timezone || 'Asia/Kolkata');
  if (closeMins > openMins) {
    return minutesSinceMidnight >= openMins && minutesSinceMidnight < closeMins;
  }
  return minutesSinceMidnight >= openMins || minutesSinceMidnight < closeMins;
}

/**
 * Evaluates full customer booking eligibility for a barbershop, producing
 * consistent status messages and next opening labels.
 */
export function evaluateShopBookingAvailability(
  shop: ShopOpenInput,
  options?: {
    now?: Date | number;
    holidayDates?: string[];
    queueLength?: number | null;
    activeBarberCount?: number | null;
    totalBarberCount?: number | null;
  }
): ShopOpenEvaluation {
  const now = options?.now ?? Date.now();
  const tz = shop.timezone || 'Asia/Kolkata';
  const { localDate, dayOfWeek, minutesSinceMidnight } = getShopLocalClock(now, tz);
  const withinHours = isWithinShopOperatingHours(shop, now);
  const opensLabel = shop.opening_time ? formatShopTime12h(shop.opening_time) : null;
  const closesLabel = shop.closing_time ? formatShopTime12h(shop.closing_time) : null;

  if (shop.status && shop.status !== 'approved') {
    return {
      isOpen: false,
      withinHours,
      reason: 'unapproved',
      opensLabel,
      closesLabel,
      bannerMessage: 'This barbershop is not currently accepting online bookings.',
      buttonLabel: 'Shop Unavailable'
    };
  }

  if (shop.emergency_closed) {
    return {
      isOpen: false,
      withinHours,
      reason: 'emergency_closed',
      opensLabel,
      closesLabel,
      bannerMessage: 'Shop is temporarily closed today for an unscheduled closure.',
      buttonLabel: 'Shop Closed'
    };
  }

  const isHolidayToday =
    (Array.isArray(shop.weekly_holidays) && shop.weekly_holidays.includes(dayOfWeek)) ||
    (Array.isArray(options?.holidayDates) && options.holidayDates.includes(localDate));

  if (isHolidayToday) {
    return {
      isOpen: false,
      withinHours,
      reason: 'holiday',
      opensLabel,
      closesLabel,
      bannerMessage: opensLabel
        ? `Shop is closed today for a scheduled holiday. Standard opening time is ${opensLabel}.`
        : 'Shop is closed today for a scheduled holiday.',
      buttonLabel: 'Shop Closed'
    };
  }

  if (!withinHours) {
    const openMins = parseShopTimeToMinutes(shop.opening_time);
    const opensToday = openMins !== null && minutesSinceMidnight < openMins;
    const whenText = opensLabel
      ? opensToday
        ? `Opens at ${opensLabel}`
        : `Opens next at ${opensLabel}`
      : 'Check opening hours';
    return {
      isOpen: false,
      withinHours: false,
      reason: 'outside_hours',
      opensLabel,
      closesLabel,
      bannerMessage: `Shop Closed – ${whenText}.`,
      buttonLabel: 'Shop Closed'
    };
  }

  if (shop.is_queue_paused) {
    return {
      isOpen: false,
      withinHours: true,
      reason: 'paused',
      opensLabel,
      closesLabel,
      bannerMessage:
        'This barbershop has temporarily paused accepting new queue entries. Please check back shortly.',
      buttonLabel: 'Queue Temporarily Paused'
    };
  }

  if (
    typeof shop.queue_capacity === 'number' &&
    shop.queue_capacity > 0 &&
    typeof options?.queueLength === 'number' &&
    options.queueLength >= shop.queue_capacity
  ) {
    return {
      isOpen: false,
      withinHours: true,
      reason: 'queue_full',
      opensLabel,
      closesLabel,
      bannerMessage: `Queue is currently at maximum capacity (${shop.queue_capacity}). Please try again shortly.`,
      buttonLabel: 'Queue Full'
    };
  }

  if (
    typeof options?.totalBarberCount === 'number' &&
    options.totalBarberCount > 0 &&
    typeof options?.activeBarberCount === 'number' &&
    options.activeBarberCount === 0
  ) {
    return {
      isOpen: false,
      withinHours: true,
      reason: 'no_barbers',
      opensLabel,
      closesLabel,
      bannerMessage: 'All barbers at this shop are currently unavailable or on break.',
      buttonLabel: 'No Barbers Available'
    };
  }

  return {
    isOpen: true,
    withinHours: true,
    reason: 'open',
    opensLabel,
    closesLabel,
    bannerMessage: null,
    buttonLabel: 'Join Queue'
  };
}
