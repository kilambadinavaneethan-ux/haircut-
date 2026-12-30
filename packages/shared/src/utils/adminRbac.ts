import type { Language } from './language';

export type AdminSubrole =
  | 'super_admin'
  | 'operations_admin'
  | 'finance_admin'
  | 'support_admin'
  | 'account_admin'
  | 'analytics_admin'
  | 'review_admin'
  | 'read_only_analyst';

export const ADMIN_SUBROLES: readonly AdminSubrole[] = [
  'super_admin',
  'operations_admin',
  'finance_admin',
  'support_admin',
  'account_admin',
  'analytics_admin',
  'review_admin',
  'read_only_analyst'
];

export type AdminPermission =
  | 'shops.view'
  | 'shops.approve'
  | 'shops.suspend'
  | 'queues.manage'
  | 'accounts.view'
  | 'accounts.create'
  | 'accounts.suspend'
  | 'admins.manage'
  | 'payments.view'
  | 'settlements.verify'
  | 'refunds.process'
  | 'fees.configure'
  | 'support.manage'
  | 'analytics.view'
  | 'locations.view'
  | 'audit.view'
  | 'platform.manage'
  | 'trust.view'
  | 'reviews.moderate'
  | 'rewards.configure'
  | 'rewards.adjust'
  | 'scoring.configure'
  | 'fraud.manage'
  | 'workforce.view'
  | 'workforce.configure'
  | 'workforce.analytics'
  | 'health.view'
  | 'health.manage_incidents'
  | 'health.configure'
  | 'health.maintenance'
  | 'webhooks.view'
  | 'webhooks.retry'
  | 'webhooks.reconcile'
  | 'webhooks.configure'
  | 'legal.view'
  | 'legal.manage'
  | 'legal.publish'
  | 'privacy.manage'
  | 'grievances.manage';

export const ADMIN_ROLE_PERMISSIONS: Record<AdminSubrole, readonly AdminPermission[]> = {
  super_admin: [
    'shops.view',
    'shops.approve',
    'shops.suspend',
    'queues.manage',
    'accounts.view',
    'accounts.create',
    'accounts.suspend',
    'admins.manage',
    'payments.view',
    'settlements.verify',
    'refunds.process',
    'fees.configure',
    'support.manage',
    'analytics.view',
    'locations.view',
    'audit.view',
    'platform.manage',
    'trust.view',
    'reviews.moderate',
    'rewards.configure',
    'rewards.adjust',
    'scoring.configure',
    'fraud.manage',
    'workforce.view',
    'workforce.configure',
    'workforce.analytics',
    'health.view',
    'health.manage_incidents',
    'health.configure',
    'health.maintenance',
    'webhooks.view',
    'webhooks.retry',
    'webhooks.reconcile',
    'webhooks.configure',
    'legal.view',
    'legal.manage',
    'legal.publish',
    'privacy.manage',
    'grievances.manage'
  ],
  operations_admin: [
    'shops.view',
    'shops.approve',
    'shops.suspend',
    'queues.manage',
    'workforce.view',
    'workforce.configure',
    'workforce.analytics',
    'health.view',
    'health.manage_incidents',
    'legal.view'
  ],
  finance_admin: [
    'payments.view',
    'settlements.verify',
    'refunds.process',
    'trust.view',
    'rewards.configure',
    'rewards.adjust',
    'workforce.view',
    'workforce.analytics',
    'health.view',
    'webhooks.view',
    'webhooks.retry',
    'webhooks.reconcile',
    'legal.view',
    'grievances.manage'
  ],
  support_admin: [
    'support.manage',
    'accounts.view',
    'payments.view',
    'audit.view',
    'trust.view',
    'workforce.view',
    'health.view',
    'health.manage_incidents',
    'webhooks.view',
    'legal.view',
    'grievances.manage'
  ],
  account_admin: [
    'accounts.view',
    'accounts.create',
    'accounts.suspend',
    'audit.view',
    'workforce.view',
    'health.view',
    'legal.view',
    'privacy.manage'
  ],
  analytics_admin: [
    'analytics.view',
    'trust.view',
    'workforce.analytics',
    'health.view',
    'webhooks.view',
    'legal.view'
  ],
  review_admin: ['trust.view', 'reviews.moderate', 'fraud.manage', 'audit.view', 'legal.view'],
  read_only_analyst: ['trust.view', 'analytics.view', 'legal.view']
};

export interface AdminRoleMeta {
  key: AdminSubrole;
  label: string;
  labelTa: string;
  icon:
    | 'trophy-outline'
    | 'storefront-outline'
    | 'wallet-outline'
    | 'headset-outline'
    | 'people-outline'
    | 'bar-chart-outline';
  color: string;
  bgColor: string;
  borderColor: string;
  canAccess: readonly string[];
  cannotAccess: readonly string[];
}

