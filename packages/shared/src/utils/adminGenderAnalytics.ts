import type { Profile, QueueEntry, Shop } from '../types/models';

export type AdminGenderBucket = 'male' | 'female' | 'unspecified';
export type AdminPreferenceGroup = AdminGenderBucket | 'guest';

export interface CustomerDemographicsSummary {
  total: number;
  male: number;
  female: number;
  unspecified: number;
  malePct: number;
  femalePct: number;
  unspecifiedPct: number;
}

export interface SalonPreferenceRow {
  group: AdminPreferenceGroup;
  men: number;
  women: number;
  unisex: number;
  unclassified: number;
  total: number;
  menPct: number;
  womenPct: number;
  unisexPct: number;
  unclassifiedPct: number;
}

export interface CustomerAnalyticsReport {
  demographics: CustomerDemographicsSummary;
  newRegistrations: number;
  maleRegistrations: number;
  femaleRegistrations: number;
  unspecifiedRegistrations: number;
  dailyRegistrations: Array<{
    day: string;
    male: number;
    female: number;
    unspecified: number;
    total: number;
  }>;
  bookings: {
    totalBookings: number;
    maleBookings: number;
    femaleBookings: number;
    unspecifiedBookings: number;
    guestBookings: number;
    onlineBookings: number;
    walkinBookings: number;
    appointmentBookings: number;
    completedBookings: number;
    cancelledBookings: number;
    noShowBookings: number;
    uniqueBookingCustomers: number;
    repeatCustomers: number;
    avgWaitMinutes: number;
    avgServiceDurationMinutes: number;
    avgBookingValuePaise: number;
  };
  retention: {
    activeCustomers: number;
    firstTimeCustomers: number;
    returningCustomers: number;
    repeatBookingCustomers: number;
    byGender: Record<AdminGenderBucket, { active: number; returning: number }>;
  };
  salonPreferences: SalonPreferenceRow[];
  revenue: {
    maleServicePaise: number;
    femaleServicePaise: number;
    unspecifiedServicePaise: number;
    guestServicePaise: number;
    onlineFeesPaise: number;
    walkinFeesPaise: number;
    refundPaise: number;
    netFeesPaise: number;
  };
}

/**
 * Classifies any profile gender value for historical reporting.
 * Missing, empty, legacy `prefer_not_to_say`, or unsupported values map to `'unspecified'`.
 */
export function classifyCustomerGender(gender: string | null | undefined): AdminGenderBucket {
  const normalized = (gender ?? '').trim().toLowerCase();
  if (normalized === 'male') return 'male';
  if (normalized === 'female') return 'female';
  return 'unspecified';
}

/**
 * Computes unique customer gender counts and rounded percentages safely (zero-safe).
 */
export function computeCustomerDemographics(
  profiles: readonly Pick<Profile, 'id' | 'role' | 'gender'>[]
): CustomerDemographicsSummary {
  const seenIds = new Set<string>();
  let male = 0;
  let female = 0;
  let unspecified = 0;

  for (const p of profiles) {
    if (p.role !== 'customer') continue;
    if (seenIds.has(p.id)) continue;
    seenIds.add(p.id);

    const bucket = classifyCustomerGender(p.gender);
    if (bucket === 'male') male += 1;
    else if (bucket === 'female') female += 1;
    else unspecified += 1;
  }

  const total = male + female + unspecified;
  if (total === 0) {
    return {
      total: 0,
      male: 0,
      female: 0,
      unspecified: 0,
      malePct: 0,
      femalePct: 0,
      unspecifiedPct: 0
    };
  }

  return {
    total,
    male,
    female,
    unspecified,
    malePct: Math.round((male / total) * 100),
    femalePct: Math.round((female / total) * 100),
    unspecifiedPct: Math.round((unspecified / total) * 100)
  };
}

