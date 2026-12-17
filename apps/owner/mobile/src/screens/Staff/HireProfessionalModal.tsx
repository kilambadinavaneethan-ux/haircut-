import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { getSupabaseClient, sanitizeDiagnosticText } from '@quickcut/shared';
import { AppText, Button, Card, Input, ModalSheet, useTheme } from '@quickcut/ui';

interface HireProfessionalModalProps {
  visible: boolean;
  shopId: string;
  shopName: string;
  onClose: () => void;
}

export function HireProfessionalModal({
  visible,
  shopId,
  shopName,
  onClose
}: HireProfessionalModalProps) {
  const theme = useTheme();
  const [profCode, setProfCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [requestResult, setRequestResult] = useState<string | null>(null);
  const [approvedProfile, setApprovedProfile] = useState<{
    professional_code: string;
    full_name: string;
    professional_score: number | null;
    completed_visits: number;
    repeat_customer_ratio: number | null;
    history: { shop_name: string; role: string; joined_at: string; status: string }[];
  } | null>(null);

  const handleRequestAccess = async () => {
    const clean = profCode.trim().toUpperCase();
    if (!clean) {
      Alert.alert('Enter Professional ID', 'Please enter a Trimly Professional ID (e.g. TR-ST-100250).');
      return;
    }
    setLoading(true);
    setRequestResult(null);
    setApprovedProfile(null);
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.rpc('owner_request_professional_access', {
        p_professional_code: clean,
        p_shop_id: shopId
      } as never);
      if (error) throw error;
      const res = data as { professional_id?: string; professional_code?: string } | null;
      setRequestResult(
        `Access request sent to ${res?.professional_code ?? clean}. Once the professional approves, their verified performance will appear here.`
      );
    } catch (err) {
      Alert.alert('Lookup failed', sanitizeDiagnosticText(err));
    } finally {
      setLoading(false);
    }
  };

  const handleLoadApproved = async () => {
    const clean = profCode.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    try {
      const supabase = getSupabaseClient();
      const { data: prof } = await supabase
        .from('professional_profiles')
        .select('id, professional_code, profile:profiles(full_name)')
        .eq('professional_code', clean)
        .maybeSingle();
      if (!prof) {
        Alert.alert('Not found', 'No professional found with that ID.');
        return;
      }
      const p = prof as { id: string; professional_code: string; profile?: { full_name?: string } };
      const [scoreRes, histRes] = await Promise.all([
        supabase
          .from('professional_performance_scores')
          .select('professional_score, completed_visits, repeat_customer_ratio')
          .eq('professional_id', p.id)
          .maybeSingle(),
        supabase
          .from('staff_employment_history')
          .select('role, joined_at, status, shop:shops(name)')
          .eq('professional_id', p.id)
          .order('joined_at', { ascending: false })
      ]);
      const sc = scoreRes.data as {
        professional_score?: number | null;
        completed_visits?: number;
        repeat_customer_ratio?: number | null;
      } | null;
      const hist = Array.isArray(histRes.data)
        ? histRes.data.map((h: Record<string, unknown>) => ({
            shop_name: (h.shop as { name?: string } | null)?.name ?? 'Salon',
            role: String(h.role ?? 'barber'),
            joined_at: String(h.joined_at),
            status: String(h.status ?? 'active')
          }))
        : [];
      setApprovedProfile({
        professional_code: p.professional_code,
        full_name: p.profile?.full_name ?? 'Professional',
        professional_score: sc?.professional_score ?? null,
        completed_visits: sc?.completed_visits ?? 0,
        repeat_customer_ratio: sc?.repeat_customer_ratio ?? null,
        history: hist
      });
    } catch (err) {
      Alert.alert('Unable to load', sanitizeDiagnosticText(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Add Existing Professional"
      subtitle={`Verify Trimly Professional ID for ${shopName}`}
    >
      <View style={{ gap: 12 }}>
        <Input
          label="Trimly Professional ID"
          placeholder="e.g. TR-ST-100250"
          value={profCode}
          onChangeText={setProfCode}
          autoCapitalize="characters"
        />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button
            label="Request Profile Access"
            loading={loading}
            onPress={() => void handleRequestAccess()}
            style={{ flex: 1 }}
          />
          <Button
            label="Check Approved"
            variant="outline"
            disabled={loading || !profCode.trim()}
            onPress={() => void handleLoadApproved()}
          />
        </View>

        {requestResult ? (
          <Card>
            <AppText variant="caption" color="secondary">{requestResult}</AppText>
          </Card>
        ) : null}

        {approvedProfile ? (
          <Card>
            <AppText variant="body" weight="800">{approvedProfile.full_name}</AppText>
            <AppText variant="caption" color="secondary">
              {approvedProfile.professional_code} • Score:{' '}
              {approvedProfile.professional_score != null
                ? `${Math.round(approvedProfile.professional_score)}%`
                : '—'}{' '}
              • Visits: {approvedProfile.completed_visits} • Repeat:{' '}
              {approvedProfile.repeat_customer_ratio != null
                ? `${Math.round(approvedProfile.repeat_customer_ratio)}%`
                : '—'}
            </AppText>
            {approvedProfile.history.length > 0 ? (
              <View style={{ marginTop: 8, gap: 4 }}>
                <AppText variant="micro" weight="700">Approved Employment History</AppText>
                {approvedProfile.history.map((h, idx) => (
                  <View key={`${h.shop_name}-${idx}`} style={[styles.histRow, { borderColor: theme.colors.border }]}>
                    <AppText variant="caption">
                      {h.shop_name} ({h.role}) • {h.status}
                    </AppText>
                  </View>
                ))}
              </View>
            ) : (
              <AppText variant="micro" color="muted" style={{ marginTop: 6 }}>
                Employment history will appear once the professional approves access.
              </AppText>
            )}
          </Card>
        ) : null}
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  histRow: { paddingTop: 4, borderTopWidth: 1 }
});
