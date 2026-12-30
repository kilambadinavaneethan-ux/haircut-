import {
  creditsToPaise,
  type FeedbackCategoriesInput,
  getSupabaseClient,
  type NearbySalonCandidate,
  computeNearbyComparison,
  sanitizeDiagnosticText
} from '@quickcut/shared';

export interface FeedbackRewardContext {
  rewardsEnabled: boolean;
  ruleEnabled: boolean;
  rewardCredits: number;
  creditsPerInr: number;
  rewardInrPaise: number;
  validityDays: number;
  holdingHours: number;
  currentCreditsBalance: number;
  existingReviewId: string | null;
  existingRating: number | null;
  existingComment: string | null;
  claimStatus: 'none' | 'pending_verification' | 'issued' | 'held' | 'rejected' | 'reversed';
}

export interface SubmitVerifiedFeedbackPayload {
  shopId: string;
  queueId?: string | null;
  appointmentId?: string | null;
  rating: number;
  comment: string;
  categories: FeedbackCategoriesInput;
  positiveTags: string[];
  negativeTags: string[];
  stylistRating?: {
    overall: number;
    service_quality?: number;
    communication?: number;
    hygiene?: number;
    behaviour?: number;
  } | null;
  serviceAudience?: 'men' | 'women' | 'unisex' | 'common';
  idempotencyKey: string;
}

export interface SubmitVerifiedFeedbackResult {
  ok: boolean;
  reviewId: string;
  isUpdate: boolean;
  rewardStatus: string;
  creditsAwarded: number;
  inrValuePaise: number;
}

export async function fetchFeedbackRewardContext(
  customerId: string,
  shopId: string
): Promise<FeedbackRewardContext> {
  const supabase = getSupabaseClient();

  const [settingsRes, ruleRes, policyRes, walletRes, reviewRes, claimRes] = await Promise.all([
    supabase.from('wallet_settings').select('feedback_rewards_enabled').eq('id', 1).maybeSingle(),
    supabase
      .from('reward_earning_rules')
      .select('enabled, reward_credits, holding_hours, expiry_days')
      .eq('rule_key', 'first_verified_review')
      .maybeSingle(),
    supabase
      .from('reward_policy_versions')
      .select('credits_per_inr, credit_validity_days')
      .eq('is_active', true)
      .order('version_number', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('customer_wallets')
      .select('credits_paise')
      .eq('customer_id', customerId)
      .eq('environment', 'live')
      .maybeSingle(),
    supabase
      .from('shop_reviews')
      .select('id, rating, comment')
      .eq('customer_id', customerId)
      .eq('shop_id', shopId)
      .maybeSingle(),
    supabase
      .from('review_reward_claims')
      .select('status')
      .eq('customer_id', customerId)
      .eq('shop_id', shopId)
      .eq('reward_type', 'first_verified_review')
      .maybeSingle()
  ]);

  const rewardsEnabled = Boolean(
    (settingsRes.data as { feedback_rewards_enabled?: boolean } | null)?.feedback_rewards_enabled ??
    false
  );
  const rule = ruleRes.data as {
    enabled?: boolean;
    reward_credits?: number;
    holding_hours?: number;
    expiry_days?: number;
  } | null;
  const policy = policyRes.data as {
    credits_per_inr?: number;
    credit_validity_days?: number;
  } | null;
  const creditsPerInr = Math.max(1, policy?.credits_per_inr ?? 10);
  const rewardCredits = Math.max(0, rule?.reward_credits ?? 10);
  const creditsPaise = (walletRes.data as { credits_paise?: number } | null)?.credits_paise ?? 0;
  const currentCreditsBalance = Math.floor((creditsPaise * creditsPerInr) / 100);
  const existingReview = reviewRes.data as {
    id?: string;
    rating?: number;
    comment?: string | null;
  } | null;
  const claim = claimRes.data as { status?: FeedbackRewardContext['claimStatus'] } | null;

  return {
    rewardsEnabled,
    ruleEnabled: Boolean(rule?.enabled ?? false),
    rewardCredits,
    creditsPerInr,
    rewardInrPaise: creditsToPaise(rewardCredits, creditsPerInr),
    validityDays: rule?.expiry_days ?? policy?.credit_validity_days ?? 90,
    holdingHours: rule?.holding_hours ?? 24,
    currentCreditsBalance,
    existingReviewId: existingReview?.id ?? null,
    existingRating: existingReview?.rating ?? null,
    existingComment: existingReview?.comment ?? null,
    claimStatus: claim?.status ?? 'none'
  };
}

export async function submitVerifiedFeedback(
  payload: SubmitVerifiedFeedbackPayload
): Promise<SubmitVerifiedFeedbackResult> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('submit_verified_feedback', {
    p_shop_id: payload.shopId,
    p_queue_id: payload.queueId ?? null,
    p_appointment_id: payload.appointmentId ?? null,
    p_rating: Math.round(payload.rating),
    p_comment: payload.comment.trim() || null,
    p_categories: payload.categories,
    p_positive_tags: payload.positiveTags,
    p_negative_tags: payload.negativeTags,
    p_stylist_rating: payload.stylistRating ?? null,
    p_service_audience: payload.serviceAudience ?? 'common',
    p_idempotency_key: payload.idempotencyKey
  } as never);

  if (error) {
    throw new Error(sanitizeDiagnosticText(error));
  }

  const res = (data ?? {}) as Record<string, unknown>;
  return {
    ok: Boolean(res.ok),
    reviewId: String(res.review_id ?? ''),
    isUpdate: Boolean(res.is_update),
    rewardStatus: String(res.reward_status ?? 'not_eligible'),
    creditsAwarded: Number(res.credits_awarded ?? 0),
    inrValuePaise: Number(res.inr_value_paise ?? 0)
  };
}

