// Trimmly Trust, Analysis, Feedback Rewards & Professional Performance Utilities

export const POSITIVE_FEEDBACK_TAGS = [
  'Professional service',
  'Clean salon',
  'Friendly staff',
  'Affordable pricing',
  'Fast service',
  'Excellent haircut',
  'Good privacy',
  'Women-friendly',
  'Family-friendly',
  'Well-maintained equipment',
  'Accurate waiting time'
] as const;

export const NEGATIVE_FEEDBACK_TAGS = [
  'Unexpected charges',
  'Poor hygiene',
  'Long waiting time',
  'Poor haircut',
  'Rude behaviour',
  'Appointment delay',
  'Incorrect information',
  'Poor communication',
  'Service unavailable',
  'Privacy concerns'
] as const;

export type QuickAnswer = 'yes' | 'no' | 'na';

export interface FeedbackCategoriesInput {
  service_quality?: number | null;
  hygiene?: number | null;
  staff_behaviour?: number | null;
  value_for_money?: number | null;
  waiting_experience?: number | null;
  price_correct?: QuickAnswer | null;
  wait_reasonable?: QuickAnswer | null;
  visit_again?: QuickAnswer | null;
  would_recommend?: QuickAnswer | null;
  info_accurate?: QuickAnswer | null;
}

export interface SalonScoreWeights {
  service_quality: number;
  hygiene: number;
  staff_behaviour: number;
  value_for_money: number;
  price_transparency: number;
  waiting_accuracy: number;
  booking_reliability: number;
  repeat_customer_ratio: number;
  recommendation_rate: number;
}

export const DEFAULT_SALON_SCORE_WEIGHTS: SalonScoreWeights = {
  service_quality: 25,
  hygiene: 15,
  staff_behaviour: 10,
  value_for_money: 10,
  price_transparency: 10,
  waiting_accuracy: 10,
  booking_reliability: 10,
  repeat_customer_ratio: 5,
  recommendation_rate: 5
};

export interface StaffScoreWeights {
  service_quality: number;
  overall_satisfaction: number;
  behaviour: number;
  hygiene: number;
  repeat_customer_ratio: number;
  punctuality: number;
  reliability: number;
}

export const DEFAULT_STAFF_SCORE_WEIGHTS: StaffScoreWeights = {
  service_quality: 35,
  overall_satisfaction: 20,
  behaviour: 15,
  hygiene: 10,
  repeat_customer_ratio: 10,
  punctuality: 5,
  reliability: 5
};

export type TrimlyClassification =
  | 'Outstanding'
  | 'Excellent'
  | 'Very Good'
  | 'Good'
  | 'Average'
  | 'Needs Improvement'
  | 'New Salon'
  | 'Insufficient Data';

export function validateWeightsTotal100(weights: Record<string, number>): boolean {
  const sum = Object.values(weights).reduce(
    (acc, val) => acc + (Number.isFinite(val) ? val : 0),
    0
  );
  return Math.round(sum * 100) === 10000;
}

export function classifyTrimlyScore(
  score: number | null,
  verifiedReviewCount: number,
  minPreliminaryReviews = 10
): TrimlyClassification {
  if (verifiedReviewCount <= 0) return 'New Salon';
  if (score === null || !Number.isFinite(score) || verifiedReviewCount < minPreliminaryReviews) {
    return 'Insufficient Data';
  }
  const rounded = Math.round(score);
  if (rounded >= 95) return 'Outstanding';
  if (rounded >= 90) return 'Excellent';
  if (rounded >= 80) return 'Very Good';
  if (rounded >= 70) return 'Good';
  if (rounded >= 60) return 'Average';
  return 'Needs Improvement';
}

export interface SalonMetricInputs {
  serviceQualityPct?: number | null;
  hygienePct?: number | null;
  staffBehaviourPct?: number | null;
  valueForMoneyPct?: number | null;
  priceTransparencyPct?: number | null;
  waitingAccuracyPct?: number | null;
  bookingReliabilityPct?: number | null;
  repeatCustomerRatioPct?: number | null;
  recommendationRatePct?: number | null;
}

