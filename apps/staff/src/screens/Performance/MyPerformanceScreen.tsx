import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Share,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatMonthsExperience,
  formatWorkerRoleLabel,
  getSupabaseClient,
  sanitizeDiagnosticText
} from '@quickcut/shared';
import {
  AppText,
  Avatar,
  Button,
  Card,
  ErrorBanner,
  Screen,
  StatusPill,
  useTabBarHeight,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';

interface MyPerformanceScreenProps {
  userId: string;
  staffName: string;
  currentShopName: string;
  currentRole: string;
}

type PeriodKey = 'today' | '7d' | '30d' | '90d' | 'year' | 'lifetime';

const PERIOD_OPTIONS: ReadonlyArray<{ key: PeriodKey; label: string }> = [
  { key: 'today', label: 'Today' },
  { key: '7d', label: '7 Days' },
  { key: '30d', label: '30 Days' },
  { key: '90d', label: '90 Days' },
  { key: 'year', label: 'Year' },
  { key: 'lifetime', label: 'Lifetime' }
];

interface PerformancePayload {
  success: boolean;
  message?: string;
  period: PeriodKey;
  timezone?: string;
  professional_id: string;
  professional_code: string;
  verified_since: string | null;
  designation: string | null;
  skills: string[];
  verified_experience_months: number;
  shops_worked: number;
  score: {
    professional_score: number | null;
    star_average: number | null;
    verified_review_count: number;
    completed_visits: number;
    completed_services: number;
    unique_customers: number;
    repeat_customers: number;
    repeat_customer_ratio: number | null;
    service_quality_pct: number | null;
    overall_satisfaction_pct: number | null;
    behaviour_pct: number | null;
    hygiene_pct: number | null;
    avg_service_minutes: number | null;
  };
  history: {
    id: string;
    shop_id: string;
    shop_name: string;
    role: string;
    joined_at: string;
    left_at: string | null;
    status: string;
    verified_completed_services: number;
    repeat_customer_ratio: number | null;
  }[];
  access_requests: {
    id: string;
    owner_name: string;
    shop_name: string | null;
    status: string;
    requested_at: string;
  }[];
}

interface RpcCaller {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
}

declare const __DEV__: boolean | undefined;

function logPerfDevDiagnostic(op: string, err: unknown): void {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.warn(`[Trimmly Staff Performance] ${op}:`, sanitizeDiagnosticText(err));
  }
}