export const ADMIN_ROLE_META: Record<AdminSubrole, AdminRoleMeta> = {
  super_admin: {
    key: 'super_admin',
    label: 'Super Admin',
    labelTa: 'சூப்பர் நிர்வாகி',
    icon: 'trophy-outline',
    color: '#C6923A',
    bgColor: '#FFFBEB',
    borderColor: '#FDE68A',
    canAccess: [
      'Full platform control',
      'Admin & role management',
      'Salons, accounts, fees & audit logs'
    ],
    cannotAccess: ['None (requires confirmation for privileged changes)']
  },
  operations_admin: {
    key: 'operations_admin',
    label: 'Operations Admin',
    labelTa: 'செயல்பாட்டு நிர்வாகி',
    icon: 'storefront-outline',
    color: '#2563EB',
    bgColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    canAccess: ['Registered salons & approvals', 'Live queues & appointments', 'Salon locations'],
    cannotAccess: ['Admin creation', 'Fee configuration', 'Settlements & refunds', 'Customer GPS']
  },
  finance_admin: {
    key: 'finance_admin',
    label: 'Finance Admin',
    labelTa: 'நிதி நிர்வாகி',
    icon: 'wallet-outline',
    color: '#16A34A',
    bgColor: '#F0FDF4',
    borderColor: '#BBF7D0',
    canAccess: ['Payments', 'Settlements', 'Refunds', 'Financial reports'],
    cannotAccess: ['Admin management', 'Fee configuration', 'Account suspension', 'Customer GPS']
  },
  support_admin: {
    key: 'support_admin',
    label: 'Support Admin',
    labelTa: 'ஆதரவு நிர்வாகி',
    icon: 'headset-outline',
    color: '#7C3AED',
    bgColor: '#F5F3FF',
    borderColor: '#DDD6FE',
    canAccess: ['Support tickets', 'Ticket-related account & booking info', 'Activity history'],
    cannotAccess: ['Fee changes', 'Refunds & settlements', 'Admin creation', 'Account suspension']
  },
  account_admin: {
    key: 'account_admin',
    label: 'Account Admin',
    labelTa: 'கணக்கு நிர்வாகி',
    icon: 'people-outline',
    color: '#D97706',
    bgColor: '#FFFBEB',
    borderColor: '#FDE68A',
    canAccess: ['Non-admin account directory', 'Create & suspend non-admin accounts', 'Activity'],
    cannotAccess: ['Admin creation or editing', 'Customer GPS', 'Financials', 'Salon approvals']
  },
  analytics_admin: {
    key: 'analytics_admin',
    label: 'Analytics Admin',
    labelTa: 'பகுப்பாய்வு நிர்வாகி',
    icon: 'bar-chart-outline',
    color: '#0D9488',
    bgColor: '#F0FDFA',
    borderColor: '#99F6E4',
    canAccess: ['Aggregated demographics & growth', 'Queue & service trends', 'Aggregate exports'],
    cannotAccess: ['Editing records', 'Creating or suspending accounts', 'Payments', 'Personal GPS']
  },
  review_admin: {
    key: 'review_admin',
    label: 'Review Admin',
    labelTa: 'மதிப்பாய்வு நிர்வாகி',
    icon: 'shield-checkmark-outline' as unknown as AdminRoleMeta['icon'],
    color: '#9333EA',
    bgColor: '#FAF5FF',
    borderColor: '#E9D5FF',
    canAccess: ['Review moderation & appeals', 'Fraud detection flags', 'Trust audit logs'],
    cannotAccess: ['Reward policy changes', 'Settlements & refunds', 'Admin creation']
  },
  read_only_analyst: {
    key: 'read_only_analyst',
    label: 'Read-Only Analyst',
    labelTa: 'பார்வை பகுப்பாய்வாளர்',
    icon: 'bar-chart-outline',
    color: '#475569',
    bgColor: '#F8FAFC',
    borderColor: '#CBD5E1',
    canAccess: ['Aggregate Trust & Quality reports', 'Anonymized retention analytics'],
    cannotAccess: ['Financial adjustments', 'Review moderation', 'Scoring configuration']
  }
};

export function normalizeAdminSubrole(raw: string | null | undefined): AdminSubrole | null {
  if (!raw) return null;
  const clean = raw.trim().toLowerCase();
  if (clean in ADMIN_ROLE_PERMISSIONS) {
    return clean as AdminSubrole;
  }
  // Backward-compatible mapping for legacy scopes
  if (clean === 'verification_admin' || clean === 'regional_manager') {
    return 'operations_admin';
  }
  return null;
}