/**
 * Weighted Trimmly Score over available metrics.
 * Missing metrics are excluded and remaining weights are proportionally normalized.
 * Never assigns 0 or 100 to missing metrics.
 */
export function calculateTrimlyScore(
  metrics: SalonMetricInputs,
  weights: SalonScoreWeights = DEFAULT_SALON_SCORE_WEIGHTS,
  verifiedReviewCount = 0,
  minPreliminaryReviews = 10
): {
  score: number | null;
  roundedScore: number | null;
  classification: TrimlyClassification;
  coveragePct: number;
} {
  if (!validateWeightsTotal100(weights as unknown as Record<string, number>)) {
    throw new Error('Scoring weights must total exactly 100%');
  }

  const pairs: [number | null | undefined, number][] = [
    [metrics.serviceQualityPct, weights.service_quality],
    [metrics.hygienePct, weights.hygiene],
    [metrics.staffBehaviourPct, weights.staff_behaviour],
    [metrics.valueForMoneyPct, weights.value_for_money],
    [metrics.priceTransparencyPct, weights.price_transparency],
    [metrics.waitingAccuracyPct, weights.waiting_accuracy],
    [metrics.bookingReliabilityPct, weights.booking_reliability],
    [metrics.repeatCustomerRatioPct, weights.repeat_customer_ratio],
    [metrics.recommendationRatePct, weights.recommendation_rate]
  ];

  let activeWeightSum = 0;
  let weightedSum = 0;
  for (const [val, w] of pairs) {
    if (typeof val === 'number' && Number.isFinite(val) && w > 0) {
      const clamped = Math.max(0, Math.min(100, val));
      weightedSum += clamped * w;
      activeWeightSum += w;
    }
  }

  if (verifiedReviewCount < minPreliminaryReviews || activeWeightSum <= 0) {
    return {
      score: null,
      roundedScore: null,
      classification: classifyTrimlyScore(null, verifiedReviewCount, minPreliminaryReviews),
      coveragePct: Math.round(activeWeightSum)
    };
  }

  const score = Math.round((weightedSum / activeWeightSum) * 100) / 100;
  const roundedScore = Math.round(score);
  return {
    score,
    roundedScore,
    classification: classifyTrimlyScore(score, verifiedReviewCount, minPreliminaryReviews),
    coveragePct: Math.round(activeWeightSum)
  };
}

export function calculateBayesianRating(
  verifiedReviews: number,
  actualAverage: number,
  confidenceWeightM = 20,
  comparableAverageC = 4.2
): number | null {
  if (verifiedReviews <= 0 || !Number.isFinite(actualAverage)) return null;
  const v = Math.max(0, verifiedReviews);
  const m = Math.max(1, confidenceWeightM);
  return Math.round(((v * actualAverage + m * comparableAverageC) / (v + m)) * 100) / 100;
}

export interface VisitRecordForRepeat {
  customerId: string | null | undefined;
  status: string;
  completedAt?: string | null;
  visitGroupKey?: string | null;
  isTestAccount?: boolean;
}

