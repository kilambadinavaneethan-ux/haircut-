import React, { useEffect, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Card, useTheme } from '@quickcut/ui';
import { TrimlyLoader } from '../../components/loading';
import {
  fetchSalonQualityAnalysis,
  type SalonQualityAnalysis
} from '../../services/trustAndRewardsService';

interface ShopAnalysisSectionProps {
  shopId: string;
}

type AudienceScope = 'overall' | 'men' | 'women' | 'common';

export function ShopAnalysisSection({ shopId }: ShopAnalysisSectionProps) {
  const theme = useTheme();
  const [analysis, setAnalysis] = useState<SalonQualityAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [audience, setAudience] = useState<AudienceScope>('overall');
  const [showExplainer, setShowExplainer] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const res = await fetchSalonQualityAnalysis(shopId);
        if (!cancelled) setAnalysis(res);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [shopId]);

  if (loading) {
    return (
      <View style={styles.centerBox}>
        <TrimlyLoader
          type="inline"
          context="reviews"
          size={32}
          showMessage={false}
          colorOverride="#C9A968"
        />
        <AppText variant="caption" color="secondary">
          Loading Trimmly Analysis...
        </AppText>
      </View>
    );
  }

  if (!analysis) {
    return (
      <Card>
        <AppText variant="body" weight="700">
          New Salon
        </AppText>
        <AppText variant="caption" color="secondary" style={{ marginTop: 4 }}>
          Analysis will appear once verified customer visits and reviews are recorded.
        </AppText>
      </Card>
    );
  }

  const scorePct = analysis.trimlyScore !== null ? Math.round(analysis.trimlyScore) : null;

  const breakdownItems: { label: string; value: number | null; weight: string }[] = [
    { label: 'Service Quality', value: analysis.serviceQualityPct, weight: '25%' },
    { label: 'Hygiene & Cleanliness', value: analysis.hygienePct, weight: '15%' },
    { label: 'Staff Behaviour', value: analysis.staffBehaviourPct, weight: '10%' },
    { label: 'Value for Money', value: analysis.valueForMoneyPct, weight: '10%' },
    { label: 'Price Transparency', value: analysis.priceTransparencyPct, weight: '10%' },
    { label: 'Waiting Accuracy', value: analysis.waitingAccuracyPct, weight: '10%' },
    { label: 'Booking Reliability', value: analysis.bookingReliabilityPct, weight: '10%' },
    { label: 'Repeat Customer Ratio', value: analysis.repeatCustomerRatio, weight: '5%' },
    { label: 'Recommendation Rate', value: analysis.recommendationPct, weight: '5%' }
  ];

  return (
    <View style={styles.container}>
      {/* Audience Scope Switcher */}
      <View style={styles.audienceRow}>
        {(['overall', 'men', 'women', 'common'] as AudienceScope[]).map(scope => {
          const active = audience === scope;
          return (
            <TouchableOpacity
              key={scope}
              onPress={() => setAudience(scope)}
              style={[
                styles.audienceChip,
                {
                  backgroundColor: active
                    ? theme.mode === 'dark'
                      ? '#332721'
                      : '#381B15'
                    : theme.colors.surface,
                  borderColor: active
                    ? theme.mode === 'dark'
                      ? theme.colors.accent
                      : '#381B15'
                    : theme.colors.border
                }
              ]}
            >
              <AppText
                variant="caption"
                weight="600"
                style={{ color: active ? '#FFFFFF' : theme.colors.text }}
              >
                {scope === 'overall'
                  ? 'Overall'
                  : scope === 'men'
                    ? 'Men'
                    : scope === 'women'
                      ? 'Women'
                      : 'Common'}
              </AppText>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Trimmly Score Hero Card */}
      <View style={styles.heroCard}>
        <View style={styles.heroLeft}>
          <AppText variant="micro" weight="800" style={styles.heroEyebrow}>
            TRIMMLY SCORE
          </AppText>
          <AppText variant="heading" weight="800" style={styles.heroClass}>
            {analysis.classification}
          </AppText>
          <AppText variant="caption" style={styles.heroSub}>
            {analysis.starAverage !== null
              ? `${analysis.starAverage.toFixed(1)}/5`
              : 'No stars yet'}{' '}
            • {analysis.verifiedReviewCount} verified reviews
          </AppText>
          {analysis.nearbyComparison?.eligible && analysis.nearbyComparison.rank ? (
            <AppText variant="caption" style={styles.heroRank}>
              Rank #{analysis.nearbyComparison.rank} of {analysis.nearbyComparison.peerCount + 1}{' '}
              nearby salons
            </AppText>
          ) : null}
        </View>
        <View style={styles.scoreRing}>
          <AppText variant="heading" weight="800" style={styles.scoreText}>
            {scorePct !== null ? `${scorePct}%` : '—'}
          </AppText>
        </View>
      </View>

      {/* Badges */}
      {analysis.badges.length > 0 ? (
        <View style={styles.badgesWrap}>
          {analysis.badges.map(b => (
            <View key={b.badgeKey} style={styles.badgePill}>
              <Ionicons name="ribbon-outline" size={14} color="#381B15" />
              <AppText variant="caption" weight="700" style={{ color: '#381B15' }}>
                {b.label}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}

      {/* Operational & Retention Metrics */}
      <Card>
        <AppText variant="body" weight="700" style={{ marginBottom: 8 }}>
          Salon Performance ({analysis.periodDays}-Day Window)
        </AppText>
        <View style={styles.metricsGrid}>
          {[
            { label: 'Unique Customers', val: String(analysis.uniqueCustomers) },
            { label: 'Completed Visits', val: String(analysis.completedVisits) },
            {
              label: 'Repeat Ratio',
              val:
                analysis.repeatCustomerRatio !== null
                  ? `${Math.round(analysis.repeatCustomerRatio)}%`
                  : '—'
            },
            {
              label: 'Avg Wait Time',
              val:
                analysis.avgWaitMinutes !== null
                  ? `${Math.round(analysis.avgWaitMinutes)} min`
                  : '—'
            },
            {
              label: 'Avg Service Time',
              val:
                analysis.avgServiceMinutes !== null
                  ? `${Math.round(analysis.avgServiceMinutes)} min`
                  : '—'
            },
            {
              label: 'Booking Reliability',
              val:
                analysis.bookingReliabilityPct !== null
                  ? `${Math.round(analysis.bookingReliabilityPct)}%`
                  : '—'
            }
          ].map(m => (
            <View
              key={m.label}
              style={[styles.metricCell, { backgroundColor: theme.colors.surfaceMuted }]}
            >
              <AppText variant="subheading" weight="800">
                {m.val}
              </AppText>
              <AppText variant="micro" color="secondary">
                {m.label}
              </AppText>
            </View>
          ))}
        </View>
      </Card>

      {/* Weighted Breakdown */}
      <Card>
        <AppText variant="body" weight="700" style={{ marginBottom: 10 }}>
          Quality Breakdown
        </AppText>
        <View style={{ gap: 10 }}>
          {breakdownItems.map(item => {
            const pct = item.value !== null ? Math.round(item.value) : null;
            return (
              <View key={item.label} style={{ gap: 4 }}>
                <View style={styles.barHeader}>
                  <AppText variant="caption" weight="600">
                    {item.label} ({item.weight})
                  </AppText>
                  <AppText variant="caption" weight="700">
                    {pct !== null ? `${pct}%` : 'Insufficient data'}
                  </AppText>
                </View>
                <View style={[styles.barTrack, { backgroundColor: theme.colors.surfaceMuted }]}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        width: `${pct ?? 0}%`,
                        backgroundColor:
                          pct !== null && pct >= 80 ? theme.colors.ink : theme.colors.accent
                      }
                    ]}
                  />
                </View>
              </View>
            );
          })}
        </View>
      </Card>

      {/* Nearby Comparison */}
      <Card>
        <AppText variant="body" weight="700" style={{ marginBottom: 6 }}>
          Compare with nearby salons
        </AppText>
        {analysis.nearbyComparison?.eligible ? (
          <View style={{ gap: 6 }}>
            <View style={styles.compRow}>
              <AppText variant="caption" weight="700" style={{ flex: 1 }}>
                Metric
              </AppText>
              <AppText variant="caption" weight="700" style={{ width: 70, textAlign: 'right' }}>
                This Salon
              </AppText>
              <AppText variant="caption" weight="700" style={{ width: 85, textAlign: 'right' }}>
                Nearby Avg
              </AppText>
            </View>
            <View style={styles.compRow}>
              <AppText variant="caption" style={{ flex: 1 }}>
                Trimmly Score
              </AppText>
              <AppText variant="caption" weight="700" style={{ width: 70, textAlign: 'right' }}>
                {scorePct !== null ? `${scorePct}%` : '—'}
              </AppText>
              <AppText
                variant="caption"
                color="secondary"
                style={{ width: 85, textAlign: 'right' }}
              >
                {analysis.nearbyComparison.avgTrimlyScore !== null
                  ? `${Math.round(analysis.nearbyComparison.avgTrimlyScore)}%`
                  : '—'}
              </AppText>
            </View>
            <View style={styles.compRow}>
              <AppText variant="caption" style={{ flex: 1 }}>
                Customer Rating
              </AppText>
              <AppText variant="caption" weight="700" style={{ width: 70, textAlign: 'right' }}>
                {analysis.starAverage !== null ? analysis.starAverage.toFixed(1) : '—'}
              </AppText>
              <AppText
                variant="caption"
                color="secondary"
                style={{ width: 85, textAlign: 'right' }}
              >
                {analysis.nearbyComparison.avgStarRating !== null
                  ? analysis.nearbyComparison.avgStarRating.toFixed(1)
                  : '—'}
              </AppText>
            </View>
            <View style={styles.compRow}>
              <AppText variant="caption" style={{ flex: 1 }}>
                Repeat Customers
              </AppText>
              <AppText variant="caption" weight="700" style={{ width: 70, textAlign: 'right' }}>
                {analysis.repeatCustomerRatio !== null
                  ? `${Math.round(analysis.repeatCustomerRatio)}%`
                  : '—'}
              </AppText>
              <AppText
                variant="caption"
                color="secondary"
                style={{ width: 85, textAlign: 'right' }}
              >
                {analysis.nearbyComparison.avgRepeatRatioPct !== null
                  ? `${Math.round(analysis.nearbyComparison.avgRepeatRatioPct)}%`
                  : '—'}
              </AppText>
            </View>
          </View>
        ) : (
          <AppText variant="caption" color="secondary">
            At least 5 comparable nearby salons are required before displaying public comparative
            rankings.
          </AppText>
        )}
      </Card>

      {/* Explainer Button */}
      <TouchableOpacity onPress={() => setShowExplainer(v => !v)} style={styles.explainerBtn}>
        <Ionicons name="information-circle-outline" size={16} color={theme.colors.ink} />
        <AppText variant="caption" weight="700" style={{ color: theme.colors.ink }}>
          How is the Trimmly Score calculated?
        </AppText>
      </TouchableOpacity>
      {showExplainer ? (
        <Card>
          <AppText variant="caption" color="secondary">
            The Trimmly Score combines verified customer ratings (service, hygiene, staff behaviour,
            value), price transparency, waiting-time accuracy, booking reliability, repeat customer
            ratio, and recommendation rate over a rolling {analysis.periodDays}-day window. Missing
            metrics are never penalized as zero.
          </AppText>
        </Card>
      ) : null}

      {analysis.calculatedAt ? (
        <AppText variant="micro" color="muted" align="center">
          Last updated: {new Date(analysis.calculatedAt).toLocaleDateString()}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  centerBox: { paddingVertical: 28, alignItems: 'center', gap: 8 },
  audienceRow: { flexDirection: 'row', gap: 8 },
  audienceChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1 },
  heroCard: {
    backgroundColor: '#381B15',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#C9A968',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12
  },
  heroLeft: { flex: 1, gap: 4 },
  heroEyebrow: { color: '#C9A968', letterSpacing: 1 },
  heroClass: { color: '#FFFFFF' },
  heroSub: { color: '#FAF8F3', opacity: 0.9 },
  heroRank: { color: '#C9A968', marginTop: 2 },
  scoreRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 4,
    borderColor: '#C9A968',
    backgroundColor: 'rgba(201,169,104,0.14)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  scoreText: { color: '#FFFFFF' },
  badgesWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F6EFE2',
    borderColor: '#C9A968',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14
  },
  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metricCell: { width: '48%', padding: 10, borderRadius: 10, gap: 2 },
  barHeader: { flexDirection: 'row', justifyContent: 'space-between' },
  barTrack: { height: 7, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 4 },
  compRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  explainerBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 }
});
