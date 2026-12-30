/**
 * Trimmly Shared UX Utilities implementing the 5 core design principles:
 *   1. Chunking (phone, Indian currency, IDs, masked bank, dates, durations, distances)
 *   2. Inline Validation (touch-gated, partial-input-safe, dynamic password checklist)
 *   3. Progressive Disclosure helpers
 *   4. Recognition Over Recall (privacy-safe recent searches)
 *   5. Change Blindness Prevention (queue movement & admin diff feedback)
 *
 * Presentation-only: NEVER mutates stored database IDs or integer-paise financial amounts.
 */

import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './validation';

// ============================================================================
// 1. CHUNKING FORMATTERS
// ============================================================================

/**
 * Formats Indian mobile numbers safely during typing or paste.
 * Example: "9876543210" -> "+91 98765 43210"
 */
export function formatPhoneDisplay(raw: string | null | undefined): string {
  if (!raw) return '';
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('91') && digits.length > 10) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }
  digits = digits.slice(0, 10);
  if (digits.length === 0) return '';
  if (digits.length <= 5) return `+91 ${digits}`;
  return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
}

/**
 * Formats numbers using Indian lakh/crore grouping without relying on inconsistent locale ICU.
 * Examples: 1000 -> "1,000", 12500 -> "12,500", 125000 -> "1,25,000", 12500000 -> "1,25,00,000"
 */
