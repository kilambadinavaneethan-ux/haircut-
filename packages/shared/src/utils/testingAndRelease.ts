/**
 * Shared pure types & safety helpers for Trimly Staging Testing Center,
 * Payment Simulation, Synthetic Seed Data, and Release Readiness.
 *
 * Never contains real secrets or hardcoded passwords.
 */
import type { AppEnvironment } from '../config/environment';
import type { AdminSubrole } from './adminRbac';

export interface StagingCity {
  name: string;
  state: string;
  latitude: number;
  longitude: number;
}

export const STAGING_CITIES: readonly StagingCity[] = [
  { name: 'Erode', state: 'Tamil Nadu', latitude: 11.341, longitude: 77.7172 },
  { name: 'Kodumudi', state: 'Tamil Nadu', latitude: 11.0785, longitude: 77.8825 },
  { name: 'Modakurichi', state: 'Tamil Nadu', latitude: 11.2583, longitude: 77.7889 },
  { name: 'Coimbatore', state: 'Tamil Nadu', latitude: 11.0168, longitude: 76.9558 },
  { name: 'Salem', state: 'Tamil Nadu', latitude: 11.6643, longitude: 78.146 },
  { name: 'Tiruppur', state: 'Tamil Nadu', latitude: 11.1085, longitude: 77.3411 },
  { name: 'Chennai', state: 'Tamil Nadu', latitude: 13.0827, longitude: 80.2707 },
  { name: 'Bengaluru', state: 'Karnataka', latitude: 12.9716, longitude: 77.5946 }
] as const;

export const SYNTHETIC_EMAIL_DOMAIN = 'staging.trimly.test';
export const SYNTHETIC_TAG = '[TRIMLY-TEST]';

export interface StagingSeedTargets {
  customers: number;
  owners: number;
  salons: number;
  staff: number;
  admins: number;
  services: number;
  appointments: number;
  queueRecords: number;
  reviews: number;
  walletTransactions: number;
  supportTickets: number;
  referrals: number;
  attendanceRecords: number;
  holidays: number;
}

export const DEFAULT_STAGING_SEED_TARGETS: StagingSeedTargets = {
  customers: 100,
  owners: 10,
  salons: 10,
  staff: 20,
  admins: 6,
  services: 100,
  appointments: 200,
  queueRecords: 300,
  reviews: 100,
  walletTransactions: 50,
  supportTickets: 20,
  referrals: 20,
  attendanceRecords: 60,
  holidays: 15
};

export interface StagingPersonaSpec {
  key: string;
  label: string;
  role: 'customer' | 'owner' | 'staff' | 'admin';
  adminScope?: AdminSubrole;
  emailAlias: string;
  notes: string;
}

export const STAGING_TEST_PERSONAS: readonly StagingPersonaSpec[] = [
  { key: 'cust_male', label: 'Male Customer', role: 'customer', emailAlias: 'customer.male', notes: 'Standard male customer profile' },
  { key: 'cust_female', label: 'Female Customer', role: 'customer', emailAlias: 'customer.female', notes: 'Standard female customer profile' },
  { key: 'cust_new', label: 'New Customer', role: 'customer', emailAlias: 'customer.new', notes: 'Zero history, onboarding verification' },
  { key: 'cust_wallet', label: 'Customer w/ Wallet Balance', role: 'customer', emailAlias: 'customer.wallet', notes: 'Preloaded simulated Trimly Cash' },
  { key: 'cust_appt', label: 'Customer w/ Appointments', role: 'customer', emailAlias: 'customer.appointments', notes: 'Upcoming & completed appointments' },
  { key: 'cust_rewards', label: 'Customer w/ Reward Credits', role: 'customer', emailAlias: 'customer.rewards', notes: 'Eligible reward credits for checkout' },
  { key: 'owner_single', label: 'Salon Owner', role: 'owner', emailAlias: 'owner.primary', notes: 'Owns 1 active salon' },
  { key: 'owner_multi', label: 'Multi-Salon Owner', role: 'owner', emailAlias: 'owner.multi', notes: 'Owns 3 salons for switching tests' },
  { key: 'staff_active', label: 'Staff Member', role: 'staff', emailAlias: 'staff.active', notes: 'Active TR-ST worker profile' },
  { key: 'staff_former', label: 'Former Staff Member', role: 'staff', emailAlias: 'staff.former', notes: 'Removed from salon, preserved history' },
  { key: 'admin_super', label: 'Super Admin', role: 'admin', adminScope: 'super_admin', emailAlias: 'admin.super', notes: 'Full platform & Testing Center access' },
  { key: 'admin_ops', label: 'Operations Admin', role: 'admin', adminScope: 'operations_admin', emailAlias: 'admin.operations', notes: 'Shops, queues & workforce access' },
  { key: 'admin_finance', label: 'Finance Admin', role: 'admin', adminScope: 'finance_admin', emailAlias: 'admin.finance', notes: 'Fees, wallets & settlements access' },
  { key: 'admin_support', label: 'Support Admin', role: 'admin', adminScope: 'support_admin', emailAlias: 'admin.support', notes: 'Support tickets & reviews access' },
  { key: 'admin_account', label: 'Account Admin', role: 'admin', adminScope: 'account_admin', emailAlias: 'admin.account', notes: 'User account provisioning access' },
  { key: 'admin_analytics', label: 'Analytics Admin', role: 'admin', adminScope: 'analytics_admin', emailAlias: 'admin.analytics', notes: 'Read-only analytics & reports access' }
] as const;

