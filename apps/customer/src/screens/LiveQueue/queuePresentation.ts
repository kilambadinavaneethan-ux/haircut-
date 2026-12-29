import {
  getApprovedSalonCoverUrl,
  isAppointmentPastDue,
  type QueueEntryWithDetails,
  type Shop
} from '@quickcut/shared';
import type { CustomerAppointmentItem, QueueSyncState } from '../../services/queueService';
import { resolveQueueStatusBanner, formatEstimatedStartTime } from '../../utils/queueUi';

export const tones = {
  waiting: ['#3D2118', '#684333', '#E7BB68'],
  approaching: ['#4B2A12', '#86521F', '#F3BD5D'],
  next: ['#473115', '#8A6528', '#FFD77A'],
  called: ['#173A2A', '#28553D', '#83D9A0'],
  in_service: ['#272137', '#443653', '#CEB4EF'],
  completed: ['#123628', '#20533C', '#70DCA0'],
  cancelled: ['#3E2222', '#593131', '#EC9393']
} as const;
export type Tone = keyof typeof tones;

export function appointmentPass(item: CustomerAppointmentItem, now: number) {
  return Boolean(
    item.qr_code_token &&
    item.id &&
    item.shop_id &&
    item.appointment_status === 'confirmed' &&
    !isAppointmentPastDue(item, item.shop?.timezone || 'Asia/Kolkata', now)
  );
}

export function ticketDisplay(
  entry: QueueEntryWithDetails,
  ahead: number,
  minutes: number,
  sampledAt: number | null
) {
  const banner = resolveQueueStatusBanner({
    status: entry.status,
    peopleAhead: ahead,
    checkedInAt: entry.checked_in_at
  });
  const key = banner.key;
  const tone: Tone =
    key === 'verified' ? 'called' : key === 'no_show' || key === 'skipped' ? 'cancelled' : key;
  const waiting = entry.status === 'waiting';
  const numeric = waiting && Number.isFinite(minutes) && minutes >= 0 && key !== 'next';
  const start =
    numeric && minutes >= 5 && sampledAt
      ? formatEstimatedStartTime(minutes, sampledAt, entry.shop?.timezone)
      : null;
  const headline = numeric
    ? minutes < 5
      ? '< 5'
      : String(Math.round(minutes))
    : key === 'next'
      ? "You're next!"
      : key === 'called'
        ? entry.checked_in_at
          ? "It's your turn!"
          : 'Ready for check-in'
        : key === 'in_service'
          ? 'In service'
          : banner.label;
  const detail = start
    ? 'Expected start · ' + start
    : numeric
      ? banner.label
      : waiting && key === 'waiting'
        ? 'Estimate unavailable'
        : key === 'next'
          ? 'Please stay close to the salon.'
          : banner.message;
  return { tone, banner, numeric, headline, detail, start };
}

export function combinedSync(customer: QueueSyncState, shop?: QueueSyncState): QueueSyncState {
  for (const state of ['offline', 'reconnecting', 'updating'] as const)
    if (customer === state || shop === state) return state;
  return 'live';
}

// Keep the same gallery restrictions as ShopDetailHeader. Gallery images are not tagged by room.
export function queuePhotos(shop?: Shop | CustomerAppointmentItem['shop']) {
  const cover = getApprovedSalonCoverUrl(shop);
  if (!cover || !shop) return [];
  const root = cover.match(/^https:\/\/[^/]+\/storage\/v1\/object\/public\/salon-covers\//)?.[0];
  if (!root || !('photos' in shop) || !Array.isArray(shop.photos)) return [cover];
  const prefix = root + shop.id + '/';
  const photo = shop.photos.find(
    url =>
      typeof url === 'string' &&
      url.startsWith(prefix) &&
      url !== cover &&
      /^\d+\.(webp|jpg|jpeg|png)$/i.test(url.slice(prefix.length)) &&
      !url.endsWith('/' + shop.pending_cover_photo_path)
  );
  return photo ? [photo, cover] : [cover];
}
export function appointmentTime(item: CustomerAppointmentItem, now: number) {
  const date = new Date(item.appointment_start);
  if (!Number.isFinite(date.getTime()))
    return { day: 'Appointment', time: 'Time unavailable', remaining: '' };
  let timeZone = item.shop?.timezone || 'Asia/Kolkata';
  try {
    new Intl.DateTimeFormat('en', { timeZone });
  } catch {
    timeZone = 'Asia/Kolkata';
  }
  const dayFormat = new Intl.DateTimeFormat('en-IN', {
    timeZone,
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
  const full = dayFormat.format(date);
  const day =
    full === dayFormat.format(now)
      ? 'Today'
      : full === dayFormat.format(now + 86400000)
        ? 'Tomorrow'
        : full;
  const time = date.toLocaleTimeString('en-IN', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });
  const minutes = Math.ceil((date.getTime() - now) / 60000);
  const remaining =
    minutes <= 0 || item.appointment_status === 'in_service'
      ? ''
      : minutes >= 1440
        ? 'In ' + Math.floor(minutes / 1440) + 'd ' + Math.floor((minutes % 1440) / 60) + 'h'
        : minutes >= 60
          ? 'In ' +
            Math.floor(minutes / 60) +
            'h' +
            (minutes % 60 ? ' ' + (minutes % 60) + ' min' : '')
          : 'In ' + minutes + ' min';
  return { day, time, remaining };
}
