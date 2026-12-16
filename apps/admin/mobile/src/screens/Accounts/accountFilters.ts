import { type Language, type UserRole } from '@quickcut/shared';
import type {
  AccountDateFilter,
  AccountGenderFilter,
  AccountLocationFilter,
  AccountSortOrder,
  AccountStatusFilter
} from '../../services/adminAccountsService';

export interface AccountAdvancedFilters {
  role: 'all' | UserRole;
  gender: AccountGenderFilter;
  status: AccountStatusFilter;
  location: AccountLocationFilter;
  date: AccountDateFilter;
  customDateFrom: string;
  customDateTo: string;
  sort: AccountSortOrder;
}

export const DEFAULT_ACCOUNT_FILTERS: AccountAdvancedFilters = {
  role: 'all',
  gender: 'all',
  status: 'all',
  location: 'all',
  date: 'all',
  customDateFrom: '',
  customDateTo: '',
  sort: 'newest'
};

export function countActiveAccountFilters(filters: Pick<
  AccountAdvancedFilters,
  'gender' | 'status' | 'location' | 'date' | 'sort'
>): number {
  let count = 0;
  if (filters.gender !== 'all') count += 1;
  if (filters.status !== 'all') count += 1;
  if (filters.location !== 'all') count += 1;
  if (filters.date !== 'all') count += 1;
  if (filters.sort !== 'newest') count += 1;
  return count;
}

const ACCOUNTS_TRANSLATIONS: Record<string, { en: string; ta: string }> = {
  accounts: { en: 'Accounts', ta: 'கணக்குகள்' },
  search_placeholder: { en: 'Search accounts...', ta: 'கணக்குகளைத் தேடுங்கள்...' },
  all_accounts: { en: 'All Accounts', ta: 'அனைத்து கணக்குகள்' },
  all_genders: { en: 'All Genders', ta: 'அனைத்து பாலினங்களும்' },
  customers: { en: 'Customers', ta: 'வாடிக்கையாளர்கள்' },
  salon_owners: { en: 'Salon Owners', ta: 'சலூன் உரிமையாளர்கள்' },
  staff: { en: 'Staff', ta: 'பணியாளர்கள்' },
  administrators: { en: 'Administrators', ta: 'நிர்வாகிகள்' },
  filters: { en: 'Filters', ta: 'வடிகட்டிகள்' },
  list_view: { en: 'List View', ta: 'பட்டியல்' },
  map_view: { en: 'Map View', ta: 'வரைபடம்' },
  without_location: { en: 'without location', ta: 'இருப்பிடம் இல்லை' },
  gender: { en: 'GENDER', ta: 'பாலினம்' },
  account_status: { en: 'ACCOUNT STATUS', ta: 'கணக்கு நிலை' },
  location: { en: 'LOCATION', ta: 'இருப்பிடம்' },
  registration_date: { en: 'REGISTRATION DATE', ta: 'பதிவு தேதி' },
  sort_by: { en: 'SORT BY', ta: 'வரிசைப்படுத்து' },
  all: { en: 'All', ta: 'அனைத்தும்' },
  male: { en: 'Male', ta: 'ஆண்' },
  female: { en: 'Female', ta: 'பெண்' },
  unspecified: { en: 'Unspecified', ta: 'குறிப்பிடப்படவில்லை' },
  active: { en: 'Active', ta: 'செயலில்' },
  suspended: { en: 'Suspended', ta: 'நிறுத்தப்பட்டது' },
  deactivated: { en: 'Deactivated', ta: 'செயலற்றது' },
  location_available: { en: 'Location available', ta: 'இருப்பிடம் உள்ளது' },
  location_unavailable: { en: 'Location unavailable', ta: 'இருப்பிடம் இல்லை' },
  all_time: { en: 'All time', ta: 'எல்லா நேரமும்' },
  today: { en: 'Today', ta: 'இன்று' },
  last_7_days: { en: 'Last 7 days', ta: 'கடந்த 7 நாட்கள்' },
  last_30_days: { en: 'Last 30 days', ta: 'கடந்த 30 நாட்கள்' },
  custom_range: { en: 'Custom date range', ta: 'தனிப்பயன் தேதி' },
  newest_first: { en: 'Newest first', ta: 'புதியவை முதலில்' },
  oldest_first: { en: 'Oldest first', ta: 'பழையவை முதலில்' },
  name_az: { en: 'Name A–Z', ta: 'பெயர் A–Z' },
  name_za: { en: 'Name Z–A', ta: 'பெயர் Z–A' },
  reset: { en: 'Reset', ta: 'மீட்டமை' },
  apply_filters: { en: 'Apply Filters', ta: 'பயன்படுத்து' },
  view_details: { en: 'View Details →', ta: 'விவரங்கள் →' },
  no_accounts_found: { en: 'No accounts found', ta: 'கணக்குகள் எதுவும் இல்லை' },
  map_legend: { en: 'Map Legend', ta: 'வரைபட விளக்கம்' },
  select_account: { en: 'Select Account', ta: 'கணக்கைத் தேர்ந்தெடுக்கவும்' }
};

export function tAccounts(key: keyof typeof ACCOUNTS_TRANSLATIONS, lang: Language = 'en'): string {
  const entry = ACCOUNTS_TRANSLATIONS[key];
  if (!entry) return String(key);
  return lang === 'ta' ? entry.ta : entry.en;
}
