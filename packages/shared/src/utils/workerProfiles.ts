/**
 * Trimmly Worker ID, Professional Profile, Verified Experience, Repeat Ratios
 * and Direct Joining Request Types & Pure Helpers.
 */

export type WorkerAvailabilityStatus = 'open_to_work' | 'open_to_offers' | 'not_looking';
export type WorkerVerificationStatus =
  | 'unverified'
  | 'pending'
  | 'verified'
  | 'flagged'
  | 'suspended';
export type JoiningRequestStatus = 'pending' | 'accepted' | 'declined' | 'expired' | 'revoked';
export type ProfileAccessStatus = 'none' | 'pending' | 'approved' | 'rejected' | 'revoked' | 'expired';

export const WORKER_ID_REGEX = /^TR-ST-\d{4,10}$/;

/**
 * Strips extra whitespace and uppercases a Trimmly Worker ID.
 */
export function normalizeWorkerId(input: string): string {
  return (input || '').replace(/\s+/g, '').toUpperCase();
}

/**
 * Strictly validates the permanent Trimmly Worker ID format (e.g. TR-ST-100250).
 */
export function isValidWorkerId(input: string): boolean {
  return WORKER_ID_REGEX.test(normalizeWorkerId(input));
}

export interface EmploymentPeriodInput {
  shopId: string;
  joinedAt: string;
  leftAt?: string | null;
}

export interface VerifiedExperienceSummary {
  totalMonths: number;
  years: number;
  months: number;
  label: string;
  shopsWorked: number;
}

/**
 * Calculates verified total experience WITHOUT double-counting overlapping employment intervals,
 * and counts distinct salons worked (a worker leaving and rejoining the same salon counts once).
 */
export function calculateVerifiedExperience(
  periods: readonly EmploymentPeriodInput[],
  nowMs: number = Date.now()
): VerifiedExperienceSummary {
  const distinctShops = new Set<string>();
  const intervals: Array<[number, number]> = [];

  for (const p of periods) {
    if (!p.shopId) continue;
    const start = Date.parse(p.joinedAt);
    const end = p.leftAt ? Date.parse(p.leftAt) : nowMs;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) continue;
    distinctShops.add(p.shopId);
    intervals.push([start, end]);
  }

  if (intervals.length === 0) {
    return {
      totalMonths: 0,
      years: 0,
      months: 0,
      label: 'New to Trimmly',
      shopsWorked: distinctShops.size
    };
  }

  intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: Array<[number, number]> = [intervals[0]];

  for (let i = 1; i < intervals.length; i++) {
    const [curStart, curEnd] = intervals[i];
    const last = merged[merged.length - 1];
    if (curStart <= last[1]) {
      last[1] = Math.max(last[1], curEnd);
    } else {
      merged.push([curStart, curEnd]);
    }
  }

  const totalMs = merged.reduce((sum, [s, e]) => sum + (e - s), 0);
  const msPerMonth = 86400_000 * 30.4375;
  const totalMonths = Math.max(0, Math.floor(totalMs / msPerMonth));
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;

  let label: string;
  if (totalMonths === 0) {
    label = 'Less than 1 month';
  } else if (years === 0) {
    label = `${months} ${months === 1 ? 'mo' : 'mos'}`;
  } else if (months === 0) {
    label = `${years} ${years === 1 ? 'yr' : 'yrs'}`;
  } else {
    label = `${years} ${years === 1 ? 'yr' : 'yrs'} ${months} ${months === 1 ? 'mo' : 'mos'}`;
  }

  return {
    totalMonths,
    years,
    months,
    label,
    shopsWorked: distinctShops.size
  };
}

export function formatMonthsExperience(totalMonths: number | null | undefined): string {
  const m = Math.max(0, Math.floor(Number(totalMonths ?? 0)));
  if (m === 0) return 'Less than 1 mo';
  const yrs = Math.floor(m / 12);
  const rem = m % 12;
  if (yrs === 0) return `${rem} ${rem === 1 ? 'mo' : 'mos'}`;
  if (rem === 0) return `${yrs} ${yrs === 1 ? 'yr' : 'yrs'}`;
  return `${yrs} ${yrs === 1 ? 'yr' : 'yrs'} ${rem} ${rem === 1 ? 'mo' : 'mos'}`;
}