export function getAdminRoleMeta(
  rawScope: string | null | undefined,
  lang: Language = 'en'
): AdminRoleMeta & { localizedLabel: string } {
  const normalized = normalizeAdminSubrole(rawScope);
  if (!normalized) {
    return {
      key: 'analytics_admin',
      label: 'Unassigned Role',
      labelTa: 'ஒதுக்கப்படாத பங்கு',
      icon: 'people-outline',
      color: '#64748B',
      bgColor: '#F8FAFC',
      borderColor: '#CBD5E1',
      canAccess: ['None — contact Super Admin'],
      cannotAccess: ['All administrative modules'],
      localizedLabel: lang === 'ta' ? 'ஒதுக்கப்படாத பங்கு' : 'Unassigned Role'
    };
  }
  const meta = ADMIN_ROLE_META[normalized];
  return {
    ...meta,
    localizedLabel: lang === 'ta' ? meta.labelTa : meta.label
  };
}

/**
 * Centralized least-privilege permission check.
 * Defaults to denied (false) for unknown roles or missing permissions.
 */
export function hasAdminPermission(
  rawScope: string | null | undefined,
  permission: AdminPermission
): boolean {
  const scope = normalizeAdminSubrole(rawScope);
  if (!scope) return false;
  const allowed = ADMIN_ROLE_PERMISSIONS[scope];
  return Array.isArray(allowed) && allowed.includes(permission);
}

export const canPerformAction = hasAdminPermission;

export type AdminWebPageKey =
  | 'overview'
  | 'shops'
  | 'accounts'
  | 'activity'
  | 'fraud'
  | 'tickets'
  | 'settings'
  | 'logs'
  | 'profile';

export const ADMIN_WEB_PAGE_PERMISSIONS: Record<AdminWebPageKey, readonly AdminPermission[]> = {
  overview: [
    'shops.view',
    'accounts.view',
    'payments.view',
    'support.manage',
    'analytics.view',
    'platform.manage'
  ],
  shops: ['shops.view'],
  accounts: ['accounts.view'],
  activity: ['queues.manage', 'analytics.view'],
  fraud: ['fraud.manage', 'shops.suspend', 'platform.manage'],
  tickets: ['support.manage'],
  settings: ['payments.view', 'fees.configure', 'platform.manage'],
  logs: ['audit.view'],
  profile: []
};

export function canAccessPage(
  rawScope: string | null | undefined,
  pageKey: AdminWebPageKey
): boolean {
  const scope = normalizeAdminSubrole(rawScope);
  if (!scope) return false;
  if (pageKey === 'profile') return true;
  if (scope === 'super_admin') return true;
  const requiredAny = ADMIN_WEB_PAGE_PERMISSIONS[pageKey];
  if (!requiredAny || requiredAny.length === 0) return false;
  return requiredAny.some(perm => hasAdminPermission(scope, perm));
}

export function getDefaultDashboard(rawScope: string | null | undefined): AdminWebPageKey {
  const scope = normalizeAdminSubrole(rawScope);
  switch (scope) {
    case 'super_admin':
    case 'operations_admin':
    case 'finance_admin':
    case 'support_admin':
    case 'account_admin':
    case 'analytics_admin':
      return 'overview';
    default:
      return 'profile';
  }
}

export function getAllowedMenuItems<T extends { id: AdminWebPageKey }>(
  rawScope: string | null | undefined,
  items: readonly T[]
): T[] {
  return items.filter(item => canAccessPage(rawScope, item.id));
}

export type RoleTabKey =
  | 'home'
  | 'shops'
  | 'queues'
  | 'accounts'
  | 'fees'
  | 'payments'
  | 'settlements'
  | 'reports'
  | 'tickets'
  | 'history'
  | 'activity'
  | 'analytics'
  | 'more'
  | 'profile';

export interface RoleTabDef {
  key: RoleTabKey;
  label: string;
  icon: string;
  activeIcon: string;
}

