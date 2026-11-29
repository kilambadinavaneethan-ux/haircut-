import { QueueEntryWithDetails } from '@quickcut/shared';

export type StatsPeriod = 'today' | '7d' | '30d';

export interface DailyRevenueBar {
  key: string;
  label: string;
  revenue: number;
  count: number;
  isToday: boolean;
}

export interface TopServiceStat {
  id: string;
  name: string;
  count: number;
  revenue: number;
}

export interface DashboardStats {
  waitingNow: number;
  inChairNow: number;
  revenueToday: number;
  servedToday: number;
  periodRevenue: number;
  periodCompletedCount: number;
  averagePerCustomer: number;
  sevenDayBars: DailyRevenueBar[];
  topServices: TopServiceStat[];
}

export function getEntryRevenue(entry: QueueEntryWithDetails): number {
  const price = entry.service?.price || 200;
  return Number(price);
}

export function getLocalMidnightMs(daysAgo = 0): number {
  const now = new Date();
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - daysAgo
  ).getTime();
}

export function getCompletionTimestampMs(entry: QueueEntryWithDetails): number {
  const raw = entry.completed_at || entry.updated_at || entry.created_at;
  const parsed = new Date(raw).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

function getLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeDashboardStats(
  activeEntries: QueueEntryWithDetails[],
  completedEntries30d: QueueEntryWithDetails[],
  period: StatsPeriod
): DashboardStats {
  const waitingNow = activeEntries.filter((q) => q.status === 'waiting').length;
  const inChairNow = activeEntries.filter((q) => q.status === 'in_service').length;

  const todayMidnightMs = getLocalMidnightMs(0);
  const sevenDaysStartMs = getLocalMidnightMs(6);
  const thirtyDaysStartMs = getLocalMidnightMs(29);

  const periodStartMs =
    period === 'today'
      ? todayMidnightMs
      : period === '7d'
      ? sevenDaysStartMs
      : thirtyDaysStartMs;

  let revenueToday = 0;
  let servedToday = 0;
  let periodRevenue = 0;
  let periodCompletedCount = 0;

  const dayBuckets = new Map<string, { revenue: number; count: number }>();
  const serviceBuckets = new Map<string, TopServiceStat>();

  for (const entry of completedEntries30d) {
    const ts = getCompletionTimestampMs(entry);
    const amount = getEntryRevenue(entry);

    if (ts >= todayMidnightMs) {
      servedToday += 1;
      revenueToday += amount;
    }

    if (ts >= sevenDaysStartMs) {
      const key = getLocalDayKey(new Date(ts));
      const existing = dayBuckets.get(key) ?? { revenue: 0, count: 0 };
      dayBuckets.set(key, {
        revenue: existing.revenue + amount,
        count: existing.count + 1
      });
    }

    if (ts >= periodStartMs) {
      periodCompletedCount += 1;
      periodRevenue += amount;

      const svcId = entry.service_id || entry.service?.id || 'unknown-service';
      const svcName = entry.service?.name || 'Haircut Service';
      const prev = serviceBuckets.get(svcId) ?? {
        id: svcId,
        name: svcName,
        count: 0,
        revenue: 0
      };
      serviceBuckets.set(svcId, {
        id: svcId,
        name: svcName,
        count: prev.count + 1,
        revenue: prev.revenue + amount
      });
    }
  }

  const now = new Date();
  const sevenDayBars: DailyRevenueBar[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const dayDate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - offset
    );
    const key = getLocalDayKey(dayDate);
    const stats = dayBuckets.get(key) ?? { revenue: 0, count: 0 };
    const label = dayDate.toLocaleDateString(undefined, { weekday: 'short' });
    sevenDayBars.push({
      key,
      label: label.slice(0, 3),
      revenue: stats.revenue,
      count: stats.count,
      isToday: offset === 0
    });
  }

  const topServices = Array.from(serviceBuckets.values())
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return b.revenue - a.revenue;
    })
    .slice(0, 3);

  const averagePerCustomer =
    periodCompletedCount > 0 ? Math.round(periodRevenue / periodCompletedCount) : 0;

  return {
    waitingNow,
    inChairNow,
    revenueToday,
    servedToday,
    periodRevenue,
    periodCompletedCount,
    averagePerCustomer,
    sevenDayBars,
    topServices
  };
}

/**
 * Generates a 10-character temporary password without ambiguous look-alike
 * characters (excludes 0, O, o, 1, I, l).
 */
export function generateTemporaryPassword(length = 10): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const all = upper + lower + digits;

  const chars: string[] = [
    upper[Math.floor(Math.random() * upper.length)],
    lower[Math.floor(Math.random() * lower.length)],
    digits[Math.floor(Math.random() * digits.length)]
  ];

  while (chars.length < length) {
    chars.push(all[Math.floor(Math.random() * all.length)]);
  }

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

export function formatTimeHHMM(time?: string | null): string {
  if (!time) return '09:00';
  const parts = time.split(':');
  if (parts.length < 2) return '09:00';
  return `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`;
}

export function validateAndFormatTimeHHMMSS(raw: string): string | null {
  const match = raw.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return null;
  const hh = match[1].padStart(2, '0');
  const mm = match[2];
  return `${hh}:${mm}:00`;
}

export function getFirstName(fullName?: string | null): string {
  const trimmed = (fullName || '').trim();
  if (!trimmed) return 'Owner';
  return trimmed.split(/\s+/)[0] || 'Owner';
}
