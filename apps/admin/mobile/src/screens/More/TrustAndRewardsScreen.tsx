import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type AdminSubrole,
  DEFAULT_SALON_SCORE_WEIGHTS,
  DEFAULT_STAFF_SCORE_WEIGHTS,
  getSupabaseClient,
  hasAdminPermission,
  sanitizeDiagnosticText,
  validateWeightsTotal100
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  Screen,
  StatusPill,
  useTabBarHeight,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';

interface TrustAndRewardsScreenProps {
  adminScope: AdminSubrole | null;
  bottomInset: number;
  onBack: () => void;
}

type TrustSectionTab = 'overview' | 'reviews' | 'rewards' | 'scoring';

export function TrustAndRewardsScreen({
  adminScope,
  bottomInset,
  onBack
}: TrustAndRewardsScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const [tab, setTab] = useState<TrustSectionTab>('overview');
  const [loading, setLoading] = useState(true);
  const [avgScore, setAvgScore] = useState<number | null>(null);
  const [reviewCount, setReviewCount] = useState(0);
  const [flaggedCount, setFlaggedCount] = useState(0);
  const [pendingClaimsCount, setPendingClaimsCount] = useState(0);
  const [issuedCreditsTotal, setIssuedCreditsTotal] = useState(0);

  const [reviews, setReviews] = useState<
    {
      id: string;
      rating: number;
      comment: string | null;
      moderation_status: string;
      fraud_risk: string;
      created_at: string;
      shop?: { name?: string } | null;
    }[]
  >([]);
  const [rules, setRules] = useState<
    { rule_key: string; label: string; enabled: boolean; reward_credits: number }[]
  >([]);
  const [scoringVersion, setScoringVersion] = useState<{
    version_number: number;
    bayesian_confidence_m: number;
    analysis_period_days: number;
    salon_weights: Record<string, number>;
  } | null>(null);

  const canModerate = hasAdminPermission(adminScope, 'reviews.moderate');
  const canConfigureRewards = hasAdminPermission(adminScope, 'rewards.configure');
  const canConfigureScoring = hasAdminPermission(adminScope, 'scoring.configure');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = getSupabaseClient();
      const [scoresRes, revsRes, claimsRes, rulesRes, cfgRes] = await Promise.all([
        supabase.from('salon_quality_scores').select('trimly_score'),
        supabase
          .from('shop_reviews')
          .select(
            'id, rating, comment, moderation_status, fraud_risk, created_at, shop:shops(name)'
          )
          .order('created_at', { ascending: false })
          .limit(30),
        supabase.from('review_reward_claims').select('status, credits_awarded'),
        supabase
          .from('reward_earning_rules')
          .select('rule_key, label, enabled, reward_credits')
          .order('rule_key'),
        supabase
          .from('scoring_configuration_versions')
          .select('version_number, bayesian_confidence_m, analysis_period_days, salon_weights')
          .eq('status', 'published')
          .order('version_number', { ascending: false })
          .limit(1)
          .maybeSingle()
      ]);

      const scoreVals = Array.isArray(scoresRes.data)
        ? scoresRes.data
            .map((r: { trimly_score?: number | null }) => r.trimly_score)
            .filter((v): v is number => typeof v === 'number')
        : [];
      setAvgScore(
        scoreVals.length > 0
          ? Math.round(scoreVals.reduce((a, b) => a + b, 0) / scoreVals.length)
          : null
      );

      const revList = Array.isArray(revsRes.data) ? (revsRes.data as typeof reviews) : [];
      setReviews(revList);
      setReviewCount(revList.length);
      setFlaggedCount(revList.filter(r => r.moderation_status === 'flagged').length);

      const claimList = Array.isArray(claimsRes.data)
        ? (claimsRes.data as { status: string; credits_awarded: number }[])
        : [];
      setPendingClaimsCount(
        claimList.filter(c => c.status === 'pending_verification' || c.status === 'held').length
      );
      setIssuedCreditsTotal(
        claimList
          .filter(c => c.status === 'issued')
          .reduce((sum, c) => sum + Number(c.credits_awarded ?? 0), 0)
      );

      setRules(Array.isArray(rulesRes.data) ? (rulesRes.data as typeof rules) : []);
      if (cfgRes.data) {
        setScoringVersion(cfgRes.data as typeof scoringVersion);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleModerate = async (
    reviewId: string,
    status: 'visible' | 'flagged' | 'hidden',
    reverseReward: boolean
  ) => {
    if (!canModerate) {
      trimlyAlert('Permission Denied', 'Review moderation permission required.');
      return;
    }
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.rpc('admin_moderate_review_v2', {
        p_review_id: reviewId,
        p_status: status,
        p_reason: `Admin moderation set to ${status}`,
        p_reverse_reward: reverseReward
      } as never);
      if (error) throw error;
      await loadAll();
    } catch (err) {
      trimlyAlert('Moderation failed', sanitizeDiagnosticText(err));
    }
  };

  const handlePublishDefaultWeights = async () => {
    if (!canConfigureScoring) {
      trimlyAlert('Permission Denied', 'Super Admin scoring configuration permission required.');
      return;
    }
    const weights =
      scoringVersion?.salon_weights ??
      (DEFAULT_SALON_SCORE_WEIGHTS as unknown as Record<string, number>);
    if (!validateWeightsTotal100(weights)) {
      trimlyAlert('Invalid Weights', 'All salon scoring weights must total exactly 100%.');
      return;
    }
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.rpc('admin_publish_scoring_config', {
        p_salon_weights: weights,
        p_staff_weights: DEFAULT_STAFF_SCORE_WEIGHTS,
        p_bayesian_m: scoringVersion?.bayesian_confidence_m ?? 20,
        p_period_days: scoringVersion?.analysis_period_days ?? 90
      } as never);
      if (error) throw error;
      trimlyAlert('Published', 'New scoring configuration version published.');
      await loadAll();
    } catch (err) {
      trimlyAlert('Publish failed', sanitizeDiagnosticText(err));
    }
  };

  return (
    <Screen scroll bottomPadding={tabBarHeight + bottomInset + 24} edges={['left', 'right']}>
      <View style={styles.topHeader}>
        <Pressable onPress={onBack} hitSlop={8} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </Pressable>
        <AppText variant="heading" weight="800" style={styles.headerTitle}>
          Trust, Rewards & Analysis
        </AppText>
      </View>

      {/* Segmented Tabs */}
      <View style={styles.tabsRow}>
        {(
          [
            { key: 'overview', label: 'Overview' },
            { key: 'reviews', label: 'Reviews' },
            { key: 'rewards', label: 'Rewards' },
            { key: 'scoring', label: 'Scoring' }
          ] as { key: TrustSectionTab; label: string }[]
        ).map(item => {
          const active = tab === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setTab(item.key)}
              style={[
                styles.tabChip,
                {
                  backgroundColor: active ? theme.colors.ink : theme.colors.surface,
                  borderColor: active ? theme.colors.ink : theme.colors.border
                }
              ]}
            >
              <AppText
                variant="caption"
                weight="700"
                style={{ color: active ? theme.colors.onInk : theme.colors.text }}
              >
                {item.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      {loading ? (
        <View style={{ paddingVertical: 28, alignItems: 'center' }}>
          <ActivityIndicator size="small" color={theme.colors.accent} />
        </View>
      ) : null}

      {!loading && tab === 'overview' ? (
        <View style={{ gap: 10 }}>
          <View style={styles.grid}>
            {[
              { label: 'Platform Avg Score', val: avgScore !== null ? `${avgScore}%` : '—' },
              { label: 'Recent Reviews', val: String(reviewCount) },
              { label: 'Flagged Reviews', val: String(flaggedCount) },
              { label: 'Pending Rewards', val: String(pendingClaimsCount) },
              { label: 'Credits Issued', val: `${issuedCreditsTotal} Cr` }
            ].map(m => (
              <Card key={m.label} style={styles.metricCard}>
                <AppText variant="heading" weight="800">
                  {m.val}
                </AppText>
                <AppText variant="micro" color="secondary">
                  {m.label}
                </AppText>
              </Card>
            ))}
          </View>
        </View>
      ) : null}

      {!loading && tab === 'reviews' ? (
        <View style={{ gap: 10 }}>
          {reviews.length === 0 ? (
            <Card>
              <AppText variant="caption" color="secondary">
                No customer reviews found.
              </AppText>
            </Card>
          ) : (
            reviews.map(r => {
              const starCount = Math.max(0, Math.min(5, Math.round(r.rating || 0)));
              return (
                <Card key={r.id}>
                  <View style={styles.reviewHeaderRow}>
                    <View style={styles.reviewHeaderLeft}>
                      <AppText
                        variant="body"
                        weight="700"
                        numberOfLines={2}
                        style={styles.reviewSalonName}
                      >
                        {r.shop?.name ?? 'Salon'}
                      </AppText>
                      <View
                        style={styles.starsRow}
                        accessible
                        accessibilityLabel={`${starCount} out of 5 stars`}
                      >
                        {Array.from({ length: starCount }).map((_, idx) => (
                          <Ionicons
                            key={idx}
                            name="star"
                            size={13}
                            color={theme.colors.accent}
                          />
                        ))}
                      </View>
                    </View>
                    <View style={styles.statusWrap}>
                      <StatusPill
                        label={r.moderation_status}
                        tone={
                          r.moderation_status === 'visible'
                            ? 'success'
                            : r.moderation_status === 'flagged'
                              ? 'warning'
                              : 'danger'
                        }
                      />
                    </View>
                  </View>
                  {r.comment ? (
                    <AppText variant="caption" color="secondary" style={{ marginTop: 4 }}>
                      {r.comment}
                    </AppText>
                  ) : null}
                  <AppText variant="micro" color="muted" style={{ marginTop: 4 }}>
                    Fraud Risk: {r.fraud_risk.toUpperCase()} •{' '}
                    {new Date(r.created_at).toLocaleDateString()}
                  </AppText>
                  {canModerate ? (
                    <View style={styles.moderateActions}>
                      <Button
                        label="Approve"
                        size="sm"
                        onPress={() => void handleModerate(r.id, 'visible', false)}
                      />
                      <Button
                        label="Hide & Reverse"
                        size="sm"
                        variant="outline"
                        onPress={() => void handleModerate(r.id, 'hidden', true)}
                      />
                    </View>
                  ) : null}
                </Card>
              );
            })
          )}
        </View>
      ) : null}

      {!loading && tab === 'rewards' ? (
        <View style={{ gap: 10 }}>
          <Card>
            <AppText variant="body" weight="700" style={{ marginBottom: 6 }}>
              Credit Earning Rules
            </AppText>
            {rules.map(rule => (
              <View
                key={rule.rule_key}
                style={[styles.ruleRow, { borderColor: theme.colors.border }]}
              >
                <View style={{ flex: 1 }}>
                  <AppText variant="body" weight="600">
                    {rule.label}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    {rule.reward_credits} Credits
                  </AppText>
                </View>
                <Switch value={rule.enabled} disabled={!canConfigureRewards} />
              </View>
            ))}
          </Card>
        </View>
      ) : null}

      {!loading && tab === 'scoring' ? (
        <Card>
          <AppText variant="body" weight="700" style={{ marginBottom: 6 }}>
            Scoring Configuration (v{scoringVersion?.version_number ?? 1})
          </AppText>
          <AppText variant="caption" color="secondary" style={{ marginBottom: 8 }}>
            Period: {scoringVersion?.analysis_period_days ?? 90} days • Bayesian m:{' '}
            {scoringVersion?.bayesian_confidence_m ?? 20}
          </AppText>
          {Object.entries(
            scoringVersion?.salon_weights ??
              (DEFAULT_SALON_SCORE_WEIGHTS as unknown as Record<string, number>)
          ).map(([k, v]) => (
            <View key={k} style={styles.rowBetween}>
              <AppText variant="caption" style={styles.flexLabel}>
                {k.replace(/_/g, ' ')}
              </AppText>
              <AppText variant="caption" weight="700" style={styles.shrinkVal}>
                {v}%
              </AppText>
            </View>
          ))}
          {canConfigureScoring ? (
            <Button
              label="Publish Scoring Version"
              style={{ marginTop: 12 }}
              onPress={() => void handlePublishDefaultWeights()}
            />
          ) : null}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  headerTitle: { flex: 1, minWidth: 0 },
  backBtn: { padding: 4 },
  tabsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  tabChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metricCard: { flexGrow: 1, flexBasis: '46%', minWidth: 130 },
  reviewHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8
  },
  reviewHeaderLeft: {
    flex: 1,
    minWidth: 0,
    gap: 3
  },
  reviewSalonName: {
    flexShrink: 1
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2
  },
  statusWrap: {
    flexShrink: 0
  },
  moderateActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 3
  },
  flexLabel: { flex: 1, minWidth: 0 },
  shrinkVal: { flexShrink: 0, paddingLeft: 8, textAlign: 'right' },
  ruleRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1 }
});