export function formatWorkerRoleLabel(role: string | null | undefined): string {
  switch ((role || '').toLowerCase()) {
    case 'senior_barber':
      return 'Senior Stylist';
    case 'manager':
      return 'Manager';
    case 'receptionist':
      return 'Receptionist';
    default:
      return 'Stylist';
  }
}

export function formatAvailabilityLabel(
  status: WorkerAvailabilityStatus | string | null | undefined
): string {
  switch (status) {
    case 'open_to_work':
      return 'Open to work';
    case 'open_to_offers':
      return 'Open to offers';
    default:
      return 'Not looking';
  }
}

export interface WorkerRepeatVisit {
  customerId: string | null | undefined;
  shopId: string;
  visitId: string;
  status: string;
  completedAt: string | null;
  isTestAccount?: boolean;
}

export interface RepeatRatioWindow {
  uniqueCustomers: number;
  repeatCustomers: number;
  repeatRatioPct: number | null;
  completedVisits: number;
  avgVisitsPerCustomer: number | null;
}

function computeRepeatWindow(visits: readonly WorkerRepeatVisit[]): RepeatRatioWindow {
  const seenVisits = new Set<string>();
  const byCustomer = new Map<string, number>();
  let completedVisits = 0;

  for (const v of visits) {
    if (v.status !== 'completed' || v.isTestAccount || !v.customerId || !v.visitId) continue;
    if (seenVisits.has(v.visitId)) continue;
    seenVisits.add(v.visitId);
    completedVisits += 1;
    byCustomer.set(v.customerId, (byCustomer.get(v.customerId) ?? 0) + 1);
  }

  const uniqueCustomers = byCustomer.size;
  if (uniqueCustomers === 0) {
    return {
      uniqueCustomers: 0,
      repeatCustomers: 0,
      repeatRatioPct: null,
      completedVisits: 0,
      avgVisitsPerCustomer: null
    };
  }

  let repeatCustomers = 0;
  for (const cnt of byCustomer.values()) {
    if (cnt >= 2) repeatCustomers += 1;
  }

  return {
    uniqueCustomers,
    repeatCustomers,
    repeatRatioPct: Math.round((repeatCustomers / uniqueCustomers) * 1000) / 10,
    completedVisits,
    avgVisitsPerCustomer: Math.round((completedVisits / uniqueCustomers) * 100) / 100
  };
}

/**
 * Computes lifetime, last-90-days, and current-salon repeat customer ratios
 * for an individual worker, deduplicating multi-service visits by visitId.
 */
export function calculateStaffRepeatRatios(
  visits: readonly WorkerRepeatVisit[],
  currentShopId?: string | null,
  nowMs: number = Date.now()
): {
  lifetime: RepeatRatioWindow;
  last90Days: RepeatRatioWindow;
  currentSalon: RepeatRatioWindow;
} {
  const cutoff90 = nowMs - 90 * 86400_000;
  const last90 = visits.filter(v => {
    const t = v.completedAt ? Date.parse(v.completedAt) : NaN;
    return Number.isFinite(t) && t >= cutoff90 && t <= nowMs;
  });
  const salonVisits = currentShopId ? visits.filter(v => v.shopId === currentShopId) : [];
  return {
    lifetime: computeRepeatWindow(visits),
    last90Days: computeRepeatWindow(last90),
    currentSalon: computeRepeatWindow(salonVisits)
  };
}

export interface ProfessionalSkillStat {
  service_name: string;
  completed_count: number;
  avg_rating: number | null;
  performance_pct: number | null;
}

export interface ProfessionalHistoryEntry {
  id: string;
  shop_name: string;
  shop_logo_url: string | null;
  role: string;
  joined_at: string;
  left_at: string | null;
  status: 'active' | 'ended' | 'transferred';
  verified_completed_services: number;
  unique_customers_served: number;
  repeat_customer_ratio: number | null;
  rating_during_employment: number | null;
}

