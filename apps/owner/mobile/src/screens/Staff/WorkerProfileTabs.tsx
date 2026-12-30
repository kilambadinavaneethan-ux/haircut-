import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatMonthsExperience,
  formatWorkerRoleLabel,
  type ProfessionalProfileLookupResult
} from '@quickcut/shared';
import { AppText, Button, Card, DetailRow, SalonLogo, StatusPill, useTheme } from '@quickcut/ui';

export type WorkerProfileTabKey = 'overview' | 'skills' | 'history' | 'reviews';

interface WorkerProfileTabsProps {
  tab: WorkerProfileTabKey;
  data: ProfessionalProfileLookupResult;
  requestingAccess: boolean;
  onRequestAccess: () => void;
}

function ProgressBar({ value, color }: { value: number | null | undefined; color: string }) {
  const theme = useTheme();
  const safe = value != null && Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  return (
    <View style={[styles.barTrack, { backgroundColor: theme.colors.surfaceSubtle }]}>
      {value != null ? (
        <View style={[styles.barFill, { width: `${safe}%`, backgroundColor: color }]} />
      ) : null}
    </View>
  );
}

function MetricBarRow({ label, value }: { label: string; value: number | null | undefined }) {
  const theme = useTheme();
  return (
    <View style={styles.metricRow}>
      <View style={styles.metricHeader}>
        <AppText variant="caption" color="secondary">
          {label}
        </AppText>
        <AppText variant="caption" weight="700">
          {value != null ? `${Math.round(value)}%` : 'Insufficient data'}
        </AppText>
      </View>
      <ProgressBar value={value} color={theme.colors.accent} />
    </View>
  );
}

