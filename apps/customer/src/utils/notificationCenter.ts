import { type Language, normalizeCurrencyInMessage } from '@quickcut/shared';
import type { IoniconName } from '@quickcut/ui';

export type NotificationFilterKey =
  'all' | 'unread' | 'queue' | 'appointments' | 'payments' | 'wallet' | 'offers' | 'updates';

export type NotificationCategory =
  'queue' | 'appointments' | 'payments' | 'wallet' | 'offers' | 'updates';

export type NotificationActionTarget =
  'live_queue' | 'history' | 'wallet' | 'home' | 'support' | 'favourites' | 'none';

export interface CustomerNotificationRow {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: string;
  read: boolean;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface NotificationFilterTab {
  key: NotificationFilterKey;
  labelEn: string;
  labelTa: string;
}

export const NOTIFICATION_FILTER_TABS: readonly NotificationFilterTab[] = [
  { key: 'all', labelEn: 'All', labelTa: 'அனைத்தும்' },
  { key: 'unread', labelEn: 'Unread', labelTa: 'படிக்காதவை' },
  { key: 'queue', labelEn: 'Queue', labelTa: 'வரிசை' },
  { key: 'appointments', labelEn: 'Appointments', labelTa: 'முன்பதிவுகள்' },
  { key: 'payments', labelEn: 'Payments', labelTa: 'கட்டணங்கள்' },
  { key: 'wallet', labelEn: 'Wallet', labelTa: 'பணப்பை' },
  { key: 'offers', labelEn: 'Offers', labelTa: 'சலுகைகள்' },
  { key: 'updates', labelEn: 'Updates', labelTa: 'அறிவிப்புகள்' }
];

export type NotificationGroupKey = 'today' | 'yesterday' | 'this_week' | 'earlier';

export interface EnrichedNotification extends CustomerNotificationRow {
  category: NotificationCategory;
  icon: IoniconName;
  salonName: string | null;
  actionLabelEn: string | null;
  actionLabelTa: string | null;
  actionTarget: NotificationActionTarget;
  eventKey: string | null;
  groupKey: NotificationGroupKey;
  relativeTime: string;
}

export interface NotificationSection {
  key: NotificationGroupKey;
  title: string;
  data: EnrichedNotification[];
}

export function formatUnreadBadge(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  if (count > 99) return '99+';
  return String(Math.floor(count));
}

export function classifyNotificationCategory(
  rawType: string,
  title: string,
  metadata?: Record<string, unknown> | null
): NotificationCategory {
  const t = (rawType || '').toLowerCase();
  const metaCat = typeof metadata?.category === 'string' ? metadata.category.toLowerCase() : '';
  const combined = `${t} ${metaCat} ${(title || '').toLowerCase()}`;

  if (
    t.includes('wallet') ||
    t.includes('recharge') ||
    t.includes('reward') ||
    t.includes('referral') ||
    t.includes('credit') ||
    metaCat === 'wallet'
  ) {
    return 'wallet';
  }
  if (
    t.includes('payment') ||
    t.includes('refund') ||
    t.includes('fee') ||
    metaCat === 'payments'
  ) {
    return 'payments';
  }
  if (t.includes('appointment') || t.includes('reschedul') || metaCat === 'appointments') {
    return 'appointments';
  }
  if (
    t.includes('queue') ||
    t.includes('turn') ||
    t.includes('check_in') ||
    t.includes('checkin') ||
    metaCat === 'queue'
  ) {
    return 'queue';
  }
  if (
    t.includes('offer') ||
    t.includes('promo') ||
    t.includes('coupon') ||
    t.includes('discount') ||
    t.includes('birthday') ||
    t.includes('favourite') ||
    t.includes('favorite') ||
    metaCat === 'offers'
  ) {
    return 'offers';
  }
  if (combined.includes('wallet')) return 'wallet';
  if (combined.includes('refund') || combined.includes('payment')) return 'payments';
  if (combined.includes('appointment')) return 'appointments';
  if (combined.includes('queue') || combined.includes('turn')) return 'queue';
  return 'updates';
}

export function getCategoryIcon(category: NotificationCategory): IoniconName {
  switch (category) {
    case 'queue':
      return 'ticket-outline';
    case 'appointments':
      return 'calendar-outline';
    case 'payments':
      return 'card-outline';
    case 'wallet':
      return 'wallet-outline';
    case 'offers':
      return 'pricetag-outline';
    case 'updates':
    default:
      return 'notifications-outline';
  }
}

/**
 * Resolves a meaningful event-specific icon & title when backend rows carry generic
 * titles such as "Trimmly" or "QuickCut". Never fabricates amounts or salon details.
 */
export function resolveNotificationPresentation(
  row: Pick<CustomerNotificationRow, 'title' | 'message' | 'type' | 'metadata'>,
  category: NotificationCategory,
  language: Language = 'en'
): { title: string; message: string; icon: IoniconName } {
  const isTa = language === 'ta';
  const isLegacyTopUp =
    row.type === 'wallet_update' &&
    row.title === 'Trimly Wallet Credited' &&
    /^wallet_topup:[0-9a-f-]{36}:captured$/i.test(String(row.metadata?.event_key ?? ''));
  const title = isLegacyTopUp ? 'Trimmly Wallet Credited' : row.title;
  const message = isLegacyTopUp
    ? row.message.replace(/ added to your Trimly Wallet\.$/, ' added to your Trimmly Wallet.')
    : row.message;
  const rawTitle = normalizeCurrencyInMessage((title || '').trim());
  const rawMsg = normalizeCurrencyInMessage((message || '').trim());
  const lowerTitle = rawTitle.toLowerCase();
  const lowerMsg = rawMsg.toLowerCase();
  const lowerType = (row.type || '').toLowerCase();
  const isGenericTitle =
    !rawTitle ||
    lowerTitle === 'trimmly' ||
    lowerTitle === 'trimly' ||
    lowerTitle === 'quickcut' ||
    lowerTitle === 'notification';

  // Specific event detection strictly from real backend fields
  if (
    lowerMsg.includes('refund processed') ||
    lowerMsg.includes('refund completed') ||
    lowerType.includes('refund_completed')
  ) {
    return {
      title: isGenericTitle ? (isTa ? 'பணம் திரும்பப் பெறப்பட்டது' : 'Refund Processed') : rawTitle,
      message:
        rawMsg ||
        (isTa
          ? 'உங்கள் பணம் வெற்றிகரமாகத் திரும்ப வழங்கப்பட்டது.'
          : 'Your refund has been processed successfully.'),
      icon: 'return-up-back-outline'
    };
  }
  if (
    lowerMsg.includes('refund requested') ||
    lowerMsg.includes('refund initiated') ||
    lowerType.includes('refund')
  ) {
    return {
      title: isGenericTitle ? (isTa ? 'பணம் திரும்பக் கோரிக்கை' : 'Refund Requested') : rawTitle,
      message:
        rawMsg ||
        (isTa
          ? 'உங்கள் பணம் திரும்பக் கோரிக்கை பரிசீலனையில் உள்ளது.'
          : 'Your refund request is being processed.'),
      icon: 'return-up-back-outline'
    };
  }
  if (
    lowerMsg.includes('payment received') ||
    lowerMsg.includes('payment successful') ||
    lowerType.includes('payment_success')
  ) {
    return {
      title: isGenericTitle ? (isTa ? 'கட்டணம் வெற்றிகரமானது' : 'Payment Successful') : rawTitle,
      message: rawMsg,
      icon: 'card-outline'
    };
  }
  if (lowerMsg.includes('payment failed') || lowerType.includes('payment_failed')) {
    return {
      title: isGenericTitle ? (isTa ? 'கட்டணம் தோல்வியடைந்தது' : 'Payment Failed') : rawTitle,
      message: rawMsg,
      icon: 'close-circle-outline'
    };
  }
  if (
    lowerMsg.includes('ticket cancelled') ||
    lowerMsg.includes('queue cancelled') ||
    lowerMsg.includes('cancelled') ||
    lowerType.includes('cancel')
  ) {
    return {
      title: isGenericTitle ? (isTa ? 'வரிசை ரத்து செய்யப்பட்டது' : 'Queue Cancelled') : rawTitle,
      message:
        rawMsg ||
        (isTa ? 'உங்கள் வரிசைச் சீட்டு ரத்து செய்யப்பட்டது.' : 'Your queue ticket has been cancelled.'),
      icon: 'close-circle-outline'
    };
  }
  if (
    lowerMsg.includes('service completed') ||
    lowerMsg.includes('completed') ||
    lowerType.includes('completed')
  ) {
    return {
      title: isGenericTitle ? (isTa ? 'சேவை முடிந்தது' : 'Service Completed') : rawTitle,
      message:
        rawMsg || (isTa ? 'உங்கள் சேவை வெற்றிகரமாக முடிந்தது.' : 'Your service has been completed.'),
      icon: 'cut-outline'
    };
  }
  if (
    lowerMsg.includes('queue ticket confirmed') ||
    lowerMsg.includes('joined') ||
    lowerType.includes('queue_join')
  ) {
    return {
      title: isGenericTitle
        ? isTa
          ? 'வரிசைச் சீட்டு உறுதிப்படுத்தப்பட்டது'
          : 'Queue Ticket Confirmed'
        : rawTitle,
      message:
        rawMsg ||
        (isTa
          ? 'சலூன் வரிசையில் வெற்றிகரமாக இணைந்துவிட்டீர்கள்.'
          : 'You have successfully joined the salon queue.'),
      icon: 'ticket-outline'
    };
  }
  if (
    lowerMsg.includes('reward') ||
    lowerMsg.includes('referral') ||
    lowerType.includes('reward') ||
    lowerType.includes('referral')
  ) {
    return {
      title: isGenericTitle ? (isTa ? 'வெகுமதி கிடைத்தது' : 'Reward Received') : rawTitle,
      message:
        rawMsg ||
        (isTa
          ? 'உங்கள் வெகுமதி பணப்பையில் சேர்க்கப்பட்டது.'
          : 'Your reward has been credited to your wallet.'),
      icon: 'gift-outline'
    };
  }
  if (lowerMsg.includes('appointment confirmed') || lowerType.includes('appointment_confirmed')) {
    return {
      title: isGenericTitle
        ? isTa
          ? 'முன்பதிவு உறுதிப்படுத்தப்பட்டது'
          : 'Appointment Confirmed'
        : rawTitle,
      message:
        rawMsg ||
        (isTa ? 'உங்கள் முன்பதிவு உறுதிப்படுத்தப்பட்டது.' : 'Your appointment has been confirmed.'),
      icon: 'calendar-outline'
    };
  }

  return {
    title: isGenericTitle ? getFallbackTitleForCategory(category, isTa) : rawTitle,
    message: rawMsg,
    icon: getCategoryIcon(category)
  };
}

function getFallbackTitleForCategory(category: NotificationCategory, isTa: boolean): string {
  switch (category) {
    case 'queue':
      return isTa ? 'வரிசை அறிவிப்பு' : 'Queue Update';
    case 'appointments':
      return isTa ? 'முன்பதிவு அறிவிப்பு' : 'Appointment Update';
    case 'payments':
      return isTa ? 'கட்டண அறிவிப்பு' : 'Payment Update';
    case 'wallet':
      return isTa ? 'பணப்பை அறிவிப்பு' : 'Wallet Update';
    case 'offers':
      return isTa ? 'சிறப்பு சலுகை' : 'Special Offer';
    case 'updates':
    default:
      return isTa ? 'Trimmly அறிவிப்பு' : 'Trimmly Update';
  }
}

export function getCategoryAction(category: NotificationCategory): {
  target: NotificationActionTarget;
  labelEn: string | null;
  labelTa: string | null;
} {
  switch (category) {
    case 'queue':
      return { target: 'live_queue', labelEn: 'View Queue', labelTa: 'வரிசையைப் பார்' };
    case 'appointments':
      return { target: 'history', labelEn: 'View Appointment', labelTa: 'முன்பதிவைப் பார்' };
    case 'payments':
      return { target: 'history', labelEn: 'View Receipt', labelTa: 'ரசீதைப் பார்' };
    case 'wallet':
      return { target: 'wallet', labelEn: 'View Wallet', labelTa: 'பணப்பையைப் பார்' };
    case 'offers':
      return { target: 'home', labelEn: 'Explore Salons', labelTa: 'சலூன்களைப் பார்' };
    case 'updates':
    default:
      return { target: 'none', labelEn: null, labelTa: null };
  }
}

function startOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function getNotificationGroupKey(
  createdAtIso: string,
  now: Date = new Date()
): NotificationGroupKey {
  const ts = Date.parse(createdAtIso);
  if (Number.isNaN(ts)) return 'earlier';
  const dayStart = startOfLocalDay(new Date(ts));
  const todayStart = startOfLocalDay(now);
  const diffDays = Math.round((todayStart - dayStart) / (24 * 60 * 60 * 1000));
  if (diffDays <= 0) return 'today';
  if (diffDays === 1) return 'yesterday';
  if (diffDays <= 7) return 'this_week';
  return 'earlier';
}

export function getGroupTitle(key: NotificationGroupKey, language: Language): string {
  if (language === 'ta') {
    switch (key) {
      case 'today':
        return 'இன்று';
      case 'yesterday':
        return 'நேற்று';
      case 'this_week':
        return 'இந்த வாரம்';
      case 'earlier':
        return 'முந்தையவை';
    }
  }
  switch (key) {
    case 'today':
      return 'Today';
    case 'yesterday':
      return 'Yesterday';
    case 'this_week':
      return 'This Week';
    case 'earlier':
      return 'Earlier';
  }
}

export function formatRelativeNotificationTime(
  createdAtIso: string,
  language: Language = 'en',
  now: Date = new Date()
): string {
  const ts = Date.parse(createdAtIso);
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((now.getTime() - ts) / 1000));

