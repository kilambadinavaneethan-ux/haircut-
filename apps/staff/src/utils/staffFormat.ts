import type { Shop } from '@quickcut/shared';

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

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'QC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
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

function parseTimeToMinutes(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  const parts = timeStr.split(':');
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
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
  const openMins = parseTimeToMinutes(shop.opening_time);
  const closeMins = parseTimeToMinutes(shop.closing_time);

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
