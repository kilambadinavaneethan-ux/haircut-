import type { FilterChipOption, FloatingTabItem } from '@quickcut/ui';

export type CustomerTabKey = 'shops' | 'live_queue' | 'history' | 'profile';

export type ShopFilterKey =
  | 'all'
  | 'favourites'
  | 'fastest'
  | 'nearest'
  | 'price'
  | 'wait'
  | 'open'
  | 'short_wait'
  | 'no_wait';

export type ShopViewMode = 'map' | 'list';

export const NEARBY_RADIUS_KM = 15;

export const LIVE_QUEUE_POLL_INTERVAL_MS = 30_000;
export const DISCOVERY_REFRESH_MS = 60_000;

export const CUSTOMER_TABS: readonly FloatingTabItem<CustomerTabKey>[] = [
  {
    key: 'shops',
    label: 'Explore',
    icon: 'compass-outline',
    activeIcon: 'compass'
  },
  {
    key: 'live_queue',
    label: 'Live Queue',
    icon: 'ticket-outline',
    activeIcon: 'ticket'
  },
  { key: 'profile', label: 'Profile', icon: 'person-outline', activeIcon: 'person' },
  {
    key: 'history',
    label: 'History',
    icon: 'time-outline',
    activeIcon: 'time'
  }
];

export const SHOP_FILTER_OPTIONS: readonly FilterChipOption<ShopFilterKey>[] = [
  { key: 'all', label: 'All' },
  { key: 'favourites', label: 'Favourites', icon: 'heart-outline' },
  { key: 'fastest', label: 'Travel + wait' },
  { key: 'nearest', label: 'Nearby' },
  { key: 'price', label: 'Lowest price' },
  { key: 'wait', label: 'Shortest wait' },
  { key: 'open', label: 'Open now', icon: 'time-outline' },
  { key: 'short_wait', label: 'Short wait', icon: 'flash-outline' },
  { key: 'no_wait', label: 'No wait', icon: 'checkmark-circle-outline' }
];
