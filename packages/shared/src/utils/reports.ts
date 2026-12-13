import type { QueueEntryWithDetails } from '../types/models';

export type StatsPeriod = 'today' | '7d' | '30d' | 'annual';

export type TransactionSnapshot = QueueEntryWithDetails & {
  final_price_paise?: number | null;
  refund_paise?: number | null;
  collected_paise?: number | null;
  service_started_at?: string | null;
  fee_paise?: number | null;
};

export function netServicePaise(row: TransactionSnapshot): number | null {
  if (row.final_price_paise == null) return null;
  return Math.max(0, row.final_price_paise - (row.refund_paise ?? 0));
}

export function queuePrice(row: TransactionSnapshot): string {
  if (row.final_price_paise == null) return 'Price unknown';
  const price = row.final_price_paise;
  if (!row.is_walkin) return '₹' + price / 100 + ' at shop';
  if (row.fee_paise == null) return '₹' + price / 100 + ' · fee unknown';
  return (
    '₹' + price / 100 + ' + ₹' + row.fee_paise / 100 + ' fee = ₹' + (price + row.fee_paise) / 100
  );
}

export function calculateProfitAndLoss(
  revenuePaise: number,
  expensesPaise: number
): {
  revenuePaise: number;
  expensesPaise: number;
  netProfitPaise: number;
  marginPercent: number | null;
} {
  const safeRev = Math.max(0, Math.round(revenuePaise));
  const safeExp = Math.max(0, Math.round(expensesPaise));
  const netProfitPaise = safeRev - safeExp;
  const marginPercent = safeRev > 0 ? Math.round((netProfitPaise / safeRev) * 1000) / 10 : null;
  return { revenuePaise: safeRev, expensesPaise: safeExp, netProfitPaise, marginPercent };
}

export function buildCsvWithBom(headers: string[], rows: (string | number | null | undefined)[][]) {
  const escape = (val: string | number | null | undefined) => {
    const raw = val == null ? '' : String(val);
    return /[",\n\r]/.test(raw) ? '"' + raw.replace(/"/g, '""') + '"' : raw;
  };
  const lines = [headers.map(escape).join(','), ...rows.map(r => r.map(escape).join(','))];
  return '\uFEFF' + lines.join('\r\n');
}

export function calculateReport(
  entries: TransactionSnapshot[],
  period: StatsPeriod = '7d',
  timeZone = 'Asia/Kolkata',
  now = Date.now()
) {
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const hour = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' });
  function key(ms: number) {
    const parts = date.formatToParts(ms);
    return ['year', 'month', 'day'].map(type => parts.find(p => p.type === type)?.value).join('-');
  }
  const today = key(now);
  const day = (ago: number) =>
    new Date(Date.parse(today) - ago * 86400000).toISOString().slice(0, 10);
  const length = { today: 1, '7d': 7, '30d': 30, annual: 365 }[period];
  const start = day(length - 1);
  const week = day(6);
  const isAnnual = period === 'annual';
  const buckets = isAnnual
    ? Array.from({ length: 12 }, (_, index) => {
        const [yr, mo] = today.split('-').map(Number);
        const dt = new Date(Date.UTC(yr, mo - 1 - (11 - index), 1));
        return {
          key: dt.toISOString().slice(0, 7),
          count: 0,
          paise: 0
        };
      })
    : Array.from({ length }, (_, index) => ({
        key: day(length - index - 1),
        count: 0,
        paise: 0
      }));
  const services = new Map<string, { id: string; name: string; count: number; paise: number }>();
  const hoursMap: Record<number, number> = Object.fromEntries(
    Array.from({ length: 24 }, (_, i) => [i, 0])
  );
  let servedToday = 0,
    todayCount = 0,
    weeklyCount = 0,
    walkinCount = 0,
    onlineCount = 0,
    cancelledCount = 0,
    noShowCount = 0;
  let wait = 0,
    waitN = 0,
    duration = 0,
    durationN = 0;
  let unknown = 0,
    revenue = 0,
    revenueToday = 0,
    collected = 0;
  for (const entry of entries) {
    const joined = Date.parse(entry.created_at);
    if (joined <= now) {
      const joinedDay = key(joined);
      if (joinedDay === today) todayCount++;
      if (joinedDay >= start) {
        hoursMap[Number(hour.format(joined))]++;
        if (entry.status === 'cancelled') cancelledCount++;
        if (entry.status === 'no_show') noShowCount++;
      }
    }
    if (entry.status !== 'completed' || !entry.completed_at) continue;
    const end = Date.parse(entry.completed_at);
    if (!Number.isFinite(end) || end > now) continue;
    const completed = key(end);
    if (completed >= week) weeklyCount++;
    if (completed < start) continue;
    const began = Date.parse(entry.service_started_at ?? entry.called_at ?? '');
    if (joined <= began && began <= end) {
      wait += began - joined;
      waitN++;
      duration += end - began;
      durationN++;
    }
    if (entry.is_walkin) walkinCount++;
    else onlineCount++;
    const net = netServicePaise(entry);
    if (net === null) unknown++;
    const amount = net ?? 0;
    revenue += amount;
    collected += Math.max(0, (entry.collected_paise ?? 0) - (entry.refund_paise ?? 0));
    if (completed === today) {
      servedToday++;
      revenueToday += amount;
    }
    const bucketKey = isAnnual ? completed.slice(0, 7) : completed;
    const bucket = buckets.find(b => b.key === bucketKey);
    if (bucket) {
      bucket.count++;
      bucket.paise += amount;
    }
    const id = entry.service_id;
    const service = services.get(id) ?? {
      id,
      name: entry.service?.name ?? 'Archived service',
      count: 0,
      paise: 0
    };
    service.count++;
    service.paise += amount;
    services.set(id, service);
  }
  const totalServedCount = walkinCount + onlineCount;
  const priced = totalServedCount - unknown;
  const currentMonthKey = today.slice(0, 7);
  const bars = buckets.map(b => ({
    ...b,
    label: isAnnual ? b.key : b.key.slice(5),
    isToday: isAnnual ? b.key === currentMonthKey : b.key === today,
    revenue: b.paise / 100
  }));
  const daysMap: Record<string, number> = Object.fromEntries(bars.map(b => [b.label, b.count]));
  const peakEntry = Object.entries(hoursMap).sort((a, b) => b[1] - a[1])[0];
  return {
    todayCount,
    weeklyCount,
    totalServedCount,
    walkinCount,
    onlineCount,
    cancelledCount,
    noShowCount,
    avgWaitTime: waitN ? Math.round(wait / waitN / 60000) : null,
    avgServiceTime: durationN ? Math.round(duration / durationN / 60000) : null,
    daysMap,
    hoursMap,
    peakHour: peakEntry && peakEntry[1] > 0 ? Number(peakEntry[0]) : null,
    maxDaily: Math.max(1, ...Object.values(daysMap)),
    maxHourly: Math.max(1, ...Object.values(hoursMap)),
    servedToday,
    revenueToday: revenueToday / 100,
    revenueTodayPaise: revenueToday,
    periodRevenue: revenue / 100,
    periodRevenuePaise: revenue,
    periodCompletedCount: totalServedCount,
    collected: collected / 100,
    collectedPaise: collected,
    unknown,
    averagePerCustomer: priced ? Math.round(revenue / priced) / 100 : null,
    bars,
    topServices: [...services.values()]
      .sort((a, b) => b.count - a.count || b.paise - a.paise)
      .slice(0, 5)
      .map(s => ({ ...s, revenue: s.paise / 100 }))
  };
}
