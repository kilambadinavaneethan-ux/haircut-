import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  calculateBayesianRating,
  calculateMaxRedeemableCredits,
  calculateRepeatCustomerMetrics,
  calculateStaffProfessionalScore,
  calculateTrimlyScore,
  classifyCustomerLoyalty,
  classifyTrimlyScore,
  computeNearbyComparison,
  creditsToPaise,
  DEFAULT_SALON_SCORE_WEIGHTS,
  getBudgetAlertLevel,
  hasAdminPermission,
  paiseToCredits,
  validateWeightsTotal100
} from '../src/index';

const ROOT_DIR = path.resolve(__dirname, '../../..');

test('Trimmly Score validates weights sum to 100% and normalizes missing metrics without 0/100 penalties', () => {
  assert.equal(
    validateWeightsTotal100(DEFAULT_SALON_SCORE_WEIGHTS as unknown as Record<string, number>),
    true
  );
  assert.equal(
    validateWeightsTotal100({
      ...DEFAULT_SALON_SCORE_WEIGHTS,
      service_quality: 40
    } as unknown as Record<string, number>),
    false
  );

  assert.throws(() =>
    calculateTrimlyScore(
      { serviceQualityPct: 90 },
      { ...DEFAULT_SALON_SCORE_WEIGHTS, service_quality: 50 },
      25
    )
  );

  // Full metrics -> 93%
  const full = calculateTrimlyScore(
    {
      serviceQualityPct: 94,
      hygienePct: 96,
      staffBehaviourPct: 92,
      valueForMoneyPct: 90,
      priceTransparencyPct: 95,
      waitingAccuracyPct: 90,
      bookingReliabilityPct: 95,
      repeatCustomerRatioPct: 80,
      recommendationRatePct: 96
    },
    DEFAULT_SALON_SCORE_WEIGHTS,
    50
  );
  assert.equal(full.roundedScore, 93);
  assert.equal(full.classification, 'Excellent');

  // Partial metrics (missing optional metrics are excluded, not scored as 0)
  const partial = calculateTrimlyScore(
    { serviceQualityPct: 90, hygienePct: 90 },
    DEFAULT_SALON_SCORE_WEIGHTS,
    25
  );
  assert.equal(partial.roundedScore, 90);
  assert.equal(partial.coveragePct, 40);

  // New salon & insufficient data
  assert.equal(classifyTrimlyScore(null, 0), 'New Salon');
  assert.equal(classifyTrimlyScore(95, 5, 10), 'Insufficient Data');
});

test('Bayesian rating prevents 1-review salon from outranking established salons', () => {
  const oneFiveStar = calculateBayesianRating(1, 5.0, 20, 4.2);
  const established = calculateBayesianRating(100, 4.7, 20, 4.2);
  assert.ok(oneFiveStar !== null && established !== null);
  assert.ok(established > oneFiveStar);
});

test('Repeat customer ratio deduplicates multi-service visits and excludes cancelled/test visits', () => {
  const metrics = calculateRepeatCustomerMetrics([
    { customerId: 'c1', status: 'completed', visitGroupKey: 'v1' },
    { customerId: 'c1', status: 'completed', visitGroupKey: 'v1' }, // same visit deduplicated
    { customerId: 'c1', status: 'completed', visitGroupKey: 'v2' }, // 2nd visit
    { customerId: 'c2', status: 'completed', visitGroupKey: 'v3' }, // 1st visit
    { customerId: 'c3', status: 'cancelled', visitGroupKey: 'v4' }, // excluded
    { customerId: 'c4', status: 'completed', visitGroupKey: 'v5', isTestAccount: true } // excluded
  ]);
  assert.equal(metrics.completedVisits, 3);
  assert.equal(metrics.uniqueCustomers, 2);
  assert.equal(metrics.repeatCustomers, 1);
  assert.equal(metrics.repeatCustomerRatioPct, 50);

  assert.equal(classifyCustomerLoyalty(1), 'new');
  assert.equal(classifyCustomerLoyalty(3), 'returning');
  assert.equal(classifyCustomerLoyalty(7), 'loyal');
  assert.equal(classifyCustomerLoyalty(12), 'highly_loyal');
});

