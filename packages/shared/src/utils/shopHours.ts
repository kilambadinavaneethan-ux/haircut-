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