export function MyPerformanceScreen({
  userId,
  staffName,
  currentShopName,
  currentRole
}: MyPerformanceScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const [period, setPeriod] = useState<PeriodKey>('lifetime');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<PerformancePayload | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPerformance = useCallback(
    async (targetPeriod: PeriodKey, isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setErrorMsg(null);

      try {
        const supabase = getSupabaseClient();
        const rpc = supabase as unknown as RpcCaller;
        const { data: rpcRes, error: rpcErr } = await rpc.rpc('get_my_performance_stats', {
          p_period: targetPeriod
        });

        if (!rpcErr && rpcRes && typeof rpcRes === 'object') {
          const parsed = rpcRes as Partial<PerformancePayload>;
          if (parsed.success === false) {
            setErrorMsg('Unable to load your performance. Please try again.');
            return;
          }
          if (parsed.professional_code) {
            setData({
              success: true,
              period: targetPeriod,
              timezone: parsed.timezone || 'Asia/Kolkata',
              professional_id: String(parsed.professional_id ?? ''),
              professional_code: String(parsed.professional_code),
              verified_since: parsed.verified_since ?? null,
              designation: parsed.designation ?? null,
              skills: Array.isArray(parsed.skills) ? parsed.skills : [],
              verified_experience_months: Number(parsed.verified_experience_months ?? 0),
              shops_worked: Number(parsed.shops_worked ?? 0),
              score: {
                professional_score: parsed.score?.professional_score ?? null,
                star_average: parsed.score?.star_average ?? null,
                verified_review_count: Number(parsed.score?.verified_review_count ?? 0),
                completed_visits: Number(parsed.score?.completed_visits ?? 0),
                completed_services: Number(parsed.score?.completed_services ?? 0),
                unique_customers: Number(parsed.score?.unique_customers ?? 0),
                repeat_customers: Number(parsed.score?.repeat_customers ?? 0),
                repeat_customer_ratio: parsed.score?.repeat_customer_ratio ?? null,
                service_quality_pct: parsed.score?.service_quality_pct ?? null,
                overall_satisfaction_pct: parsed.score?.overall_satisfaction_pct ?? null,
                behaviour_pct: parsed.score?.behaviour_pct ?? null,
                hygiene_pct: parsed.score?.hygiene_pct ?? null,
                avg_service_minutes: parsed.score?.avg_service_minutes ?? null
              },
              history: Array.isArray(parsed.history) ? parsed.history : [],
              access_requests: Array.isArray(parsed.access_requests) ? parsed.access_requests : []
            });
            return;
          }
        }

        if (rpcErr) {
          logPerfDevDiagnostic('get_my_performance_stats', rpcErr);
          const msg = (rpcErr.message || '').toLowerCase();
          const isMissing =
            rpcErr.code === 'PGRST202' ||
            rpcErr.code === '42883' ||
            msg.includes('could not find the function') ||
            msg.includes('does not exist');

          if (!isMissing) {
            setErrorMsg('Unable to load your performance. Please try again.');
            return;
          }
        }

        // Safe fallback using get_my_professional_profile() if the period RPC isn't deployed yet
        const { data: myProf, error: myProfErr } = await rpc.rpc('get_my_professional_profile');
        if (myProfErr || !myProf || typeof myProf !== 'object') {
          logPerfDevDiagnostic('get_my_professional_profile', myProfErr);
          setErrorMsg('Unable to load your performance. Please try again.');
          return;
        }
        const p = myProf as {
          success?: boolean;
          professional_id?: string;
          professional_code?: string;
          designation?: string | null;
          verified_experience_months?: number;
        };
        if (p.success === false || !p.professional_code) {
          setErrorMsg('Unable to load your performance. Please try again.');
          return;
        }

        setData({
          success: true,
          period: targetPeriod,
          timezone: 'Asia/Kolkata',
          professional_id: String(p.professional_id ?? ''),
          professional_code: String(p.professional_code),
          verified_since: null,
          designation: p.designation ?? null,
          skills: [],
          verified_experience_months: Number(p.verified_experience_months ?? 0),
          shops_worked: 0,
          score: {
            professional_score: null,
            star_average: null,
            verified_review_count: 0,
            completed_visits: 0,
            completed_services: 0,
            unique_customers: 0,
            repeat_customers: 0,
            repeat_customer_ratio: null,
            service_quality_pct: null,
            overall_satisfaction_pct: null,
            behaviour_pct: null,
            hygiene_pct: null,
            avg_service_minutes: null
          },
          history: [],
          access_requests: []
        });
      } catch (err) {
        logPerfDevDiagnostic('loadPerformance.catch', err);
        setErrorMsg('Unable to load your performance. Please try again.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [userId]
  );

  useEffect(() => {
    void loadPerformance(period);
  }, [loadPerformance, period]);

  const handleCopyWorkerId = () => {
    const code = data?.professional_code;
    if (!code) return;
    trimlyAlert('Trimmly Worker ID', code, [
      { text: 'Share / Copy', onPress: () => void Share.share({ message: code }) },
      { text: 'Close', style: 'cancel' }
    ]);
  };

  const handleAccessDecision = async (
    requestId: string,
    decision: 'approved' | 'rejected' | 'revoked'
  ) => {
    try {
      const rpc = getSupabaseClient() as unknown as RpcCaller;
      const { error } = await rpc.rpc('respond_professional_profile_access', {
        p_request_id: requestId,
        p_decision: decision
      });
      if (error) throw error;
      await loadPerformance(period);
    } catch (err) {
      logPerfDevDiagnostic('respond_professional_profile_access', err);
      trimlyAlert('Unable to update', 'Could not update profile access. Please try again.');
    }
  };

  const scorePct =
    data?.score?.professional_score != null
      ? Math.round(Number(data.score.professional_score))
      : null;
  const zeroVisits = (data?.score?.completed_visits ?? 0) === 0;
  const noRatings = (data?.score?.verified_review_count ?? 0) === 0;

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={() => void loadPerformance(period, true)}
      contentContainerStyle={{ paddingBottom: tabBarHeight + 28, gap: 12 }}
    >
      {/* Identity Header with full permanent Worker ID + Copy button */}
      <View style={styles.heroCard}>
        <Avatar name={staffName} size="lg" />
        <View style={{ flex: 1, gap: 3 }}>
          <AppText variant="subheading" weight="800" style={{ color: '#FFFFFF' }}>
            {staffName}
          </AppText>
          <View style={styles.workerIdRow}>
            <AppText variant="caption" selectable style={{ color: '#C9A968', fontWeight: '800' }}>
              {data?.professional_code || (loading ? 'Loading ID...' : 'Unavailable')}
            </AppText>
            {data?.professional_code ? (
              <Pressable
                onPress={handleCopyWorkerId}
                hitSlop={8}
                accessibilityLabel="Copy Worker ID"
                style={styles.copyBadge}
              >
                <Ionicons name="copy-outline" size={13} color="#C9A968" />
              </Pressable>
            ) : null}
          </View>
          <AppText variant="caption" style={{ color: '#FAF8F3', opacity: 0.9 }}>
            {formatWorkerRoleLabel(data?.designation || currentRole)} • {currentShopName}
          </AppText>
          {data?.verified_since ? (
            <AppText variant="micro" style={{ color: '#E7D7B7' }}>
              Verified since {new Date(data.verified_since).toLocaleDateString('en-IN')}
            </AppText>
          ) : null}
        </View>
        <View style={styles.scoreRing}>
          <AppText variant="heading" weight="800" style={{ color: '#FFFFFF' }}>
            {scorePct !== null ? `${scorePct}%` : '—'}
          </AppText>
          <AppText variant="micro" style={{ color: '#C9A968' }}>
            Score
          </AppText>
        </View>
      </View>

      {/* Functional 6-Period Date Filter */}
      <View style={styles.periodRow}>
        {PERIOD_OPTIONS.map(opt => {
          const active = period === opt.key;
          return (
            <TouchableOpacity
              key={opt.key}
              onPress={() => setPeriod(opt.key)}
              style={[
                styles.periodChip,
                {
                  backgroundColor: active ? '#381B15' : theme.colors.surface,
                  borderColor: active ? '#381B15' : theme.colors.border
                }
              ]}
            >
              <AppText
                variant="micro"
                weight="700"
                style={{ color: active ? '#FFFFFF' : theme.colors.text }}
              >
                {opt.label}
              </AppText>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading && !refreshing ? (
        <View style={{ paddingVertical: 24, alignItems: 'center' }}>
          <ActivityIndicator size="small" color="#C9A968" />
        </View>
      ) : errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void loadPerformance(period)} />
      ) : (
        <>
          {/* Empty/Insufficient data notice */}
          {zeroVisits && noRatings ? (
            <Card muted style={{ gap: 4 }}>
              <AppText variant="caption" weight="700">
                No performance records available yet.
              </AppText>
              <AppText variant="micro" color="secondary">
                Completed visits and verified reviews for this period will appear automatically.
              </AppText>
            </Card>
          ) : noRatings ? (
            <Card muted style={{ gap: 2 }}>
              <AppText variant="micro" color="secondary">
                No ratings yet for this period — professional score appears once verified feedback
                is submitted.
              </AppText>
            </Card>
          ) : null}

          {/* Performance Grid */}
          <Card>
            <AppText variant="body" weight="700" style={{ marginBottom: 8 }}>
              Professional Performance
            </AppText>
            <View style={styles.grid}>
              {[
                {
                  label: 'Star Rating',
                  val:
                    data?.score?.star_average != null
                      ? `${Number(data.score.star_average).toFixed(1)} ★`
                      : 'No ratings yet'
                },
                { label: 'Verified Reviews', val: String(data?.score?.verified_review_count ?? 0) },
                { label: 'Completed Visits', val: String(data?.score?.completed_visits ?? 0) },
                { label: 'Completed Services', val: String(data?.score?.completed_services ?? 0) },
                { label: 'Unique Customers', val: String(data?.score?.unique_customers ?? 0) },
                {
                  label: 'Repeat Ratio',
                  val:
                    data?.score?.repeat_customer_ratio != null
                      ? `${Number(data.score.repeat_customer_ratio).toFixed(1)}%`
                      : '—'
                },
                {
                  label: 'Experience',
                  val: formatMonthsExperience(data?.verified_experience_months ?? 0)
                },
                {
                  label: 'Salons Worked',
                  val: String(data?.shops_worked ?? data?.history.length ?? 0)
                }
              ].map(m => (
                <View
                  key={m.label}
                  style={[styles.cell, { backgroundColor: theme.colors.surfaceMuted }]}
                >
                  <AppText variant="subheading" weight="800" numberOfLines={1}>
                    {m.val}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    {m.label}
                  </AppText>
                </View>
              ))}
            </View>
          </Card>

          {data && data.skills.length > 0 ? (
            <Card>
              <AppText variant="body" weight="700" style={{ marginBottom: 8 }}>
                Specializations
              </AppText>
              <View style={styles.tagsWrap}>
                {data.skills.map(sk => (
                  <StatusPill key={sk} label={sk} tone="accent" />
                ))}
              </View>
            </Card>
          ) : null}

          {/* Employer Profile Access Requests */}
          {data && data.access_requests.length > 0 ? (
            <Card>
              <AppText variant="body" weight="700" style={{ marginBottom: 8 }}>
                Employer Profile Access Requests
              </AppText>
              <View style={{ gap: 8 }}>
                {data.access_requests.map(req => (
                  <View key={req.id} style={[styles.reqRow, { borderColor: theme.colors.border }]}>
                    <View style={{ flex: 1 }}>
                      <AppText variant="body" weight="700">
                        {req.owner_name}
                      </AppText>
                      <AppText variant="caption" color="secondary">
                        {req.shop_name ?? 'Prospective Salon'} • {req.status.toUpperCase()}
                      </AppText>
                    </View>
                    {req.status === 'pending' ? (
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        <Button
                          label="Approve"
                          size="sm"
                          onPress={() => void handleAccessDecision(req.id, 'approved')}
                        />
                        <Button
                          label="Reject"
                          size="sm"
                          variant="outline"
                          onPress={() => void handleAccessDecision(req.id, 'rejected')}
                        />
                      </View>
                    ) : (
                      <Button
                        label="Revoke"
                        size="sm"
                        variant="outline"
                        onPress={() => void handleAccessDecision(req.id, 'revoked')}
                      />
                    )}
                  </View>
                ))}
              </View>
            </Card>
          ) : null}

          {/* Verified Employment History */}
          <Card>
            <AppText variant="body" weight="700" style={{ marginBottom: 8 }}>
              Verified Employment History
            </AppText>
            {data && data.history.length > 0 ? (
              <View style={{ gap: 8 }}>
                {data.history.map(item => (
                  <View
                    key={item.id}
                    style={[styles.histRow, { borderColor: theme.colors.border }]}
                  >
                    <View style={{ flex: 1 }}>
                      <AppText variant="body" weight="700">
                        {item.shop_name}
                      </AppText>
                      <AppText variant="caption" color="secondary">
                        {formatWorkerRoleLabel(item.role)} • Joined{' '}
                        {new Date(item.joined_at).toLocaleDateString('en-IN')}
                        {item.left_at
                          ? ` – Left ${new Date(item.left_at).toLocaleDateString('en-IN')}`
                          : ' – Present'}
                      </AppText>
                    </View>
                    <StatusPill
                      label={item.status}
                      tone={item.status === 'active' ? 'success' : 'neutral'}
                    />
                  </View>
                ))}
              </View>
            ) : (
              <AppText variant="caption" color="secondary">
                No employment history recorded yet.
              </AppText>
            )}
          </Card>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    backgroundColor: '#381B15',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#C9A968',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  workerIdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  copyBadge: {
    padding: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(201, 169, 104, 0.16)'
  },
  scoreRing: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 3,
    borderColor: '#C9A968',
    alignItems: 'center',
    justifyContent: 'center'
  },
  periodRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  periodChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, borderWidth: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: { width: '48%', padding: 10, borderRadius: 10, gap: 2 },
  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  reqRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8, borderTopWidth: 1 },
  histRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8, borderTopWidth: 1 }
});