export type PaymentSimulationScenario =
  | 'success'
  | 'failure'
  | 'pending'
  | 'cancelled'
  | 'refund'
  | 'duplicate_event'
  | 'convenience_fee'
  | 'wallet_recharge'
  | 'promo_credit';

export const TEST_PAYMENT_BANNER = 'TEST PAYMENT — No real money will be charged.';

export type ReleaseReadinessStatus = 'GREEN' | 'YELLOW' | 'RED' | 'GREY';

export interface ReleaseReadinessInput {
  totalTests: number;
  passedTests: number;
  failedTests: number;
  criticalIssues: number;
  highPriorityIssues: number;
  envValid: boolean;
  migrationsVerified: boolean;
  paymentConfigVerified: boolean;
  untestedFeatures: number;
}

export interface ReleaseReadinessSummary {
  status: ReleaseReadinessStatus;
  passRatePercent: number | null;
  blockedForProduction: boolean;
  reasons: string[];
}

/**
 * Honest Release Readiness evaluator.
 * - GREY:   no test evidence (totalTests <= 0)
 * - RED:    critical issue, failed tests, or invalid environment config (blocks production)
 * - YELLOW: untested features, high-priority issues, or unverified migrations/payments
 * - GREEN:  all checks passed with zero critical/high issues and verified config
 */
export function computeReleaseReadiness(input: ReleaseReadinessInput): ReleaseReadinessSummary {
  const reasons: string[] = [];

  if (!input.envValid) {
    reasons.push('Environment validation failed.');
  }
  if (input.criticalIssues > 0) {
    reasons.push(`${input.criticalIssues} critical issue(s) open.`);
  }
  if (input.failedTests > 0) {
    reasons.push(`${input.failedTests} test(s) failing.`);
  }

  if (input.totalTests <= 0) {
    if (!input.envValid || input.criticalIssues > 0) {
      return { status: 'RED', passRatePercent: null, blockedForProduction: true, reasons };
    }
    reasons.push('Insufficient test evidence — run regression suite before promoting.');
    return { status: 'GREY', passRatePercent: null, blockedForProduction: true, reasons };
  }

  const passRatePercent = Math.round((Math.max(0, input.passedTests) / input.totalTests) * 100);

  if (!input.envValid || input.criticalIssues > 0 || input.failedTests > 0) {
    return {
      status: 'RED',
      passRatePercent,
      blockedForProduction: true,
      reasons
    };
  }

  if (!input.migrationsVerified) reasons.push('Database migrations not verified on staging.');
  if (!input.paymentConfigVerified) reasons.push('Payment configuration not verified.');
  if (input.highPriorityIssues > 0) reasons.push(`${input.highPriorityIssues} high-priority issue(s) open.`);
  if (input.untestedFeatures > 0) reasons.push(`${input.untestedFeatures} feature(s) still untested.`);

  if (reasons.length > 0) {
    return {
      status: 'YELLOW',
      passRatePercent,
      blockedForProduction: true,
      reasons
    };
  }

  return {
    status: 'GREEN',
    passRatePercent,
    blockedForProduction: false,
    reasons: ['All required checks verified — ready for human production review.']
  };
}

/**
 * Backend/frontend helper enforcing that testing endpoints & dummy resets
 * are NEVER allowed in production.
 */
export function assertNonProductionForTesting(env: AppEnvironment, actionName: string): void {
  if (env === 'production') {
    throw new Error(`SAFETY BLOCK: "${actionName}" is strictly disabled in production.`);
  }
}