test('Reward credit conversion, redemption caps, and budget alerts behave deterministically', () => {
  assert.equal(creditsToPaise(10, 10), 100);
  assert.equal(creditsToPaise(50, 10), 500);
  assert.equal(paiseToCredits(500, 10), 50);

  const okRedeem = calculateMaxRedeemableCredits({
    availableCredits: 100,
    bookingAmountPaise: 25000,
    creditsPerInr: 10,
    minRedemptionCredits: 10,
    maxCreditsPerBooking: 50,
    maxDiscountPct: 25,
    minBookingPaise: 5000
  });
  assert.equal(okRedeem.eligible, true);
  assert.equal(okRedeem.maxCredits, 50);
  assert.equal(okRedeem.maxDiscountPaise, 500);

  const tooSmallBooking = calculateMaxRedeemableCredits({
    availableCredits: 100,
    bookingAmountPaise: 2000,
    creditsPerInr: 10,
    minRedemptionCredits: 10,
    maxCreditsPerBooking: 50,
    maxDiscountPct: 25,
    minBookingPaise: 5000
  });
  assert.equal(tooSmallBooking.eligible, false);

  assert.equal(getBudgetAlertLevel(200, 1000), 0);
  assert.equal(getBudgetAlertLevel(500, 1000), 50);
  assert.equal(getBudgetAlertLevel(750, 1000), 75);
  assert.equal(getBudgetAlertLevel(900, 1000), 90);
  assert.equal(getBudgetAlertLevel(1000, 1000), 100);
});

test('Staff professional score and nearby comparison (>= 5 peers) calculate accurately', () => {
  const staffScore = calculateStaffProfessionalScore({
    serviceQualityPct: 92,
    overallSatisfactionPct: 90,
    behaviourPct: 95,
    hygienePct: 94,
    repeatCustomerRatioPct: 60
  });
  assert.ok(staffScore !== null && staffScore > 85);

  const target = {
    shopId: 's0',
    name: 'Target',
    distanceKm: 0,
    trimlyScore: 93,
    starAverage: 4.7,
    avgWaitMinutes: 12,
    hygienePct: 94,
    standardHaircutPaise: 20000,
    repeatRatioPct: 65,
    recommendationPct: 95
  };

  // Fewer than 5 peers -> not eligible
  const tooFew = computeNearbyComparison(target, [{ ...target, shopId: 's1', trimlyScore: 80 }], 5);
  assert.equal(tooFew.eligible, false);

  // 5 peers -> eligible and ranked #1
  const peers = ['s1', 's2', 's3', 's4', 's5'].map(id => ({
    ...target,
    shopId: id,
    trimlyScore: 81,
    starAverage: 4.2
  }));
  const comp = computeNearbyComparison(target, peers, 5);
  assert.equal(comp.eligible, true);
  assert.equal(comp.rank, 1);
  assert.equal(comp.avgTrimlyScore, 81);
});

test('Admin RBAC enforces review_admin, read_only_analyst, finance_admin, and super_admin permissions', () => {
  assert.equal(hasAdminPermission('review_admin', 'reviews.moderate'), true);
  assert.equal(hasAdminPermission('review_admin', 'rewards.configure'), false);
  assert.equal(hasAdminPermission('read_only_analyst', 'trust.view'), true);
  assert.equal(hasAdminPermission('read_only_analyst', 'reviews.moderate'), false);
  assert.equal(hasAdminPermission('finance_admin', 'rewards.adjust'), true);
  assert.equal(hasAdminPermission('super_admin', 'scoring.configure'), true);
});

test('SQL migrations enforce uniqueness, lifetime rewards, and setup_all.sql parity', () => {
  const m2 = fs.readFileSync(
    path.join(
      ROOT_DIR,
      'supabase/migrations/20261217000002_trimly_trust_rewards_and_performance.sql'
    ),
    'utf8'
  );
  const m3 = fs.readFileSync(
    path.join(ROOT_DIR, 'supabase/migrations/20261217000003_trimly_scoring_and_staff_rpcs.sql'),
    'utf8'
  );
  const setupAll = fs.readFileSync(path.join(ROOT_DIR, 'supabase/setup_all.sql'), 'utf8');

  assert.ok(m2.includes('UNIQUE (customer_id, shop_id)'));
  assert.ok(m2.includes('uq_lifetime_first_review_reward'));
  assert.ok(m2.includes('uq_stylist_review_customer_professional'));
  assert.ok(m2.includes('CREATE OR REPLACE FUNCTION public.submit_verified_feedback'));
  assert.ok(m2.includes('CREATE OR REPLACE FUNCTION public.recalculate_salon_quality_score'));
  assert.ok(m2.includes('CREATE OR REPLACE FUNCTION public.admin_moderate_review_v2'));
  assert.ok(m3.includes('CREATE OR REPLACE FUNCTION public.recalculate_professional_score'));
  assert.ok(m3.includes('CREATE OR REPLACE FUNCTION public.owner_request_professional_access'));
  assert.ok(m3.includes('CREATE OR REPLACE FUNCTION public.staff_respond_profile_access'));
  assert.ok(setupAll.includes('20261217000002_trimly_trust_rewards_and_performance.sql'));
  assert.ok(setupAll.includes('20261217000003_trimly_scoring_and_staff_rpcs.sql'));
});
