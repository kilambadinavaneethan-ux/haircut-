import { customerSupabaseStorage } from './supabaseStorage';
import type { ShopViewMode } from '../constants/customer';

export type NearbyRadiusOption = 2 | 5 | 10 | 25;
export type DistanceUnit = 'km' | 'mi';

export interface CustomerSettings {
  queueTurnAlerts: boolean;
  chairReadySound: boolean;
  hapticsEnabled: boolean;
  silentHoursEnabled: boolean;
  autoRefreshLiveQueue: boolean;
  defaultDiscoverView: ShopViewMode;
  nearbyRadiusKm: NearbyRadiusOption;
  distanceUnit: DistanceUnit;
  pushNotificationsEnabled?: boolean;
  notifAppointments?: boolean;
  notifPayments?: boolean;
  notifWallet?: boolean;
  notifRewards?: boolean;
  notifFavourites?: boolean;
  notifOffers?: boolean;
  notifAnnouncements?: boolean;
}

const SETTINGS_STORAGE_KEY = 'quickcut-customer-settings-v1';

export const DEFAULT_CUSTOMER_SETTINGS: CustomerSettings = {
  queueTurnAlerts: true,
  chairReadySound: true,
  hapticsEnabled: true,
  silentHoursEnabled: false,
  autoRefreshLiveQueue: true,
  defaultDiscoverView: 'list',
  nearbyRadiusKm: 10,
  distanceUnit: 'km',
  pushNotificationsEnabled: true,
  notifAppointments: true,
  notifPayments: true,
  notifWallet: true,
  notifRewards: true,
  notifFavourites: true,
  notifOffers: false,
  notifAnnouncements: true
};

function normalizeRadius(raw: unknown): NearbyRadiusOption {
  if (raw === 2 || raw === 5 || raw === 10 || raw === 25) return raw;
  if (raw === 15) return 10;
  if (raw === 30) return 25;
  return DEFAULT_CUSTOMER_SETTINGS.nearbyRadiusKm;
}

function normalizeSettings(raw: unknown): CustomerSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_CUSTOMER_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    queueTurnAlerts:
      typeof obj.queueTurnAlerts === 'boolean'
        ? obj.queueTurnAlerts
        : DEFAULT_CUSTOMER_SETTINGS.queueTurnAlerts,
    chairReadySound:
      typeof obj.chairReadySound === 'boolean'
        ? obj.chairReadySound
        : DEFAULT_CUSTOMER_SETTINGS.chairReadySound,
    hapticsEnabled:
      typeof obj.hapticsEnabled === 'boolean'
        ? obj.hapticsEnabled
        : DEFAULT_CUSTOMER_SETTINGS.hapticsEnabled,
    silentHoursEnabled:
      typeof obj.silentHoursEnabled === 'boolean'
        ? obj.silentHoursEnabled
        : DEFAULT_CUSTOMER_SETTINGS.silentHoursEnabled,
    autoRefreshLiveQueue:
      typeof obj.autoRefreshLiveQueue === 'boolean'
        ? obj.autoRefreshLiveQueue
        : DEFAULT_CUSTOMER_SETTINGS.autoRefreshLiveQueue,
    defaultDiscoverView:
      obj.defaultDiscoverView === 'map' || obj.defaultDiscoverView === 'list'
        ? obj.defaultDiscoverView
        : DEFAULT_CUSTOMER_SETTINGS.defaultDiscoverView,
    nearbyRadiusKm: normalizeRadius(obj.nearbyRadiusKm),
    distanceUnit: obj.distanceUnit === 'mi' ? 'mi' : 'km',
    pushNotificationsEnabled:
      typeof obj.pushNotificationsEnabled === 'boolean' ? obj.pushNotificationsEnabled : true,
    notifAppointments:
      typeof obj.notifAppointments === 'boolean' ? obj.notifAppointments : true,
    notifPayments: typeof obj.notifPayments === 'boolean' ? obj.notifPayments : true,
    notifWallet: typeof obj.notifWallet === 'boolean' ? obj.notifWallet : true,
    notifRewards: typeof obj.notifRewards === 'boolean' ? obj.notifRewards : true,
    notifFavourites: typeof obj.notifFavourites === 'boolean' ? obj.notifFavourites : true,
    notifOffers: typeof obj.notifOffers === 'boolean' ? obj.notifOffers : false,
    notifAnnouncements:
      typeof obj.notifAnnouncements === 'boolean' ? obj.notifAnnouncements : true
  };
}

// Map defaults differ from the legacy Home default when settings have never been saved.
export async function savedMapRadius(): Promise<number | null> {
  try {
    const value = await customerSupabaseStorage.getItem(SETTINGS_STORAGE_KEY);
    const radius = value && JSON.parse(value)?.nearbyRadiusKm;
    return typeof radius === 'number' ? normalizeRadius(radius) : null;
  } catch {
    return null;
  }
}

export async function loadCustomerSettings(): Promise<CustomerSettings> {
  try {
    const serialized = await customerSupabaseStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!serialized) return { ...DEFAULT_CUSTOMER_SETTINGS };
    return normalizeSettings(JSON.parse(serialized));
  } catch {
    return { ...DEFAULT_CUSTOMER_SETTINGS };
  }
}

export async function saveCustomerSettings(settings: CustomerSettings): Promise<void> {
  try {
    await customerSupabaseStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Non-fatal: in-memory settings still apply for the current session
  }
}

export async function resetCustomerSettings(): Promise<CustomerSettings> {
  const defaults = { ...DEFAULT_CUSTOMER_SETTINGS };
  await saveCustomerSettings(defaults);
  return defaults;
}