export interface ProfessionalReviewEntry {
  id: string;
  rating: number;
  service_quality: number | null;
  professional_behaviour: number | null;
  hygiene: number | null;
  communication: number | null;
  overall_satisfaction: number | null;
  comment: string | null;
  created_at: string;
}

export interface ProfessionalProfileLookupResult {
  success: boolean;
  error?: string;
  message?: string;
  already_member?: boolean;
  already_member_message?: string | null;
  pending_joining_request_id?: string | null;
  access_status?: ProfileAccessStatus;
  stats_unavailable?: boolean;
  worker?: {
    worker_id: string;
    full_name: string;
    avatar_url: string | null;
    designation: string;
    headline: string | null;
    is_verified: boolean;
    verification_status: WorkerVerificationStatus;
    availability_status: WorkerAvailabilityStatus;
    verified_experience_months: number;
    self_declared_experience_months: number;
    shops_worked: number;
    customers_served: number;
    skills_tags: string[];
  };
  visibility?: {
    photo: boolean;
    skills: boolean;
    performance: boolean;
    history: boolean;
  };
  overview?: {
    professional_score: number | null;
    star_average: number | null;
    verified_review_count: number;
    completed_visits: number;
    completed_services: number;
    unique_customers: number;
    repeat_customers: number;
    repeat_customer_ratio: number | null;
    repeat_90d_ratio: number | null;
    repeat_current_salon_ratio: number | null;
    avg_visits_per_customer: number | null;
    service_quality_pct: number | null;
    overall_satisfaction_pct: number | null;
    behaviour_pct: number | null;
    hygiene_pct: number | null;
    recommendation_pct: number | null;
    avg_service_minutes: number | null;
  } | null;
  skills?: ProfessionalSkillStat[];
  history?: ProfessionalHistoryEntry[];
  reviews?: ProfessionalReviewEntry[];
  rating_distribution?: Record<string, number>;
}

export interface OwnerJoiningRequestItem {
  id: string;
  worker_id: string;
  worker_name: string;
  shop_name: string;
  proposed_role: string;
  message: string | null;
  status: JoiningRequestStatus;
  created_at: string;
  expires_at: string;
  responded_at: string | null;
  revoked_at: string | null;
}

export interface StaffIncomingJoiningRequest {
  id: string;
  shop_id: string;
  shop_name: string;
  shop_logo_url: string | null;
  shop_address: string;
  owner_name: string | null;
  proposed_role: string;
  message: string | null;
  status: JoiningRequestStatus;
  created_at: string;
  expires_at: string;
}

export interface StaffIncomingAccessRequest {
  id: string;
  shop_id: string | null;
  shop_name: string;
  owner_name: string | null;
  status: ProfileAccessStatus;
  requested_at: string;
  expires_at: string;
  responded_at: string | null;
}

export interface MyProfessionalProfileState {
  professional_id: string;
  professional_code: string;
  designation: string | null;
  is_discoverable: boolean;
  show_photo: boolean;
  show_skills: boolean;
  show_performance_summary: boolean;
  show_employment_history: boolean;
  availability_status: WorkerAvailabilityStatus;
  is_verified: boolean;
  verification_status: WorkerVerificationStatus;
  self_declared_experience_months: number;
  verified_experience_months: number;
  pending_joining_requests: number;
  pending_access_requests: number;
}

export interface AdminProfessionalSummary {
  id: string;
  worker_id: string;
  full_name: string;
  designation: string | null;
  is_verified: boolean;
  verification_status: WorkerVerificationStatus;
  is_discoverable: boolean;
  availability_status: WorkerAvailabilityStatus;
  professional_score: number | null;
  star_average: number | null;
  verified_review_count: number;
  shops_worked: number;
  pending_requests: number;
  verified_experience_months: number;
}

export const JOINING_EXPIRY_OPTIONS: ReadonlyArray<{ hours: number; label: string }> = [
  { hours: 12, label: '12 hours' },
  { hours: 24, label: '24 hours (Default)' },
  { hours: 48, label: '48 hours' },
  { hours: 72, label: '3 days' },
  { hours: 168, label: '7 days' }
];
