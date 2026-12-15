import {
  Barber,
  CommissionSummaryResult,
  FeeRecord,
  PlatformSettings,
  Profile,
  ShopStaff,
  UserRole
} from '@quickcut/shared';
import type { FloatingTabItem } from '@quickcut/ui';
import { getCurrentMonthYYYYMM } from '../utils/adminUtils';

export type AdminTabKey = 'home' | 'shops' | 'accounts' | 'fees' | 'more';
export type MoreSubScreenKey =
  'menu' | 'fees' | 'categories' | 'staff' | 'audit' | 'tickets' | 'profile';
export type ShopFilterKey = 'all' | 'pending' | 'approved' | 'suspended';
export type AccountRoleFilter = 'all' | UserRole;
export type AuditDateRange = 'all' | 'today' | '7d' | '30d';

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export type AdminBarberItem = Barber & {
  shop?: { name: string; address: string; owner_id: string };
};

export type AdminShopStaffItem = ShopStaff & {
  profile?: Profile;
  shop?: { name: string; address: string };
};

export type FeeRecordWithShop = FeeRecord & {
  shop?: { name: string } | null;
};

export interface ShopDetailStats {
  ownerName: string;
  ownerPhone: string | null;
  servicesTotal: number;
  servicesActive: number;
  staffCount: number;
  completed30d: number;
}

export interface ProvisionedAccountReceipt {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

export interface DashboardMetrics {
  shopsTotal: number;
  shopsApproved: number;
  shopsPending: number;
  shopsSuspended: number;
  shopsMen: number;
  shopsWomen: number;
  shopsUnisex: number;
  shopsUnclassified: number;
  customersCount: number;
  ownersCount: number;
  staffCount: number;
  adminsCount: number;
  inQueueNow: number;
  waitingNow: number;
  inServiceNow: number;
  completedToday: number;
  completed7d: number;
  completed30d: number;
  newSignupsToday: number;
  openTicketsCount: number;
  openDisputesCount: number;
  feesAvailable: boolean;
  feesEnabled: boolean;
  onlineFeesPaise: number;
  walkinFeesPaise: number;
  pendingSettlementPaise: number;
  settledPaise: number;
  dailyCompleted7d: { label: string; count: number }[];
  lastSyncedAt: number;
  currentMonth: string;
}

export interface AdminFeesBundle {
  settings: PlatformSettings;
  history: import('@quickcut/shared').AuditLog[];
  statements: FeeRecordWithShop[];
  summary: CommissionSummaryResult | null;
  error: string | null;
}

export const PAGE_SIZE = 50;

export const EMPTY_METRICS: DashboardMetrics = {
  shopsTotal: 0,
  shopsApproved: 0,
  shopsPending: 0,
  shopsSuspended: 0,
  shopsMen: 0,
  shopsWomen: 0,
  shopsUnisex: 0,
  shopsUnclassified: 0,
  customersCount: 0,
  ownersCount: 0,
  staffCount: 0,
  adminsCount: 0,
  inQueueNow: 0,
  waitingNow: 0,
  inServiceNow: 0,
  completedToday: 0,
  completed7d: 0,
  completed30d: 0,
  newSignupsToday: 0,
  openTicketsCount: 0,
  openDisputesCount: 0,
  feesAvailable: false,
  feesEnabled: false,
  onlineFeesPaise: 0,
  walkinFeesPaise: 0,
  pendingSettlementPaise: 0,
  settledPaise: 0,
  dailyCompleted7d: [],
  lastSyncedAt: 0,
  currentMonth: getCurrentMonthYYYYMM()
};

export const INITIAL_PLATFORM_SETTINGS: PlatformSettings = {
  id: 1,
  commission_type: 'flat',
  commission_value: 0,
  reason: 'Initial default rate',
  updated_by: null,
  updated_by_name: null,
  updated_at: new Date().toISOString()
};

export const ADMIN_TABS: readonly FloatingTabItem<AdminTabKey>[] = [
  { key: 'home', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
  { key: 'shops', label: 'Shops', icon: 'storefront-outline', activeIcon: 'storefront' },
  { key: 'accounts', label: 'Accounts', icon: 'people-outline', activeIcon: 'people' },
  { key: 'fees', label: 'Fees', icon: 'cash-outline', activeIcon: 'cash' },
  { key: 'more', label: 'More', icon: 'grid-outline', activeIcon: 'grid' }
];

export const AUDIT_ACTION_FILTERS: readonly { key: string; label: string }[] = [
  { key: 'all', label: 'All actions' },
  { key: 'PLATFORM_COMMISSION_CHANGED', label: 'Commission' },
  { key: 'SHOP_APPROVED', label: 'Shop approved' },
  { key: 'SHOP_SUSPENDED', label: 'Shop suspended' },
  { key: 'PROFILE_ROLE_UPDATED', label: 'Role changed' },
  { key: 'ACCOUNT_PROVISIONED_BY_ADMIN', label: 'Account created' },
  { key: 'FEE_STATEMENTS_GENERATED', label: 'Statements' },
  { key: 'ADMIN_FEE_ADJUSTMENT', label: 'Fee adjusted' }
];

export const AUDIT_DATE_RANGES: readonly { key: AuditDateRange; label: string }[] = [
  { key: 'all', label: 'All time' },
  { key: 'today', label: 'Today' },
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' }
];
