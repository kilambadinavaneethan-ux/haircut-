import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getSupabaseClient, sanitizeDiagnosticText } from '@quickcut/shared';
import {
  AppText,
  Avatar,
  Button,
  Card,
  Screen,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';

interface MyPerformanceScreenProps {
  userId: string;
  staffName: string;
  currentShopName: string;
  currentRole: string;
}

type PeriodKey = 'today' | '7d' | '30d' | '90d' | 'year' | 'lifetime';

interface ProfessionalSummary {
  id: string;
  professional_code: string;
  verified_since: string;
  score: {
    professional_score: number | null;
    star_average: number | null;
    verified_review_count: number;
    completed_visits: number;
    unique_customers: number;
    repeat_customers: number;
    repeat_customer_ratio: number | null;
    service_quality_pct: number | null;
    overall_satisfaction_pct: number | null;
    behaviour_pct: number | null;
    hygiene_pct: number | null;
    avg_service_minutes: number | null;
  } | null;
  history: {
    id: string;
    shop_id: string;
    shop_name: string;
    role: string;
    joined_at: string;
    left_at: string | null;
    status: string;
    verified_completed_services: number;
    repeat_customer_ratio: number;
  }[];
  accessRequests: {
    id: string;
    owner_name: string;
    shop_name: string | null;
    status: string;
    requested_at: string;
  }[];
}

export function MyPerformanceScreen({
  userId,
  staffName,
  currentShopName,
  currentRole
}: MyPerformanceScreenProps) {
  const theme = useTheme();
  const [period, setPeriod] = useState<PeriodKey>('lifetime');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<ProfessionalSummary | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPerformance = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const supabase = getSupabaseClient();
      const { data: prof, error: profErr } = await supabase
        .from('professional_profiles')
        .select('id, professional_code, verified_since')
        .eq('user_id', userId)
        .maybeSingle();

      if (profErr) throw profErr;
      if (!prof) {
        setData(null);
        return;
      }

      const profId = String((prof as { id: string }).id);
      await supabase.rpc('recalculate_professional_score', { p_professional_id: profId } as never);

      const [scoreRes, histRes, reqRes] = await Promise.all([
        supabase
          .from('professional_performance_scores')
          .select('*')
          .eq('professional_id', profId)
          .maybeSingle(),
        supabase
          .from('staff_employment_history')
          .select('id, shop_id, role, joined_at, left_at, status, verified_completed_services, repeat_customer_ratio, shop:shops(name)')
          .eq('professional_id', profId)
          .order('joined_at', { ascending: false }),
        supabase
          .from('professional_profile_access_requests')
          .select('id, status, requested_at, owner:profiles(full_name), shop:shops(name)')
          .eq('professional_id', profId)
          .in('status', ['pending', 'approved'])
          .order('requested_at', { ascending: false })
      ]);

      const history = Array.isArray(histRes.data)
        ? histRes.data.map((h: Record<string, unknown>) => ({
            id: String(h.id),
            shop_id: String(h.shop_id),
            shop_name: (h.shop as { name?: string } | null)?.name ?? 'Salon',
            role: String(h.role ?? 'barber'),
            joined_at: String(h.joined_at),
            left_at: h.left_at ? String(h.left_at) : null,
            status: String(h.status ?? 'active'),
            verified_completed_services: Number(h.verified_completed_services ?? 0),
            repeat_customer_ratio: Number(h.repeat_customer_ratio ?? 0)
          }))
        : [];

      const accessRequests = Array.isArray(reqRes.data)
        ? reqRes.data.map((r: Record<string, unknown>) => ({
            id: String(r.id),
            owner_name: (r.owner as { full_name?: string } | null)?.full_name ?? 'Salon Owner',
            shop_name: (r.shop as { name?: string } | null)?.name ?? null,
            status: String(r.status ?? 'pending'),
            requested_at: String(r.requested_at)
          }))
        : [];

      setData({
        id: profId,
        professional_code: String((prof as { professional_code: string }).professional_code),
        verified_since: String((prof as { verified_since: string }).verified_since),
        score: (scoreRes.data as ProfessionalSummary['score']) ?? null,
        history,
        accessRequests
      });
    } catch (err) {
      setErrorMsg(sanitizeDiagnosticText(err));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadPerformance();
  }, [loadPerformance]);

  const handleAccessDecision = async (requestId: string, decision: 'approved' | 'rejected' | 'revoked') => {
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.rpc('staff_respond_profile_access', {
        p_request_id: requestId,
        p_decision: decision
      } as never);
      if (error) throw error;
      await loadPerformance();
    } catch (err) {
      Alert.alert('Unable to update access', sanitizeDiagnosticText(err));
    }
  };

  const scorePct =
    data?.score?.professional_score != null ? Math.round(Number(data.score.professional_score)) : null;

  return (
    <Screen
      scroll
      contentContainerStyle={{ paddingBottom: UI_FLOATING_TAB_BAR_HEIGHT + 28, gap: 12 }}
    >
      {/* Identity Header */}
      <View style={styles.heroCard}>
        <Avatar name={staffName} size="lg" />
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="subheading" weight="800" style={{ color: '#FFFFFF' }}>
            {staffName}
          </AppText>
          <AppText variant="caption" style={{ color: '#C9A968', fontWeight: '700' }}>
            {data?.professional_code ?? 'TR-ST-...'}
          </AppText>
          <AppText variant="caption" style={{ color: '#FAF8F3', opacity: 0.9 }}>
            {currentRole} • {currentShopName}
          </AppText>
          {data?.verified_since ? (
            <AppText variant="micro" style={{ color: '#E7D7B7' }}>
              Verified since {new Date(data.verified_since).toLocaleDateString()}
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

      {/* Period Filter */}
      <View style={styles.periodRow}>
        {(['today', '7d', '30d', '90d', 'year', 'lifetime'] as PeriodKey[]).map(p => {
          const active = period === p;
          return (
            <TouchableOpacity
              key={p}
              onPress={() => setPeriod(p)}
              style={[
                styles.periodChip,
                {
                  backgroundColor: active ? '#381B15' : theme.colors.surface,
                  borderColor: active ? '#381B15' : theme.colors.border
                }
              ]}
            >
              <AppText variant="micro" weight="700" style={{ color: active ? '#FFFFFF' : theme.colors.text }}>
                {p.toUpperCase()}
              </AppText>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading ? (
        <View style={{ paddingVertical: 24, alignItems: 'center' }}>
          <ActivityIndicator size="small" color="#C9A968" />
        </View>
      ) : errorMsg ? (
        <Card>
          <AppText variant="caption" color="danger">{errorMsg}</AppText>
        </Card>
      ) : (
        <>
          {/* Performance Grid */}
          <Card>
            <AppText variant="body" weight="700" style={{ marginBottom: 8 }}>
              Professional Performance
            </AppText>
            <View style={styles.grid}>
              {[
                {
                  label: 'Star Rating',
                  val: data?.score?.star_average != null ? `${Number(data.score.star_average).toFixed(1)} ★` : '—'
                },
                { label: 'Verified Reviews', val: String(data?.score?.verified_review_count ?? 0) },
                { label: 'Completed Visits', val: String(data?.score?.completed_visits ?? 0) },
                { label: 'Unique Customers', val: String(data?.score?.unique_customers ?? 0) },
                {
                  label: 'Repeat Ratio',
                  val:
                    data?.score?.repeat_customer_ratio != null
                      ? `${Math.round(Number(data.score.repeat_customer_ratio))}%`
                      : '—'
                },
                {
                  label: 'Salons Worked',
                  val: String(data?.history.length ?? 0)
                }
              ].map(m => (
                <View key={m.label} style={[styles.cell, { backgroundColor: theme.colors.surfaceMuted }]}>
                  <AppText variant="subheading" weight="800">{m.val}</AppText>
                  <AppText variant="micro" color="secondary">{m.label}</AppText>
                </View>
              ))}
            </View>
          </Card>

          {/* Owner Profile Access Requests */}
          {data && data.accessRequests.length > 0 ? (
            <Card>
              <AppText variant="body" weight="700" style={{ marginBottom: 8 }}>
                Employer Profile Access Requests
              </AppText>
              <View style={{ gap: 8 }}>
                {data.accessRequests.map(req => (
                  <View key={req.id} style={[styles.reqRow, { borderColor: theme.colors.border }]}>
                    <View style={{ flex: 1 }}>
                      <AppText variant="body" weight="700">{req.owner_name}</AppText>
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
                  <View key={item.id} style={[styles.histRow, { borderColor: theme.colors.border }]}>
                    <View style={{ flex: 1 }}>
                      <AppText variant="body" weight="700">{item.shop_name}</AppText>
                      <AppText variant="caption" color="secondary">
                        {item.role} • Joined {new Date(item.joined_at).toLocaleDateString()}
                        {item.left_at ? ` – Left ${new Date(item.left_at).toLocaleDateString()}` : ' – Present'}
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
  reqRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8, borderTopWidth: 1 },
  histRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8, borderTopWidth: 1 }
});