export function getAdminTabsForRole(rawScope: string | null | undefined): readonly RoleTabDef[] {
  const scope = normalizeAdminSubrole(rawScope);
  switch (scope) {
    case 'super_admin':
      return [
        { key: 'home', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
        { key: 'shops', label: 'Shops', icon: 'storefront-outline', activeIcon: 'storefront' },
        { key: 'accounts', label: 'Accounts', icon: 'people-outline', activeIcon: 'people' },
        { key: 'fees', label: 'Fees', icon: 'cash-outline', activeIcon: 'cash' },
        { key: 'more', label: 'More', icon: 'grid-outline', activeIcon: 'grid' }
      ];
    case 'operations_admin':
      return [
        { key: 'home', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
        { key: 'shops', label: 'Shops', icon: 'storefront-outline', activeIcon: 'storefront' },
        { key: 'queues', label: 'Queues', icon: 'cut-outline', activeIcon: 'cut' },
        { key: 'profile', label: 'Profile', icon: 'person-outline', activeIcon: 'person' }
      ];
    case 'finance_admin':
      return [
        { key: 'home', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
        { key: 'payments', label: 'Payments', icon: 'card-outline', activeIcon: 'card' },
        { key: 'settlements', label: 'Settlements', icon: 'cash-outline', activeIcon: 'cash' },
        {
          key: 'reports',
          label: 'Reports',
          icon: 'document-text-outline',
          activeIcon: 'document-text'
        },
        { key: 'profile', label: 'Profile', icon: 'person-outline', activeIcon: 'person' }
      ];
    case 'support_admin':
      return [
        { key: 'home', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
        { key: 'tickets', label: 'Tickets', icon: 'help-buoy-outline', activeIcon: 'help-buoy' },
        { key: 'history', label: 'History', icon: 'time-outline', activeIcon: 'time' },
        { key: 'profile', label: 'Profile', icon: 'person-outline', activeIcon: 'person' }
      ];
    case 'account_admin':
      return [
        { key: 'home', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
        { key: 'accounts', label: 'Accounts', icon: 'people-outline', activeIcon: 'people' },
        {
          key: 'activity',
          label: 'Activity',
          icon: 'document-text-outline',
          activeIcon: 'document-text'
        },
        { key: 'profile', label: 'Profile', icon: 'person-outline', activeIcon: 'person' }
      ];
    case 'analytics_admin':
      return [
        { key: 'home', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
        {
          key: 'analytics',
          label: 'Analytics',
          icon: 'bar-chart-outline',
          activeIcon: 'bar-chart'
        },
        {
          key: 'reports',
          label: 'Reports',
          icon: 'document-text-outline',
          activeIcon: 'document-text'
        },
        { key: 'profile', label: 'Profile', icon: 'person-outline', activeIcon: 'person' }
      ];
    default:
      // Unknown role: minimal profile-only access (fail closed)
      return [{ key: 'profile', label: 'Profile', icon: 'person-outline', activeIcon: 'person' }];
  }
}

export interface AdminWalletCapabilities {
  role: AdminSubrole | null;
  canViewOverview: boolean;
  canViewAggregatedStatsOnly: boolean;
  canViewDirectory: boolean;
  canViewWalletStatusOnly: boolean;
  canViewTransactions: boolean;
  canFreezeUnfreeze: boolean;
  canIssuePromoCredits: boolean;
  canRequestAdjustment: boolean;
  canApproveAdjustment: boolean;
  canReviewRefunds: boolean;
  canRaiseDispute: boolean;
  canManageGiftCards: boolean;
  canManageSettings: boolean;
  canRunReconciliation: boolean;
  canViewAudit: boolean;
}

export function getAdminWalletCapabilities(
  rawScope: string | null | undefined
): AdminWalletCapabilities {
  const role = normalizeAdminSubrole(rawScope);
  const base: AdminWalletCapabilities = {
    role,
    canViewOverview: false,
    canViewAggregatedStatsOnly: false,
    canViewDirectory: false,
    canViewWalletStatusOnly: false,
    canViewTransactions: false,
    canFreezeUnfreeze: false,
    canIssuePromoCredits: false,
    canRequestAdjustment: false,
    canApproveAdjustment: false,
    canReviewRefunds: false,
    canRaiseDispute: false,
    canManageGiftCards: false,
    canManageSettings: false,
    canRunReconciliation: false,
    canViewAudit: false
  };

  switch (role) {
    case 'super_admin':
      return {
        ...base,
        canViewOverview: true,
        canViewDirectory: true,
        canViewTransactions: true,
        canFreezeUnfreeze: true,
        canIssuePromoCredits: true,
        canRequestAdjustment: true,
        canApproveAdjustment: true,
        canReviewRefunds: true,
        canRaiseDispute: true,
        canManageGiftCards: true,
        canManageSettings: true,
        canRunReconciliation: true,
        canViewAudit: true
      };
    case 'finance_admin':
      return {
        ...base,
        canViewOverview: true,
        canViewDirectory: true,
        canViewTransactions: true,
        canFreezeUnfreeze: true,
        canRequestAdjustment: true,
        canReviewRefunds: true,
        canRaiseDispute: true,
        canRunReconciliation: true,
        canViewAudit: true
      };
    case 'support_admin':
      return {
        ...base,
        canViewTransactions: true,
        canRaiseDispute: true
      };
    case 'account_admin':
      return {
        ...base,
        canViewWalletStatusOnly: true
      };
    case 'analytics_admin':
      return {
        ...base,
        canViewOverview: true,
        canViewAggregatedStatsOnly: true
      };
    case 'operations_admin':
    default:
      return base;
  }
}
