import type { SalonFilterCategory } from '@quickcut/shared';
import type { FilterChipOption, FloatingTabItem } from '@quickcut/ui';

export type CustomerTabKey = 'home' | 'live_queue' | 'history' | 'profile';

export type ShopFilterKey =
  | 'all'
  | 'favourites'
  | 'fastest'
  | 'nearest'
  | 'price'
  | 'wait'
  | 'open'
  | 'appointments'
  | 'available_barber'
  | 'short_wait'
  | 'no_wait';

export const SALON_CATEGORY_OPTIONS: readonly FilterChipOption<SalonFilterCategory>[] = [
  { key: 'all', label: 'All', icon: 'apps-outline' },
  { key: 'men', label: 'Men', icon: 'cut-outline' },
  { key: 'women', label: 'Women', icon: 'sparkles-outline' },
  { key: 'unisex', label: 'Unisex', icon: 'people-outline' }
];

export type ShopViewMode = 'map' | 'list';

export const NEARBY_RADIUS_KM = 15;

export const LIVE_QUEUE_POLL_INTERVAL_MS = 30_000;
export const DISCOVERY_REFRESH_MS = 60_000;

export interface ManualLocationPreset {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
}

export const MANUAL_LOCATIONS: readonly ManualLocationPreset[] = [
  { id: 'chennai', label: 'Chennai, TN', latitude: 13.0827, longitude: 80.2707 },
  { id: 'coimbatore', label: 'Coimbatore, TN', latitude: 11.0168, longitude: 76.9558 },
  { id: 'madurai', label: 'Madurai, TN', latitude: 9.9252, longitude: 78.1198 },
  { id: 'trichy', label: 'Tiruchirappalli, TN', latitude: 10.7905, longitude: 78.7047 },
  { id: 'salem', label: 'Salem, TN', latitude: 11.6643, longitude: 78.146 },
  { id: 'vellore', label: 'Vellore, TN', latitude: 12.9165, longitude: 79.1325 },
  { id: 'tirunelveli', label: 'Tirunelveli, TN', latitude: 8.7139, longitude: 77.7567 },
  { id: 'bengaluru', label: 'Bengaluru, KA', latitude: 12.9716, longitude: 77.5946 }
];

export const CUSTOMER_TABS: readonly FloatingTabItem<CustomerTabKey>[] = [
  {
    key: 'home',
    label: 'Home',
    icon: 'home-outline',
    activeIcon: 'home'
  },
  {
    key: 'live_queue',
    label: 'My Queue',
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
  { key: 'fastest', label: 'Travel + Wait' },
  { key: 'favourites', label: 'Favourites', icon: 'heart-outline' },
  { key: 'nearest', label: 'Nearby' },
  { key: 'open', label: 'Open Now', icon: 'time-outline' },
  { key: 'appointments', label: 'Appointments', icon: 'calendar-outline' },
  { key: 'available_barber', label: 'Stylist Free', icon: 'cut-outline' },
  { key: 'price', label: 'Lowest Price' },
  { key: 'wait', label: 'Shortest Wait' },
  { key: 'short_wait', label: 'Short Wait', icon: 'flash-outline' },
  { key: 'no_wait', label: 'No Wait', icon: 'checkmark-circle-outline' }
];