export function formatIndianGrouping(integerValue: number): string {
  const safe = Math.trunc(Math.abs(Number.isFinite(integerValue) ? integerValue : 0));
  const str = String(safe);
  if (str.length <= 3) return str;
  const lastThree = str.slice(-3);
  const rest = str.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${rest},${lastThree}`;
}

export function formatCurrencyIndianPaise(
  paise: number,
  options?: { decimals?: 0 | 2; showSign?: boolean }
): string {
  const safe = Number.isFinite(paise) ? Math.round(paise) : 0;
  const neg = safe < 0;
  const abs = Math.abs(safe);
  const rupees = Math.floor(abs / 100);
  const remPaise = abs % 100;
  const decimals = options?.decimals ?? (remPaise === 0 ? 0 : 2);
  const grouped = formatIndianGrouping(rupees);
  const decimalSuffix = decimals === 2 ? `.${String(remPaise).padStart(2, '0')}` : '';
  const sign = neg ? '-' : options?.showSign && safe > 0 ? '+' : '';
  return `${sign}₹${grouped}${decimalSuffix}`;
}

/**
 * Formats a rupee number or numeric string (including PostgreSQL NUMERIC strings like
 * "100.0000000000000000") using Indian lakh/crore grouping and exact decimals (default 2).
 * Safely returns "₹0.00" for NaN, Infinity, null, undefined, or non-numeric strings.
 */
export function formatInrRupees(
  value: number | string | null | undefined,
  options?: { decimals?: 0 | 2; showSign?: boolean }
): string {
  const decimals = options?.decimals ?? 2;
  if (value === null || value === undefined || value === '') {
    return decimals === 2 ? '₹0.00' : '₹0';
  }
  const cleaned = typeof value === 'string' ? value.replace(/,/g, '').trim() : value;
  const num = typeof cleaned === 'number' ? cleaned : Number(cleaned);
  if (!Number.isFinite(num)) {
    return decimals === 2 ? '₹0.00' : '₹0';
  }
  const paise = Math.round(num * 100);
  return formatCurrencyIndianPaise(paise, { decimals, showSign: options?.showSign });
}

const LEGACY_INR_TOKEN_RE = /(?:₹|INR\s+|Rs\.?\s*)(-?\d[\d,]*(?:\.\d+)?)/g;

/**
 * Backward-compatible normalizer for legacy notification messages that contain
 * excessive PostgreSQL NUMERIC decimals (e.g. "₹100.0000000000000000 added to your Trimmly Wallet.").
 * Strictly matches ONLY explicit currency tokens (₹, INR, Rs.) so phone numbers,
 * booking IDs, dates, OTPs, and transaction references are never modified.
 */
export function normalizeCurrencyInMessage(message: string | null | undefined): string {
  if (!message) return '';
  return message.replace(LEGACY_INR_TOKEN_RE, (fullMatch, numericPart: string) => {
    const clean = numericPart.replace(/,/g, '');
    const parsed = Number(clean);
    if (!Number.isFinite(parsed)) return fullMatch;
    return formatInrRupees(parsed, { decimals: 2 });
  });
}

/**
 * Formats permanent Trimmly IDs for presentation without altering underlying DB values.
 */
export function formatTrimlyIdentifier(
  prefix: 'worker' | 'customer' | 'booking' | 'wallet',
  raw: string | null | undefined
): string {
  const clean = (raw ?? '').trim().toUpperCase();
  if (!clean) return '—';
  if (/^TR-(ST|CU|BK|W)-/.test(clean)) return clean;
  const codeMap = { worker: 'ST', customer: 'CU', booking: 'BK', wallet: 'W' } as const;
  const stripped = clean.replace(/[^A-Z0-9]/g, '').slice(0, prefix === 'wallet' ? 8 : 6);
  if (!stripped) return '—';
  return `TR-${codeMap[prefix]}-${stripped}`;
}

/**
 * Masks bank account details strictly to the last 4 digits.
 * Example: "3456" -> "•••• •••• •••• 3456"
 */
export function formatMaskedBankAccount(last4OrRaw: string | null | undefined): string {
  const digits = (last4OrRaw ?? '').replace(/\D/g, '');
  if (digits.length < 4) return 'Not linked';
  return `•••• •••• •••• ${digits.slice(-4)}`;
}

/**
 * Formats timestamps as "Today, 10:30 AM", "Tomorrow, 11:00 AM", or "27 Dec 2026, 10:30 AM".
 */
export function formatFriendlyDateTime(
  isoOrDate: string | number | Date,
  nowMs: number = Date.now(),
  timeZone = 'Asia/Kolkata'
): string {
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return '';

  const dayFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const timeStr = new Intl.DateTimeFormat('en-IN', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  })
    .format(date)
    .replace(/[\u00a0\u202f]/g, ' ')
    .toUpperCase();

  const targetDay = dayFmt.format(date);
  const todayDay = dayFmt.format(new Date(nowMs));
  const tomorrowDay = dayFmt.format(new Date(nowMs + 86_400_000));

  if (targetDay === todayDay) return `Today, ${timeStr}`;
  if (targetDay === tomorrowDay) return `Tomorrow, ${timeStr}`;

  const datePart = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }).format(date);
  return `${datePart}, ${timeStr}`;
}

/**
 * Formats past timestamps relatively for scannable activity feeds and history:
 * "Just now", "5 minutes ago", "2 hours ago", "Yesterday", "Monday, 10:00 AM", or "28 Dec 2026".
 * Future timestamps (> 1 minute ahead) fall back to `formatFriendlyDateTime`.
 */
export function formatRelativeTimestamp(
  isoOrDate: string | number | Date,
  nowMs: number = Date.now(),
  timeZone = 'Asia/Kolkata'
): string {
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return '';

  const diffMs = nowMs - date.getTime();
  if (diffMs < -60_000) {
    return formatFriendlyDateTime(date, nowMs, timeZone);
  }
  if (diffMs < 60_000) {
    return 'Just now';
  }

  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 60) {
    return diffMin === 1 ? '1 minute ago' : `${diffMin} minutes ago`;
  }

  const dayFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const targetDay = dayFmt.format(date);
  const todayDay = dayFmt.format(new Date(nowMs));

  const parseDayMs = (yyyyMmDd: string) => {
    const [y, m, d] = yyyyMmDd.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  const dayDiff = Math.round((parseDayMs(todayDay) - parseDayMs(targetDay)) / 86_400_000);
  const diffHr = Math.floor(diffMs / 3_600_000);

  if (dayDiff === 0 || (dayDiff === 1 && diffHr < 6)) {
    return diffHr === 1 ? '1 hour ago' : `${diffHr} hours ago`;
  }
  if (dayDiff === 1) {
    return 'Yesterday';
  }
  if (dayDiff > 1 && dayDiff < 7) {
    const weekday = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'long'
    }).format(date);
    const timeStr = new Intl.DateTimeFormat('en-IN', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    })
      .format(date)
      .replace(/[\u00a0\u202f]/g, ' ')
      .toUpperCase();
    return `${weekday}, ${timeStr}`;
  }

  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }).format(date);
}

/**
 * Formats service durations cleanly.
 * Examples: 15 -> "15 minutes", 80 -> "1 hr 20 min", 150 -> "2 hrs 30 min"
 */
export function formatFriendlyDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(minutes) ? minutes : 0));
  if (safe < 60) {
    return safe === 1 ? '1 minute' : `${safe} minutes`;
  }
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  const hrLabel = hrs === 1 ? '1 hr' : `${hrs} hrs`;
  if (mins === 0) return hrLabel;
  return `${hrLabel} ${mins} min`;
}

/**
 * Formats distance cleanly: < 1 km as meters ("850 m"), otherwise "1.2 km".
 */
export function formatFriendlyDistance(
  distanceKm: number | null | undefined,
  unit: 'km' | 'mi' = 'km'
): string {
  if (distanceKm == null || !Number.isFinite(distanceKm) || distanceKm < 0) return '';
  if (unit === 'mi') {
    const miles = distanceKm * 0.621371;
    return `${miles.toFixed(miles < 10 ? 1 : 0)} mi`;
  }
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m`;
  }
  return `${distanceKm.toFixed(distanceKm < 10 ? 1 : 1)} km`;
}

