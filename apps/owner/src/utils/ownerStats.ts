import { QueueEntryWithDetails, ShopStaff } from '@quickcut/shared';

export type OwnerTabKey = 'overview' | 'queue' | 'services' | 'staff' | 'settings';

export type QueueFilterKey = 'all' | 'waiting' | 'in_service';

export type StaffRoleOption = 'barber' | 'senior_barber' | 'manager' | 'receptionist';

export type OwnerStaffMember = ShopStaff & {
  profile?: { full_name: string; phone: string; email?: string } | null;
};

export interface IssuedStaffCredentials {
  name: string;
  email: string;
  password: string;
  role: string;
}

export interface OwnerToastMessage {
  type: 'success' | 'error';
  text: string;
}

export interface OwnerWebStatistics {
  todayCount: number;
  weeklyCount: number;
  totalServedCount: number;
  avgWaitTime: number;
  noShowRate: string;
  noShowCount: number;
  walkinCount: number;
  onlineCount: number;
  daysMap: Record<string, number>;
  maxDaily: number;
  hoursMap: Record<number, number>;
  maxHourly: number;
}

export function calculateOwnerWebStatistics(
  allQueueEntries: QueueEntryWithDetails[]
): OwnerWebStatistics {
  const todayStr = new Date().toDateString();
  const todayEntries = allQueueEntries.filter(
    entry => new Date(entry.created_at).toDateString() === todayStr
  );
  const completedEntries = allQueueEntries.filter(entry => entry.status === 'completed');
  const noShowEntries = allQueueEntries.filter(entry => entry.status === 'no_show');
  const walkinEntries = allQueueEntries.filter(entry => entry.is_walkin);

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  const weeklyEntries = completedEntries.filter(
    entry => new Date(entry.created_at) >= sevenDaysAgo
  );

  let avgWaitTime = 15;
  if (completedEntries.length > 0) {
    const sample = completedEntries.slice(0, 30);
    const totalWait = sample.reduce((acc, curr) => acc + (curr.service?.avg_minutes || 20), 0);
    avgWaitTime = Math.round(totalWait / sample.length);
  }

  const daysMap: Record<string, number> = {};
  for (let i = 6; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    const dayKey = date.toLocaleDateString('en-US', { weekday: 'short' });
    daysMap[dayKey] = 0;
  }

  completedEntries.forEach(entry => {
    const dayKey = new Date(entry.created_at).toLocaleDateString('en-US', { weekday: 'short' });
    if (daysMap[dayKey] !== undefined) {
      daysMap[dayKey] += 1;
    }
  });
  const maxDaily = Math.max(...Object.values(daysMap), 1);

  const hoursMap: Record<number, number> = {
    9: 0,
    10: 0,
    11: 0,
    12: 0,
    13: 0,
    14: 0,
    15: 0,
    16: 0,
    17: 0,
    18: 0,
    19: 0,
    20: 0
  };
  allQueueEntries.forEach(entry => {
    const hour = new Date(entry.created_at).getHours();
    if (hoursMap[hour] !== undefined) {
      hoursMap[hour] += 1;
    }
  });
  const maxHourly = Math.max(...Object.values(hoursMap), 1);

  const noShowRate =
    allQueueEntries.length > 0
      ? ((noShowEntries.length / allQueueEntries.length) * 100).toFixed(1)
      : '0.0';

  return {
    todayCount: todayEntries.length,
    weeklyCount: weeklyEntries.length,
    totalServedCount: completedEntries.length,
    avgWaitTime,
    noShowRate,
    noShowCount: noShowEntries.length,
    walkinCount: walkinEntries.length,
    onlineCount: completedEntries.length - walkinEntries.length,
    daysMap,
    maxDaily,
    hoursMap,
    maxHourly
  };
}

export function formatSwitchCodeDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short'
  });
}