export function calculateRepeatCustomerMetrics(visits: readonly VisitRecordForRepeat[]): {
  completedVisits: number;
  uniqueCustomers: number;
  repeatCustomers: number;
  singleVisitCustomers: number;
  repeatCustomerRatioPct: number | null;
  avgVisitsPerCustomer: number | null;
} {
  const seenKeys = new Set<string>();
  const customerVisitCounts = new Map<string, number>();
  let completedVisits = 0;

  for (const v of visits) {
    if (v.status !== 'completed' || v.isTestAccount) continue;
    if (!v.customerId) continue;
    // Deduplicate multi-service or appointment->queue converted visits using visitGroupKey when provided
    if (v.visitGroupKey) {
      if (seenKeys.has(v.visitGroupKey)) continue;
      seenKeys.add(v.visitGroupKey);
    }
    completedVisits += 1;
    customerVisitCounts.set(v.customerId, (customerVisitCounts.get(v.customerId) ?? 0) + 1);
  }

  const uniqueCustomers = customerVisitCounts.size;
  if (uniqueCustomers === 0) {
    return {
      completedVisits: 0,
      uniqueCustomers: 0,
      repeatCustomers: 0,
      singleVisitCustomers: 0,
      repeatCustomerRatioPct: null,
      avgVisitsPerCustomer: null
    };
  }

  let repeatCustomers = 0;
  for (const count of customerVisitCounts.values()) {
    if (count >= 2) repeatCustomers += 1;
  }

  const singleVisitCustomers = uniqueCustomers - repeatCustomers;
  const repeatCustomerRatioPct = Math.round((repeatCustomers / uniqueCustomers) * 10000) / 100;
  const avgVisitsPerCustomer = Math.round((completedVisits / uniqueCustomers) * 100) / 100;

  return {
    completedVisits,
    uniqueCustomers,
    repeatCustomers,
    singleVisitCustomers,
    repeatCustomerRatioPct,
    avgVisitsPerCustomer
  };
}

export type CustomerLoyaltyTier = 'new' | 'returning' | 'loyal' | 'highly_loyal';

export function classifyCustomerLoyalty(
  lifetimeCompletedVisits: number,
  thresholds = { returning: 2, loyal: 5, highly_loyal: 10 }
): CustomerLoyaltyTier {
  if (lifetimeCompletedVisits >= thresholds.highly_loyal) return 'highly_loyal';
  if (lifetimeCompletedVisits >= thresholds.loyal) return 'loyal';
  if (lifetimeCompletedVisits >= thresholds.returning) return 'returning';
  return 'new';
}

export function creditsToPaise(credits: number, creditsPerInr = 10): number {
  if (!Number.isInteger(credits) || credits < 0) return 0;
  const rate = Math.max(1, Math.floor(creditsPerInr));
  return Math.round((credits / rate) * 100);
}

export function paiseToCredits(paise: number, creditsPerInr = 10): number {
  if (!Number.isInteger(paise) || paise < 0) return 0;
  const rate = Math.max(1, Math.floor(creditsPerInr));
  return Math.floor((paise * rate) / 100);
}

export function calculateMaxRedeemableCredits(params: {
  availableCredits: number;
  bookingAmountPaise: number;
  creditsPerInr: number;
  minRedemptionCredits: number;
  maxCreditsPerBooking: number;
  maxDiscountPct: number;
  minBookingPaise: number;
}): { eligible: boolean; maxCredits: number; maxDiscountPaise: number; reason?: string } {
  const {
    availableCredits,
    bookingAmountPaise,
    creditsPerInr,
    minRedemptionCredits,
    maxCreditsPerBooking,
    maxDiscountPct,
    minBookingPaise
  } = params;

  if (bookingAmountPaise < minBookingPaise || bookingAmountPaise <= 0) {
    return {
      eligible: false,
      maxCredits: 0,
      maxDiscountPaise: 0,
      reason: 'Booking amount below minimum'
    };
  }
  if (availableCredits < minRedemptionCredits) {
    return { eligible: false, maxCredits: 0, maxDiscountPaise: 0, reason: 'Insufficient credits' };
  }

  const maxPctPaise = Math.floor(
    (bookingAmountPaise * Math.min(100, Math.max(1, maxDiscountPct))) / 100
  );
  const maxPctCredits = paiseToCredits(maxPctPaise, creditsPerInr);
  const maxCredits = Math.min(availableCredits, maxCreditsPerBooking, maxPctCredits);

  if (maxCredits < minRedemptionCredits) {
    return {
      eligible: false,
      maxCredits: 0,
      maxDiscountPaise: 0,
      reason: 'Discount cap below minimum credits'
    };
  }

  return {
    eligible: true,
    maxCredits,
    maxDiscountPaise: creditsToPaise(maxCredits, creditsPerInr)
  };
}