// ============================================================================
// 2. INLINE VALIDATION HELPERS
// ============================================================================

export function shouldShowInlineError(params: {
  touched: boolean;
  submitted: boolean;
  error: string | null | undefined;
}): boolean {
  return Boolean(params.error && (params.touched || params.submitted));
}

export interface PasswordPolicyCheck {
  id: string;
  label: string;
  met: boolean;
}

export function evaluatePasswordPolicy(password: string): {
  checks: PasswordPolicyCheck[];
  valid: boolean;
  strengthLabel: 'Too short' | 'Fair' | 'Strong';
} {
  const len = password.length;
  const minOk = len >= PASSWORD_MIN_LENGTH;
  const maxOk = len <= PASSWORD_MAX_LENGTH;
  const hasLetterAndNumber = /[A-Za-z]/.test(password) && /\d/.test(password);
  const hasMixedOrSymbol = len >= 10 && /[A-Z]/.test(password) && /[^A-Za-z0-9]/.test(password);

  const checks: PasswordPolicyCheck[] = [
    {
      id: 'min_len',
      label: `At least ${PASSWORD_MIN_LENGTH} characters`,
      met: minOk
    },
    {
      id: 'max_len',
      label: `At most ${PASSWORD_MAX_LENGTH} characters`,
      met: len > 0 && maxOk
    },
    {
      id: 'mix_tip',
      label: 'Recommended: mix letters and numbers',
      met: hasLetterAndNumber
    }
  ];

  const valid = minOk && maxOk;
  const strengthLabel: 'Too short' | 'Fair' | 'Strong' = !minOk
    ? 'Too short'
    : hasMixedOrSymbol || (len >= 8 && hasLetterAndNumber)
      ? 'Strong'
      : 'Fair';

  return { checks, valid, strengthLabel };
}

export function validateMoneyAmountInline(
  raw: string,
  opts: {
    minPaise?: number;
    maxPaise?: number;
    availablePaise?: number;
    kind?: 'recharge' | 'withdrawal' | 'generic';
  } = {}
): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null; // Allow partial/empty while typing until submit
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return 'Enter a valid amount.';
  }
  const paise = Math.round(Number(trimmed) * 100);
  if (!Number.isFinite(paise) || paise <= 0) {
    return 'Enter an amount greater than ₹0.';
  }
  if (opts.minPaise !== undefined && paise < opts.minPaise) {
    return `Minimum amount is ${formatCurrencyIndianPaise(opts.minPaise)}.`;
  }
  if (opts.maxPaise !== undefined && paise > opts.maxPaise) {
    return `Maximum amount is ${formatCurrencyIndianPaise(opts.maxPaise)}.`;
  }
  if (opts.availablePaise !== undefined && paise > opts.availablePaise) {
    if (opts.kind === 'withdrawal') {
      return `Withdrawal amount exceeds your available balance (${formatCurrencyIndianPaise(opts.availablePaise)}).`;
    }
    return `Insufficient wallet balance. Your available balance is ${formatCurrencyIndianPaise(opts.availablePaise)}.`;
  }
  return null;
}

// ============================================================================
// 4. RECOGNITION OVER RECALL (Privacy-Safe Recent Searches)
// ============================================================================

const UNSAFE_SEARCH_PATTERN = /(\b\d{6}\b|\b\d{12,16}\b|password|otp|cvv|pin\s*[:=])/i;

export function updateRecentSearches(
  existing: readonly string[],
  nextQuery: string,
  maxItems = 8
): string[] {
  const trimmed = nextQuery.trim();
  if (trimmed.length < 2 || trimmed.length > 60) return [...existing];
  // Never store OTPs, card numbers, passwords or sensitive inputs in recent searches
  if (UNSAFE_SEARCH_PATTERN.test(trimmed)) return [...existing];

  const lower = trimmed.toLowerCase();
  const deduped = existing.filter(item => item.trim().toLowerCase() !== lower);
  return [trimmed, ...deduped].slice(0, Math.max(1, maxItems));
}

// ============================================================================
// 5. CHANGE BLINDNESS PREVENTION FEEDBACK COPY
// ============================================================================

export function getQueuePositionChangeMessage(
  previousPosition: number | null | undefined,
  nextPosition: number | null | undefined
): string | null {
  if (nextPosition == null || nextPosition < 0) return null;
  if (nextPosition === 0 || nextPosition === 1) {
    return "You're next. Please be ready.";
  }
  if (previousPosition != null && nextPosition < previousPosition) {
    return "You're moving up!";
  }
  return null;
}

export function formatSettingChangeSummary(
  settingLabel: string,
  previousValue: string,
  nextValue: string
): string {
  return `${settingLabel} updated from ${previousValue} to ${nextValue}.`;
}
