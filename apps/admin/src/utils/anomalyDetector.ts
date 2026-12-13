import type { Profile, QueueEntry, Shop } from '@quickcut/shared';

export type AdminNavigationTab =
  'overview' | 'shops' | 'accounts' | 'activity' | 'fraud' | 'tickets' | 'settings' | 'logs';

export interface FlaggedAnomaly {
  id: string;
  entry: QueueEntry;
  shopName: string;
  patternType: 'RAPID_COMPLETION' | 'BURST_COMPLETION' | 'INVARIANT_VIOLATION' | 'UNUSUAL_VOLUME';
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  description: string;
  timestamp: string;
}

export interface TimelineEvent {
  id: string;
  type: 'QUEUE_JOIN' | 'SERVICE_COMPLETE' | 'QR_CHECKIN' | 'SHOP_UPDATE';
  title: string;
  description: string;
  timestamp: string;
  shopName: string;
}

export function getWebAccountEmail(profile: Profile): string {
  const withEmail = profile as Profile & { email?: string };
  return withEmail.email || '—';
}

export function detectQueueAnomalies(params: {
  queueEntries: QueueEntry[];
  shops: Shop[];
  dismissedIds: string[];
}): FlaggedAnomaly[] {
  const { queueEntries, shops, dismissedIds } = params;
  const getShop = (shopId: string) => shops.find(item => item.id === shopId);

  const list: FlaggedAnomaly[] = [];
  const completed = queueEntries.filter(e => e.status === 'completed');

  for (const entry of completed) {
    if (entry.checked_in_at && entry.completed_at) {
      const checkIn = new Date(entry.checked_in_at).getTime();
      const complete = new Date(entry.completed_at).getTime();
      const durationSec = Math.round((complete - checkIn) / 1000);

      if (durationSec < 60 && durationSec >= 0) {
        const shop = getShop(entry.shop_id);
        list.push({
          id: `rapid-${entry.id}`,
          entry,
          shopName: shop ? shop.name : 'Unknown Shop',
          patternType: 'RAPID_COMPLETION',
          severity: 'HIGH',
          timestamp: entry.completed_at,
          description: `Haircut completed in ${durationSec}s after check-in. Unrealistic duration indicates ticket inflation or premature completion.`
        });
      }
    }
  }

  const sorted = [...completed].sort(
    (a, b) =>
      new Date(a.completed_at || a.updated_at).getTime() -
      new Date(b.completed_at || b.updated_at).getTime()
  );

  for (let i = 0; i < sorted.length - 1; i++) {
    const cur = sorted[i];
    const next = sorted[i + 1];

    if (cur.shop_id === next.shop_id && cur.completed_at && next.completed_at) {
      const t1 = new Date(cur.completed_at).getTime();
      const t2 = new Date(next.completed_at).getTime();
      const diffSec = Math.round((t2 - t1) / 1000);

      if (diffSec < 45 && diffSec >= 0 && !list.some(a => a.entry.id === next.id)) {
        const shop = getShop(next.shop_id);
        list.push({
          id: `burst-${next.id}`,
          entry: next,
          shopName: shop ? shop.name : 'Unknown Shop',
          patternType: 'BURST_COMPLETION',
          severity: 'HIGH',
          timestamp: next.completed_at,
          description: `Consecutive haircut completed only ${diffSec}s after prior service at the same salon.`
        });
      }
    }
  }

  for (const entry of completed) {
    if (!entry.checked_in_at && entry.is_walkin && !list.some(a => a.entry.id === entry.id)) {
      const shop = getShop(entry.shop_id);
      list.push({
        id: `unverified-${entry.id}`,
        entry,
        shopName: shop ? shop.name : 'Unknown Shop',
        patternType: 'INVARIANT_VIOLATION',
        severity: 'MEDIUM',
        timestamp: entry.completed_at || entry.updated_at,
        description:
          'Walk-in ticket closed as completed without physical QR or PIN check-in confirmation.'
      });
    }
  }

  return list.filter(a => !dismissedIds.includes(a.id));
}
