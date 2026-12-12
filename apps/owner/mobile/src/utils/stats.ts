import { parseAndFormatShopTime, QueueEntryWithDetails } from '@quickcut/shared';

import { calculateReport, StatsPeriod } from '../../../src/utils/report';
export type { StatsPeriod };
export type DashboardStats = ReturnType<typeof computeDashboardStats>;
export function computeDashboardStats(
  activeEntries: QueueEntryWithDetails[],
  completed: QueueEntryWithDetails[],
  period: StatsPeriod,
  timezone?: string
) {
  return {
    ...calculateReport(completed, period, timezone),
    waitingNow: activeEntries.filter(q => q.status === 'waiting').length,
    inChairNow: activeEntries.filter(q => q.status === 'in_service').length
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

export function validateAndFormatTimeHHMMSS(raw: string): string | null {
  return parseAndFormatShopTime(raw);
}

export function getFirstName(fullName?: string | null): string {
  const trimmed = (fullName || '').trim();
  if (!trimmed) return 'Owner';
  return trimmed.split(/\s+/)[0] || 'Owner';
}
