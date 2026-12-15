import { parseShopTimeToMinutes, type Shop } from '@quickcut/shared';

export function getTimeOfDayGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function getFirstName(fullName: string): string {
  const trimmed = fullName.trim();
  if (!trimmed) return 'Barber';
  const [first] = trimmed.split(/\s+/);
  return first || 'Barber';
}

export function formatRoleLabel(role: string): string {
  if (!role) return 'Barber';
  return role
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

export function formatShortDate(iso?: string | null): string {
  if (!iso) return 'Not available';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not available';
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

export function validateAndNormalizePhone(raw: string): {
  valid: boolean;
  normalized: string | null;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, normalized: null };
  }

  const compact = trimmed.replace(/[\s()-]/g, '');
  if (/^\+91\d{10}$/.test(compact)) {
    return { valid: true, normalized: `+91 ${compact.slice(3)}` };
  }
  if (/^\d{10}$/.test(compact)) {
    return { valid: true, normalized: compact };
  }

  return {
    valid: false,
    normalized: null,
    error: 'Enter a 10-digit phone number (optional +91 prefix).'
  };
}

function getShopCurrentMinutes(timezone?: string | null): number {
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: timezone || undefined
    });
    const parts = formatter.formatToParts(new Date());
    const h = Number(parts.find(p => p.type === 'hour')?.value ?? '0');
    const m = Number(parts.find(p => p.type === 'minute')?.value ?? '0');
    return (h % 24) * 60 + m;
  } catch {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }
}

export function getShopOperationalStatus(
  shop: Shop,
  isQueuePaused: boolean
): 'open' | 'paused' | 'closed' {
  const openMins = parseShopTimeToMinutes(shop.opening_time);
  const closeMins = parseShopTimeToMinutes(shop.closing_time);

  if (openMins !== null && closeMins !== null) {
    const currentMins = getShopCurrentMinutes(shop.timezone);
    const isOpenNow =
      closeMins >= openMins
        ? currentMins >= openMins && currentMins < closeMins
        : currentMins >= openMins || currentMins < closeMins;

    if (!isOpenNow) {
      return 'closed';
    }
  }

  return isQueuePaused ? 'paused' : 'open';
}

export function formatWaitedDuration(createdAt: string): string {
  const createdMs = new Date(createdAt).getTime();
  if (Number.isNaN(createdMs)) return 'Just joined';
  const mins = Math.max(0, Math.floor((Date.now() - createdMs) / 60000));
  if (mins < 1) return 'Just joined';
  if (mins < 60) return `Waited ${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `Waited ${hrs}h ${rem}m` : `Waited ${hrs}h`;
}

export function getLocalMidnightIso(): string {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
}

export function getLocalWeekStartIso(): string {
  const now = new Date();
  const day = now.getDay();
  const diffToMonday = day === 0 ? 6 : day - 1;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMonday).toISOString();
}

export function getLocalMonthStartIso(): string {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
}

export function formatElapsedMmSs(startedAtIso: string | null | undefined, nowMs: number): string {
  if (!startedAtIso) return '00:00';
  const startMs = new Date(startedAtIso).getTime();
  if (Number.isNaN(startMs)) return '00:00';
  const totalSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function formatCountdownMmSs(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