  if (diffSec < 60) {
    return language === 'ta' ? 'இப்போது' : 'Just now';
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return language === 'ta'
      ? `${diffMin} நிமிடங்களுக்கு முன்`
      : `${diffMin} ${diffMin === 1 ? 'minute' : 'minutes'} ago`;
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24 && startOfLocalDay(new Date(ts)) === startOfLocalDay(now)) {
    return language === 'ta'
      ? `${diffHr} மணி நேரத்திற்கு முன்`
      : `${diffHr} ${diffHr === 1 ? 'hour' : 'hours'} ago`;
  }
  if (getNotificationGroupKey(createdAtIso, now) === 'yesterday') {
    return language === 'ta' ? 'நேற்று' : 'Yesterday';
  }
  try {
    return new Intl.DateTimeFormat(language === 'ta' ? 'ta-IN' : 'en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleDateString('en-IN');
  }
}

/** Deduplicates notifications strictly by event_key (when present) and id, sorted newest first. */
export function deduplicateNotifications(
  rows: readonly CustomerNotificationRow[]
): CustomerNotificationRow[] {
  const seenIds = new Set<string>();
  const seenEventKeys = new Set<string>();
  const sorted = [...rows].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const out: CustomerNotificationRow[] = [];
  for (const row of sorted) {
    if (!row?.id || seenIds.has(row.id)) continue;
    const rawEventKey =
      row.metadata && typeof row.metadata.event_key === 'string'
        ? row.metadata.event_key.trim()
        : '';
    if (rawEventKey) {
      if (seenEventKeys.has(rawEventKey)) continue;
      seenEventKeys.add(rawEventKey);
    }
    seenIds.add(row.id);
    out.push(row);
  }
  return out;
}

export function enrichAndFilterNotifications(params: {
  rows: readonly CustomerNotificationRow[];
  filter: NotificationFilterKey;
  language: Language;
  now?: Date;
}): NotificationSection[] {
  const { rows, filter, language, now = new Date() } = params;
  const deduped = deduplicateNotifications(rows);

  const enriched: EnrichedNotification[] = deduped
    .map(row => {
      const category = classifyNotificationCategory(
        row.type,
        `${row.title} ${row.message}`,
        row.metadata
      );
      const presentation = resolveNotificationPresentation(row, category, language);
      const action = getCategoryAction(category);
      const salonName =
        row.metadata && typeof row.metadata.shop_name === 'string' && row.metadata.shop_name.trim()
          ? row.metadata.shop_name.trim()
          : row.metadata &&
              typeof row.metadata.salon_name === 'string' &&
              row.metadata.salon_name.trim()
            ? row.metadata.salon_name.trim()
            : null;
      const eventKey =
        row.metadata && typeof row.metadata.event_key === 'string' ? row.metadata.event_key : null;

      return {
        ...row,
        title: presentation.title,
        message: presentation.message,
        category,
        icon: presentation.icon,
        salonName,
        actionLabelEn: action.labelEn,
        actionLabelTa: action.labelTa,
        actionTarget: action.target,
        eventKey,
        groupKey: getNotificationGroupKey(row.created_at, now),
        relativeTime: formatRelativeNotificationTime(row.created_at, language, now)
      };
    })
    .filter(item => {
      if (filter === 'all') return true;
      if (filter === 'unread') return !item.read;
      return item.category === filter;
    });

  const order: NotificationGroupKey[] = ['today', 'yesterday', 'this_week', 'earlier'];
  const buckets = new Map<NotificationGroupKey, EnrichedNotification[]>();
  for (const key of order) buckets.set(key, []);
  for (const item of enriched) {
    buckets.get(item.groupKey)?.push(item);
  }

  return order
    .filter(key => (buckets.get(key)?.length ?? 0) > 0)
    .map(key => ({
      key,
      title: getGroupTitle(key, language),
      data: buckets.get(key) ?? []
    }));
}