export interface SalonQualityAnalysis {
  shopId: string;
  trimlyScore: number | null;
  classification: string;
  starAverage: number | null;
  bayesianRating: number | null;
  verifiedReviewCount: number;
  uniqueCustomers: number;
  completedVisits: number;
  repeatCustomers: number;
  repeatCustomerRatio: number | null;
  returningCustomerShare: number | null;
  avgWaitMinutes: number | null;
  avgServiceMinutes: number | null;
  bookingReliabilityPct: number | null;
  priceTransparencyPct: number | null;
  waitingAccuracyPct: number | null;
  recommendationPct: number | null;
  serviceQualityPct: number | null;
  hygienePct: number | null;
  staffBehaviourPct: number | null;
  valueForMoneyPct: number | null;
  periodDays: number;
  calculatedAt: string | null;
  badges: { badgeKey: string; label: string; description: string }[];
  nearbyComparison: ReturnType<typeof computeNearbyComparison> | null;
}

export async function fetchSalonQualityAnalysis(
  shopId: string
): Promise<SalonQualityAnalysis | null> {
  const supabase = getSupabaseClient();

  // Trigger fresh calculation if no row exists yet
  let { data: scoreRow } = await supabase
    .from('salon_quality_scores')
    .select('*')
    .eq('shop_id', shopId)
    .maybeSingle();

  if (!scoreRow) {
    await supabase.rpc('recalculate_salon_quality_score', { p_shop_id: shopId } as never);
    const retry = await supabase
      .from('salon_quality_scores')
      .select('*')
      .eq('shop_id', shopId)
      .maybeSingle();
    scoreRow = retry.data;
  }

  if (!scoreRow) return null;
  const r = scoreRow as Record<string, unknown>;

  const { data: badgeRows } = await supabase
    .from('salon_badges')
    .select('badge_key, badge_configuration(label, description)')
    .eq('shop_id', shopId)
    .eq('is_active', true);

  const badges = Array.isArray(badgeRows)
    ? badgeRows.map((b: Record<string, unknown>) => {
        const cfg = b.badge_configuration as { label?: string; description?: string } | null;
        return {
          badgeKey: String(b.badge_key ?? ''),
          label: cfg?.label ?? String(b.badge_key ?? ''),
          description: cfg?.description ?? ''
        };
      })
    : [];

  // Fetch nearby peer scores for comparison
  const { data: peerRows } = await supabase
    .from('salon_quality_scores')
    .select(
      'shop_id, trimly_score, star_average, avg_wait_minutes, hygiene_pct, repeat_customer_ratio, recommendation_pct'
    )
    .neq('shop_id', shopId)
    .limit(25);

  const targetCandidate: NearbySalonCandidate = {
    shopId,
    name: '',
    distanceKm: 0,
    trimlyScore: r.trimly_score != null ? Number(r.trimly_score) : null,
    starAverage: r.star_average != null ? Number(r.star_average) : null,
    avgWaitMinutes: r.avg_wait_minutes != null ? Number(r.avg_wait_minutes) : null,
    hygienePct: r.hygiene_pct != null ? Number(r.hygiene_pct) : null,
    standardHaircutPaise: null,
    repeatRatioPct: r.repeat_customer_ratio != null ? Number(r.repeat_customer_ratio) : null,
    recommendationPct: r.recommendation_pct != null ? Number(r.recommendation_pct) : null
  };

  const peers: NearbySalonCandidate[] = Array.isArray(peerRows)
    ? peerRows.map((p: Record<string, unknown>) => ({
        shopId: String(p.shop_id),
        name: '',
        distanceKm: 5,
        trimlyScore: p.trimly_score != null ? Number(p.trimly_score) : null,
        starAverage: p.star_average != null ? Number(p.star_average) : null,
        avgWaitMinutes: p.avg_wait_minutes != null ? Number(p.avg_wait_minutes) : null,
        hygienePct: p.hygiene_pct != null ? Number(p.hygiene_pct) : null,
        standardHaircutPaise: null,
        repeatRatioPct: p.repeat_customer_ratio != null ? Number(p.repeat_customer_ratio) : null,
        recommendationPct: p.recommendation_pct != null ? Number(p.recommendation_pct) : null
      }))
    : [];

  const nearbyComparison = computeNearbyComparison(targetCandidate, peers, 5);

  return {
    shopId,
    trimlyScore: r.trimly_score != null ? Number(r.trimly_score) : null,
    classification: String(r.classification ?? 'New Salon'),
    starAverage: r.star_average != null ? Number(r.star_average) : null,
    bayesianRating: r.bayesian_rating != null ? Number(r.bayesian_rating) : null,
    verifiedReviewCount: Number(r.verified_review_count ?? 0),
    uniqueCustomers: Number(r.unique_customers ?? 0),
    completedVisits: Number(r.completed_visits ?? 0),
    repeatCustomers: Number(r.repeat_customers ?? 0),
    repeatCustomerRatio: r.repeat_customer_ratio != null ? Number(r.repeat_customer_ratio) : null,
    returningCustomerShare:
      r.returning_customer_share != null ? Number(r.returning_customer_share) : null,
    avgWaitMinutes: r.avg_wait_minutes != null ? Number(r.avg_wait_minutes) : null,
    avgServiceMinutes: r.avg_service_minutes != null ? Number(r.avg_service_minutes) : null,
    bookingReliabilityPct:
      r.booking_reliability_pct != null ? Number(r.booking_reliability_pct) : null,
    priceTransparencyPct:
      r.price_transparency_pct != null ? Number(r.price_transparency_pct) : null,
    waitingAccuracyPct: r.waiting_accuracy_pct != null ? Number(r.waiting_accuracy_pct) : null,
    recommendationPct: r.recommendation_pct != null ? Number(r.recommendation_pct) : null,
    serviceQualityPct: r.service_quality_pct != null ? Number(r.service_quality_pct) : null,
    hygienePct: r.hygiene_pct != null ? Number(r.hygiene_pct) : null,
    staffBehaviourPct: r.staff_behaviour_pct != null ? Number(r.staff_behaviour_pct) : null,
    valueForMoneyPct: r.value_for_money_pct != null ? Number(r.value_for_money_pct) : null,
    periodDays: Number(r.period_days ?? 90),
    calculatedAt: r.calculated_at ? String(r.calculated_at) : null,
    badges,
    nearbyComparison
  };
}