function formatDateLabel(iso: string | null | undefined): string {
  if (!iso) return 'Present';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

function formatPeriodDuration(joinedAt: string, leftAt: string | null): string {
  const s = Date.parse(joinedAt);
  const e = leftAt ? Date.parse(leftAt) : Date.now();
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return '—';
  const months = Math.floor((e - s) / (86400_000 * 30.4375));
  return formatMonthsExperience(months);
}

export function WorkerProfileTabs({
  tab,
  data,
  requestingAccess,
  onRequestAccess
}: WorkerProfileTabsProps) {
  const theme = useTheme();
  const vis = data.visibility;
  const ov = data.overview;
  const worker = data.worker;
  const skills = data.skills ?? [];
  const history = data.history ?? [];
  const reviews = data.reviews ?? [];
  const dist = data.rating_distribution ?? {};

  if (tab === 'overview') {
    if (data.stats_unavailable) {
      return (
        <Card style={styles.restrictedCard}>
          <Ionicons name="cloud-offline-outline" size={24} color={theme.colors.textMuted} />
          <AppText variant="body" weight="700">
            Unable to load performance statistics.
          </AppText>
          <AppText variant="caption" color="secondary" align="center">
            Basic profile details are still available. Tap Retry above to reload statistics.
          </AppText>
        </Card>
      );
    }

    if (!vis?.performance || !ov) {
      return (
        <Card style={styles.restrictedCard}>
          <Ionicons name="lock-closed-outline" size={24} color={theme.colors.accent} />
          <AppText variant="body" weight="700">
            Performance Summary Private
          </AppText>
          <AppText variant="caption" color="secondary" align="center">
            This professional keeps detailed metrics private. Request access to review their full
            record.
          </AppText>
          <Button
            label={
              data.access_status === 'pending'
                ? 'Access Request Pending'
                : 'Request Full Profile Access'
            }
            variant="outline"
            size="sm"
            loading={requestingAccess}
            disabled={data.access_status === 'pending' || requestingAccess}
            onPress={onRequestAccess}
          />
        </Card>
      );
    }

    return (
      <View style={styles.stack}>
        <Card style={styles.section}>
          <AppText variant="caption" weight="800" color="secondary">
            PERFORMANCE BREAKDOWN
          </AppText>
          <MetricBarRow label="Service quality" value={ov.service_quality_pct} />
          <MetricBarRow label="Customer satisfaction" value={ov.overall_satisfaction_pct} />
          <MetricBarRow label="Professional behaviour" value={ov.behaviour_pct} />
          <MetricBarRow label="Hygiene" value={ov.hygiene_pct} />
          <MetricBarRow label="Recommendation rate" value={ov.recommendation_pct} />
        </Card>

        <Card style={styles.section}>
          <AppText variant="caption" weight="800" color="secondary">
            REPEAT CUSTOMER RATIO
          </AppText>
          <View style={styles.repeatGrid}>
            <View style={[styles.repeatBox, { borderColor: theme.colors.border }]}>
              <AppText variant="heading" weight="800" color="accent">
                {ov.repeat_customer_ratio != null
                  ? `${Math.round(ov.repeat_customer_ratio)}%`
                  : '—'}
              </AppText>
              <AppText variant="micro" color="secondary">
                Lifetime
              </AppText>
            </View>
            <View style={[styles.repeatBox, { borderColor: theme.colors.border }]}>
              <AppText variant="heading" weight="800">
                {ov.repeat_90d_ratio != null ? `${Math.round(ov.repeat_90d_ratio)}%` : '—'}
              </AppText>
              <AppText variant="micro" color="secondary">
                Last 90d
              </AppText>
            </View>
            <View style={[styles.repeatBox, { borderColor: theme.colors.border }]}>
              <AppText variant="heading" weight="800">
                {ov.repeat_current_salon_ratio != null
                  ? `${Math.round(ov.repeat_current_salon_ratio)}%`
                  : '—'}
              </AppText>
              <AppText variant="micro" color="secondary">
                Your Salon
              </AppText>
            </View>
          </View>
          <DetailRow label="Unique customers" value={String(ov.unique_customers)} />
          <DetailRow label="Returning customers" value={String(ov.repeat_customers)} />
          <DetailRow
            label="Avg visits / customer"
            value={
              ov.avg_visits_per_customer != null
                ? String(ov.avg_visits_per_customer)
                : 'Insufficient data'
            }
            isLast
          />
        </Card>

        <Card style={styles.section}>
          <AppText variant="caption" weight="800" color="secondary">
            EXPERIENCE & ACTIVITY
          </AppText>
          <DetailRow
            label="Verified experience"
            value={formatMonthsExperience(worker?.verified_experience_months)}
          />
          {(worker?.self_declared_experience_months ?? 0) > 0 ? (
            <DetailRow
              label="Self-declared experience"
              value={formatMonthsExperience(worker?.self_declared_experience_months)}
            />
          ) : null}
          <DetailRow label="Completed visits" value={String(ov.completed_visits)} />
          <DetailRow label="Completed services" value={String(ov.completed_services)} />
          <DetailRow
            label="Avg service duration"
            value={
              ov.avg_service_minutes != null
                ? `${Math.round(ov.avg_service_minutes)} min`
                : 'Insufficient data'
            }
          />
          <DetailRow
            label="Unique salons worked"
            value={String(worker?.shops_worked ?? 0)}
            isLast
          />
        </Card>

        {(worker?.skills_tags?.length ?? 0) > 0 ? (
          <Card style={styles.section}>
            <AppText variant="caption" weight="800" color="secondary">
              SPECIALIZATIONS
            </AppText>
            <View style={styles.tagsRow}>
              {worker!.skills_tags.map(tag => (
                <StatusPill key={tag} label={tag} tone="accent" />
              ))}
            </View>
          </Card>
        ) : null}
      </View>
    );
  }

  if (tab === 'skills') {
    if (!vis?.skills) {
      return (
        <Card style={styles.restrictedCard}>
          <Ionicons name="lock-closed-outline" size={24} color={theme.colors.accent} />
          <AppText variant="body" weight="700">
            Skills Hidden
          </AppText>
          <AppText variant="caption" color="secondary" align="center">
            Request full profile access to view verified service skills.
          </AppText>
          <Button
            label={
              data.access_status === 'pending'
                ? 'Access Request Pending'
                : 'Request Full Profile Access'
            }
            variant="outline"
            size="sm"
            loading={requestingAccess}
            disabled={data.access_status === 'pending' || requestingAccess}
            onPress={onRequestAccess}
          />
        </Card>
      );
    }

    if (skills.length === 0) {
      return (
        <Card style={styles.restrictedCard}>
          <Ionicons name="cut-outline" size={24} color={theme.colors.textMuted} />
          <AppText variant="body" weight="700">
            No Verified Service Data Yet
          </AppText>
          <AppText variant="caption" color="secondary" align="center">
            Skill counts appear automatically after completed Trimmly services.
          </AppText>
        </Card>
      );
    }

    return (
      <View style={styles.stack}>
        {skills.map(sk => (
          <Card key={sk.service_name} style={styles.skillCard}>
            <View style={styles.skillHeader}>
              <AppText variant="body" weight="700" style={{ flex: 1 }}>
                {sk.service_name}
              </AppText>
              <StatusPill label={`${sk.completed_count} done`} tone="neutral" />
            </View>
            {sk.avg_rating != null ? (
              <View style={styles.inlineRatingRow}>
                <AppText variant="caption" color="secondary">
                  Rating: {sk.avg_rating.toFixed(1)}
                </AppText>
                <Ionicons name="star" size={12} color={theme.colors.accent} />
                {sk.performance_pct != null ? (
                  <AppText variant="caption" color="secondary">
                    · {Math.round(sk.performance_pct)}%
                  </AppText>
                ) : null}
              </View>
            ) : (
              <AppText variant="caption" color="secondary">
                Verified service count recorded · No individual service rating yet
              </AppText>
            )}
          </Card>
        ))}
      </View>
    );
  }

  if (tab === 'history') {
    if (!vis?.history) {
      return (
        <Card style={styles.restrictedCard}>
          <Ionicons name="lock-closed-outline" size={24} color={theme.colors.accent} />
          <AppText variant="body" weight="700">
            Employment History Restricted
          </AppText>
          <AppText variant="caption" color="secondary" align="center">
            Worker approval is required before viewing previous salons and employment duration.
          </AppText>
          <Button
            label={
              data.access_status === 'pending'
                ? 'Access Request Pending'
                : 'Request Full Profile Access'
            }
            variant="outline"
            size="sm"
            loading={requestingAccess}
            disabled={data.access_status === 'pending' || requestingAccess}
            onPress={onRequestAccess}
          />
        </Card>
      );
    }

    if (history.length === 0) {
      return (
        <Card style={styles.restrictedCard}>
          <Ionicons name="briefcase-outline" size={24} color={theme.colors.textMuted} />
          <AppText variant="body" weight="700">
            No Verified History Yet
          </AppText>
          <AppText variant="caption" color="secondary" align="center">
            Verified Trimmly salon assignments will appear here automatically.
          </AppText>
        </Card>
      );
    }

    return (
      <View style={styles.stack}>
        {history.map(item => (
          <Card key={item.id} style={styles.histCard}>
            <View style={styles.histHeader}>
              <SalonLogo name={item.shop_name} uri={item.shop_logo_url} size={40} />
              <View style={{ flex: 1, gap: 2 }}>
                <AppText variant="body" weight="700">
                  {item.shop_name}
                </AppText>
                <AppText variant="caption" color="secondary">
                  {formatWorkerRoleLabel(item.role)} ·{' '}
                  {formatPeriodDuration(item.joined_at, item.left_at)}
                </AppText>
              </View>
              <StatusPill
                label={
                  item.status === 'active'
                    ? 'Current'
                    : item.status === 'transferred'
                      ? 'Transferred'
                      : 'Past'
                }
                tone={item.status === 'active' ? 'success' : 'neutral'}
              />
            </View>
            <AppText variant="micro" color="muted">
              {formatDateLabel(item.joined_at)} – {formatDateLabel(item.left_at)}
            </AppText>
            <View style={styles.histStatsRow}>
              <AppText variant="caption" color="secondary">
                Visits: {item.verified_completed_services}
              </AppText>
              <View style={styles.inlineRatingRow}>
                <AppText variant="caption" color="secondary">
                  Rating:{' '}
                  {item.rating_during_employment != null
                    ? item.rating_during_employment.toFixed(1)
                    : '—'}
                </AppText>
                {item.rating_during_employment != null ? (
                  <Ionicons name="star" size={12} color={theme.colors.accent} />
                ) : null}
              </View>
            </View>
          </Card>
        ))}
      </View>
    );
  }

  // Reviews tab (anonymized — zero customer PII!)
  if (!vis?.performance) {
    return (
      <Card style={styles.restrictedCard}>
        <Ionicons name="lock-closed-outline" size={24} color={theme.colors.accent} />
        <AppText variant="body" weight="700">
          Reviews Hidden
        </AppText>
        <Button
          label={
            data.access_status === 'pending'
              ? 'Access Request Pending'
              : 'Request Full Profile Access'
          }
          variant="outline"
          size="sm"
          loading={requestingAccess}
          disabled={data.access_status === 'pending' || requestingAccess}
          onPress={onRequestAccess}
        />
      </Card>
    );
  }

  const totalDist = ['5', '4', '3', '2', '1'].reduce((s, k) => s + Number(dist[k] ?? 0), 0);

  return (
    <View style={styles.stack}>
      {totalDist > 0 ? (
        <Card style={styles.section}>
          <AppText variant="caption" weight="800" color="secondary">
            RATING DISTRIBUTION
          </AppText>
          {['5', '4', '3', '2', '1'].map(star => {
            const cnt = Number(dist[star] ?? 0);
            const pct = totalDist > 0 ? (cnt / totalDist) * 100 : 0;
            return (
              <View key={star} style={styles.distRow}>
                <View style={styles.distStarLabel}>
                  <AppText variant="caption" weight="700">
                    {star}
                  </AppText>
                  <Ionicons name="star" size={11} color={theme.colors.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <ProgressBar value={pct} color={theme.colors.accent} />
                </View>
                <AppText
                  variant="micro"
                  color="secondary"
                  style={{ width: 28, textAlign: 'right' }}
                >
                  {cnt}
                </AppText>
              </View>
            );
          })}
        </Card>
      ) : null}

      {reviews.length === 0 ? (
        <Card style={styles.restrictedCard}>
          <Ionicons name="chatbubble-ellipses-outline" size={24} color={theme.colors.textMuted} />
          <AppText variant="body" weight="700">
            No Verified Reviews Yet
          </AppText>
          <AppText variant="caption" color="secondary" align="center">
            Customer identities remain protected on all verified reviews.
          </AppText>
        </Card>
      ) : (
        reviews.map(rv => (
          <Card key={rv.id} style={styles.reviewCard}>
            <View style={styles.skillHeader}>
              <View style={styles.inlineRatingRow}>
                <AppText variant="body" weight="800" color="accent">
                  {rv.rating}.0
                </AppText>
                <Ionicons name="star" size={14} color={theme.colors.accent} />
              </View>
              <AppText variant="micro" color="muted">
                Verified Customer · {formatDateLabel(rv.created_at)}
              </AppText>
            </View>
            {rv.comment ? (
              <AppText variant="caption" color="primary">
                {rv.comment}
              </AppText>
            ) : null}
            <AppText variant="micro" color="secondary">
              Quality: {rv.service_quality ?? '—'} · Behaviour: {rv.professional_behaviour ?? '—'} ·
              Hygiene: {rv.hygiene ?? '—'}
            </AppText>
          </Card>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 10 },
  section: { gap: 8, padding: 14 },
  restrictedCard: { alignItems: 'center', gap: 8, padding: 20 },
  metricRow: { gap: 4 },
  metricHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  barTrack: { height: 6, borderRadius: 999, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 999 },
  repeatGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  repeatBox: {
    flex: 1,
    minWidth: 72,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
    gap: 2
  },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  skillCard: { gap: 4, padding: 12 },
  skillHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  inlineRatingRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 3 },
  histCard: { gap: 6, padding: 12 },
  histHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  histStatsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'center' },
  distRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  distStarLabel: { flexDirection: 'row', alignItems: 'center', gap: 2, minWidth: 28 },
  reviewCard: { gap: 6, padding: 12 }
});