export function getBudgetAlertLevel(spent: number, budget: number): 0 | 50 | 75 | 90 | 100 {
  if (budget <= 0) return 100;
  const pct = (spent / budget) * 100;
  if (pct >= 100) return 100;
  if (pct >= 90) return 90;
  if (pct >= 75) return 75;
  if (pct >= 50) return 50;
  return 0;
}

export function calculateStaffProfessionalScore(
  metrics: {
    serviceQualityPct?: number | null;
    overallSatisfactionPct?: number | null;
    behaviourPct?: number | null;
    hygienePct?: number | null;
    repeatCustomerRatioPct?: number | null;
    punctualityPct?: number | null;
    reliabilityPct?: number | null;
  },
  weights: StaffScoreWeights = DEFAULT_STAFF_SCORE_WEIGHTS
): number | null {
  if (!validateWeightsTotal100(weights as unknown as Record<string, number>)) {
    throw new Error('Staff scoring weights must total exactly 100%');
  }
  const pairs: [number | null | undefined, number][] = [
    [metrics.serviceQualityPct, weights.service_quality],
    [metrics.overallSatisfactionPct, weights.overall_satisfaction],
    [metrics.behaviourPct, weights.behaviour],
    [metrics.hygienePct, weights.hygiene],
    [metrics.repeatCustomerRatioPct, weights.repeat_customer_ratio],
    [metrics.punctualityPct, weights.punctuality],
    [metrics.reliabilityPct, weights.reliability]
  ];
  let wSum = 0;
  let valSum = 0;
  for (const [val, w] of pairs) {
    if (typeof val === 'number' && Number.isFinite(val) && w > 0) {
      valSum += Math.max(0, Math.min(100, val)) * w;
      wSum += w;
    }
  }
  if (wSum <= 0) return null;
  return Math.round((valSum / wSum) * 100) / 100;
}

export interface NearbySalonCandidate {
  shopId: string;
  name: string;
  distanceKm: number;
  trimlyScore: number | null;
  starAverage: number | null;
  avgWaitMinutes: number | null;
  hygienePct: number | null;
  standardHaircutPaise: number | null;
  repeatRatioPct: number | null;
  recommendationPct: number | null;
}

export function computeNearbyComparison(
  target: NearbySalonCandidate,
  peers: readonly NearbySalonCandidate[],
  minComparableSalons = 5
): {
  eligible: boolean;
  peerCount: number;
  rank: number | null;
  avgTrimlyScore: number | null;
  avgStarRating: number | null;
  avgWaitMinutes: number | null;
  avgHygienePct: number | null;
  avgHaircutPaise: number | null;
  avgRepeatRatioPct: number | null;
} {
  const validPeers = peers.filter(p => p.shopId !== target.shopId);
  if (validPeers.length < minComparableSalons) {
    return {
      eligible: false,
      peerCount: validPeers.length,
      rank: null,
      avgTrimlyScore: null,
      avgStarRating: null,
      avgWaitMinutes: null,
      avgHygienePct: null,
      avgHaircutPaise: null,
      avgRepeatRatioPct: null
    };
  }

  const avg = (vals: (number | null)[]) => {
    const clean = vals.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    if (clean.length === 0) return null;
    return Math.round((clean.reduce((a, b) => a + b, 0) / clean.length) * 100) / 100;
  };

  let rank: number | null = null;
  if (target.trimlyScore !== null) {
    const higherCount = validPeers.filter(p => (p.trimlyScore ?? -1) > target.trimlyScore!).length;
    rank = higherCount + 1;
  }

  return {
    eligible: true,
    peerCount: validPeers.length,
    rank,
    avgTrimlyScore: avg(validPeers.map(p => p.trimlyScore)),
    avgStarRating: avg(validPeers.map(p => p.starAverage)),
    avgWaitMinutes: avg(validPeers.map(p => p.avgWaitMinutes)),
    avgHygienePct: avg(validPeers.map(p => p.hygienePct)),
    avgHaircutPaise: avg(validPeers.map(p => p.standardHaircutPaise)),
    avgRepeatRatioPct: avg(validPeers.map(p => p.repeatRatioPct))
  };
}
