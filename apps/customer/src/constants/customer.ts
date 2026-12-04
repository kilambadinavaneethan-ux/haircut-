import type { FilterChipOption, FloatingTabItem } from '@quickcut/ui';

export type CustomerTabKey = 'shops' | 'live_queue' | 'history' | 'profile';

export type ShopFilterKey = 'all' | 'open' | 'short_wait' | 'no_wait';

export type ShopViewMode = 'map' | 'list';

export const NEARBY_RADIUS_KM = 15;

export const LIVE_QUEUE_POLL_INTERVAL_MS = 15_000;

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
  {
    key: 'history',
    label: 'History',
    icon: 'time-outline',
    activeIcon: 'time'
  },
  {
    key: 'profile',
    label: 'Profile',
    icon: 'person-outline',
    activeIcon: 'person'
  }
];

export const SHOP_FILTER_OPTIONS: readonly FilterChipOption<ShopFilterKey>[] = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Open now', icon: 'time-outline' },
  { key: 'short_wait', label: 'Short wait', icon: 'flash-outline' },
  { key: 'no_wait', label: 'No wait', icon: 'checkmark-circle-outline' }
];