function toIstDateKey(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  // Asia/Kolkata is UTC+05:30 (fixed offset, no DST)
  const ist = new Date(ms + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

function isInDateRange(
  iso: string | null | undefined,
  startDate?: string | null,
  endDate?: string | null
): boolean {
  const day = toIstDateKey(iso);
  if (!day) return false;
  if (startDate && day < startDate) return false;
  if (endDate && day > endDate) return false;
  return true;
}

/**
 * Pure aggregation helper for Customer Analytics, Salon Preferences & Gender Revenue.
 * Enforces unique customer counting, 1 queue_entry = 1 booking, and anonymous guest separation.
 */
export function computeCustomerAnalyticsReport(params: {
  profiles: readonly Pick<Profile, 'id' | 'role' | 'gender' | 'created_at'>[];
  queueEntries: readonly Pick<
    QueueEntry,
    | 'id'
    | 'customer_id'
    | 'shop_id'
    | 'status'
    | 'is_walkin'
    | 'appointment_id'
    | 'called_at'
    | 'service_started_at'
    | 'total_duration_minutes'
    | 'total_price_paise'
    | 'final_price_paise'
    | 'original_price_paise'
    | 'collected_paise'
    | 'fee_paise'
    | 'platform_fee_inr'
    | 'created_at'
  >[];
  shops: readonly Pick<Shop, 'id' | 'salon_type'>[];
  refundPaise?: number;
  startDate?: string | null;
  endDate?: string | null;
}): CustomerAnalyticsReport {
  const { profiles, queueEntries, shops, refundPaise = 0, startDate, endDate } = params;
  const demographics = computeCustomerDemographics(profiles);

  const customerMap = new Map<string, AdminGenderBucket>();
  const dailyMap = new Map<string, { male: number; female: number; unspecified: number }>();
  let newRegistrations = 0;
  let maleRegistrations = 0;
  let femaleRegistrations = 0;
  let unspecifiedRegistrations = 0;

  for (const p of profiles) {
    if (p.role !== 'customer') continue;
    const bucket = classifyCustomerGender(p.gender);
    customerMap.set(p.id, bucket);

    if (isInDateRange(p.created_at, startDate, endDate)) {
      newRegistrations += 1;
      if (bucket === 'male') maleRegistrations += 1;
      else if (bucket === 'female') femaleRegistrations += 1;
      else unspecifiedRegistrations += 1;

      const day = toIstDateKey(p.created_at);
      if (day) {
        const cur = dailyMap.get(day) ?? { male: 0, female: 0, unspecified: 0 };
        cur[bucket] += 1;
        dailyMap.set(day, cur);
      }
    }
  }

  const dailyRegistrations = Array.from(dailyMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 90)
    .map(([day, counts]) => ({
      day,
      ...counts,
      total: counts.male + counts.female + counts.unspecified
    }));

  const shopTypeMap = new Map<string, 'men' | 'women' | 'unisex' | 'unclassified'>();
  for (const s of shops) {
    shopTypeMap.set(s.id, s.salon_type ?? 'unclassified');
  }

  const lifetimeBookingCounts = new Map<string, number>();
  for (const qe of queueEntries) {
    if (qe.customer_id) {
      lifetimeBookingCounts.set(
        qe.customer_id,
        (lifetimeBookingCounts.get(qe.customer_id) ?? 0) + 1
      );
    }
  }

  const periodBookingCounts = new Map<string, number>();
  let totalBookings = 0;
  let maleBookings = 0;
  let femaleBookings = 0;
  let unspecifiedBookings = 0;
  let guestBookings = 0;
  let onlineBookings = 0;
  let walkinBookings = 0;
  let appointmentBookings = 0;
  let completedBookings = 0;
  let cancelledBookings = 0;
  let noShowBookings = 0;
  let waitSum = 0;
  let waitCount = 0;
  let durationSum = 0;
  let durationCount = 0;
  let valueSumPaise = 0;

  const prefMatrix: Record<
    AdminPreferenceGroup,
    { men: number; women: number; unisex: number; unclassified: number }
  > = {
    male: { men: 0, women: 0, unisex: 0, unclassified: 0 },
    female: { men: 0, women: 0, unisex: 0, unclassified: 0 },
    unspecified: { men: 0, women: 0, unisex: 0, unclassified: 0 },
    guest: { men: 0, women: 0, unisex: 0, unclassified: 0 }
  };

  let maleServicePaise = 0;
  let femaleServicePaise = 0;
  let unspecifiedServicePaise = 0;
  let guestServicePaise = 0;
  let onlineFeesPaise = 0;
  let walkinFeesPaise = 0;

  for (const qe of queueEntries) {
    if (!isInDateRange(qe.created_at, startDate, endDate)) continue;
    totalBookings += 1;

    const group: AdminPreferenceGroup = qe.customer_id
      ? (customerMap.get(qe.customer_id) ?? 'unspecified')
      : 'guest';

    if (group === 'male') maleBookings += 1;
    else if (group === 'female') femaleBookings += 1;
    else if (group === 'unspecified') unspecifiedBookings += 1;
    else guestBookings += 1;

    if (qe.customer_id) {
      periodBookingCounts.set(qe.customer_id, (periodBookingCounts.get(qe.customer_id) ?? 0) + 1);
    }

    if (qe.appointment_id) appointmentBookings += 1;
    else if (qe.is_walkin) walkinBookings += 1;
    else onlineBookings += 1;

    if (qe.status === 'completed') completedBookings += 1;
    else if (qe.status === 'cancelled') cancelledBookings += 1;
    else if (qe.status === 'no_show') noShowBookings += 1;

    const startIso = qe.service_started_at ?? qe.called_at;
    if (startIso && qe.created_at) {
      const waitMin = (Date.parse(startIso) - Date.parse(qe.created_at)) / 60000;
      if (Number.isFinite(waitMin) && waitMin >= 0 && waitMin <= 480) {
        waitSum += waitMin;
        waitCount += 1;
      }
    }
    const durMin = Number(qe.total_duration_minutes ?? 0);
    if (durMin > 0) {
      durationSum += durMin;
      durationCount += 1;
    }
    const servicePaise = Math.round(
      Number(
        qe.final_price_paise ??
          qe.total_price_paise ??
          qe.original_price_paise ??
          qe.collected_paise ??
          0
      )
    );
    const feePaise = Math.round(
      Number(qe.fee_paise ?? (qe.platform_fee_inr != null ? qe.platform_fee_inr * 100 : 0))
    );
    valueSumPaise += servicePaise;

    if (qe.status === 'completed') {
      const salonCat = shopTypeMap.get(qe.shop_id) ?? 'unclassified';
      prefMatrix[group][salonCat] += 1;

      if (group === 'male') maleServicePaise += servicePaise;
      else if (group === 'female') femaleServicePaise += servicePaise;
      else if (group === 'unspecified') unspecifiedServicePaise += servicePaise;
      else guestServicePaise += servicePaise;

      if (qe.is_walkin) walkinFeesPaise += feePaise;
      else onlineFeesPaise += feePaise;
    }
  }

  let firstTimeCustomers = 0;
  let returningCustomers = 0;
  let repeatBookingCustomers = 0;
  const byGender: Record<AdminGenderBucket, { active: number; returning: number }> = {
    male: { active: 0, returning: 0 },
    female: { active: 0, returning: 0 },
    unspecified: { active: 0, returning: 0 }
  };

  for (const [custId, periodCnt] of periodBookingCounts.entries()) {
    const lifetimeCnt = lifetimeBookingCounts.get(custId) ?? periodCnt;
    const bucket = customerMap.get(custId) ?? 'unspecified';
    byGender[bucket].active += 1;
    if (lifetimeCnt > 1) {
      returningCustomers += 1;
      byGender[bucket].returning += 1;
    } else {
      firstTimeCustomers += 1;
    }
    if (periodCnt > 1) repeatBookingCustomers += 1;
  }

  const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);
  const salonPreferences: SalonPreferenceRow[] = (
    ['male', 'female', 'unspecified', 'guest'] as const
  ).map(group => {
    const row = prefMatrix[group];
    const total = row.men + row.women + row.unisex + row.unclassified;
    return {
      group,
      ...row,
      total,
      menPct: pct(row.men, total),
      womenPct: pct(row.women, total),
      unisexPct: pct(row.unisex, total),
      unclassifiedPct: pct(row.unclassified, total)
    };
  });

  return {
    demographics,
    newRegistrations,
    maleRegistrations,
    femaleRegistrations,
    unspecifiedRegistrations,
    dailyRegistrations,
    bookings: {
      totalBookings,
      maleBookings,
      femaleBookings,
      unspecifiedBookings,
      guestBookings,
      onlineBookings,
      walkinBookings,
      appointmentBookings,
      completedBookings,
      cancelledBookings,
      noShowBookings,
      uniqueBookingCustomers: periodBookingCounts.size,
      repeatCustomers: repeatBookingCustomers,
      avgWaitMinutes: waitCount > 0 ? Math.round((waitSum / waitCount) * 10) / 10 : 0,
      avgServiceDurationMinutes:
        durationCount > 0 ? Math.round((durationSum / durationCount) * 10) / 10 : 0,
      avgBookingValuePaise: totalBookings > 0 ? Math.round(valueSumPaise / totalBookings) : 0
    },
    retention: {
      activeCustomers: periodBookingCounts.size,
      firstTimeCustomers,
      returningCustomers,
      repeatBookingCustomers,
      byGender
    },
    salonPreferences,
    revenue: {
      maleServicePaise,
      femaleServicePaise,
      unspecifiedServicePaise,
      guestServicePaise,
      onlineFeesPaise,
      walkinFeesPaise,
      refundPaise,
      netFeesPaise: Math.max(0, onlineFeesPaise + walkinFeesPaise - refundPaise)
    }
  };
}

/**
 * Generates an aggregated, privacy-safe CSV export for Customer Demographics & Analytics.
 * Never exports customer phone numbers, emails, or GPS coordinates.
 */
export function buildCustomerDemographicsCsv(
  report: CustomerAnalyticsReport,
  dateRangeLabel: string
): string {
  const lines: string[] = [
    'Trimmly Admin - Customer Demographics & Analytics Report',
    `Date Range,${dateRangeLabel.replace(/,/g, ' ')}`,
    '',
    'Section,Metric,Value,Percentage',
    `Demographics,Total Registered Customers,${report.demographics.total},100%`,
    `Demographics,Male Customers,${report.demographics.male},${report.demographics.malePct}%`,
    `Demographics,Female Customers,${report.demographics.female},${report.demographics.femalePct}%`,
    `Demographics,Unspecified Customers,${report.demographics.unspecified},${report.demographics.unspecifiedPct}%`,
    `Registrations,New Registrations,${report.newRegistrations},`,
    `Bookings,Total Bookings,${report.bookings.totalBookings},`,
    `Bookings,Male Bookings,${report.bookings.maleBookings},`,
    `Bookings,Female Bookings,${report.bookings.femaleBookings},`,
    `Bookings,Unspecified Bookings,${report.bookings.unspecifiedBookings},`,
    `Bookings,Anonymous Guest Bookings,${report.bookings.guestBookings},`,
    `Bookings,Completed Bookings,${report.bookings.completedBookings},`,
    `Finance,Online Convenience Fees (INR),${(report.revenue.onlineFeesPaise / 100).toFixed(2)},`,
    `Finance,Walk-in Convenience Fees (INR),${(report.revenue.walkinFeesPaise / 100).toFixed(2)},`,
    `Finance,Net Convenience Fees (INR),${(report.revenue.netFeesPaise / 100).toFixed(2)},`,
    '',
    'Salon Preference (Completed Bookings),Men,Women,Unisex,Unclassified,Total'
  ];

  for (const row of report.salonPreferences) {
    lines.push(
      `${row.group},${row.men} (${row.menPct}%),${row.women} (${row.womenPct}%),${row.unisex} (${row.unisexPct}%),${row.unclassified} (${row.unclassifiedPct}%),${row.total}`
    );
  }

  return lines.join('\n');
}
