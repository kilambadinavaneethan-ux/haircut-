import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type AdminProfessionalSummary,
  type AdminSubrole,
  formatMonthsExperience,
  getSupabaseClient,
  hasAdminPermission,
  sanitizeDiagnosticText,
  type WorkerVerificationStatus
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  FilterChips,
  LoadingState,
  ModalSheet,
  SearchBar,
  StatusPill,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';

interface StaffProfessionalsModalProps {
  visible: boolean;
  adminScope?: AdminSubrole | null;
  onClose: () => void;
}

interface RpcCaller {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
}

function getStatusTone(status: WorkerVerificationStatus) {
  switch (status) {
    case 'verified':
      return 'success' as const;
    case 'flagged':
      return 'warning' as const;
    case 'suspended':
      return 'danger' as const;
    case 'pending':
      return 'info' as const;
    default:
      return 'neutral' as const;
  }
}

export function StaffProfessionalsModal({
  visible,
  adminScope,
  onClose
}: StaffProfessionalsModalProps) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | WorkerVerificationStatus>('all');
  const [items, setItems] = useState<AdminProfessionalSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editing, setEditing] = useState<AdminProfessionalSummary | null>(null);
  const [nextStatus, setNextStatus] = useState<WorkerVerificationStatus>('verified');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const canModify =
    adminScope === 'super_admin' ||
    hasAdminPermission(adminScope, 'fraud.manage') ||
    hasAdminPermission(adminScope, 'accounts.suspend');

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const rpc = getSupabaseClient() as unknown as RpcCaller;
      const { data, error } = await rpc.rpc('admin_search_professionals', {
        p_query: query.trim(),
        p_status: statusFilter
      });
      if (error) {
        setErrorMsg(sanitizeDiagnosticText(error));
        setItems([]);
      } else {
        const res = (data ?? {}) as {
          success?: boolean;
          professionals?: AdminProfessionalSummary[];
        };
        if (res.success === false) {
          setErrorMsg('You do not have permission to view staff professionals.');
          setItems([]);
        } else {
          setItems(Array.isArray(res.professionals) ? res.professionals : []);
        }
      }
    } catch (err) {
      setErrorMsg(sanitizeDiagnosticText(err));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter]);

  useEffect(() => {
    if (visible) {
      void load();
    }
  }, [load, visible]);

  const handleSaveVerification = async () => {
    if (!editing) return;
    if (reason.trim().length < 5) {
      trimlyAlert('Reason Required', 'Please enter a documented reason (minimum 5 characters).');
      return;
    }
    setSaving(true);
    try {
      const rpc = getSupabaseClient() as unknown as RpcCaller;
      const { data, error } = await rpc.rpc('admin_update_professional_verification', {
        p_professional_id: editing.id,
        p_status: nextStatus,
        p_reason: reason.trim()
      });
      if (error) throw error;
      const res = (data ?? {}) as { success?: boolean; message?: string };
      if (res.success === false) {
        trimlyAlert('Update Failed', res.message || 'Permission denied.');
      } else {
        trimlyAlert('Updated', `Verification status set to ${nextStatus}.`);
        setEditing(null);
        setReason('');
        await load();
      }
    } catch (err) {
      trimlyAlert('Update Failed', sanitizeDiagnosticText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={() => {
        setEditing(null);
        onClose();
      }}
      title={editing ? 'Update Verification' : 'Staff Professionals'}
      subtitle={
        editing
          ? `${editing.full_name} (${editing.worker_id})`
          : 'Search by Worker ID, verify records & monitor requests'
      }
    >
      {editing ? (
        <View style={styles.stack}>
          <FilterChips
            scrollable
            options={[
              { key: 'verified', label: 'Verified' },
              { key: 'unverified', label: 'Unverified' },
              { key: 'pending', label: 'Pending' },
              { key: 'flagged', label: 'Flagged' },
              { key: 'suspended', label: 'Suspended' }
            ]}
            value={nextStatus}
            onChange={v => setNextStatus(v as WorkerVerificationStatus)}
          />
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder="Documented reason for verification decision (required)..."
            placeholderTextColor={theme.colors.textMuted}
            multiline
            style={[
              styles.reasonInput,
              {
                borderColor: theme.colors.border,
                color: theme.colors.text,
                backgroundColor: theme.colors.surface
              }
            ]}
          />
          <View style={styles.row}>
            <Button
              label="Cancel"
              variant="outline"
              onPress={() => {
                setEditing(null);
                setReason('');
              }}
              disabled={saving}
            />
            <Button
              label="Save Decision"
              variant="primary"
              loading={saving}
              onPress={() => void handleSaveVerification()}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      ) : (
        <View style={styles.container}>
          <SearchBar
            value={query}
            onChangeText={setQuery}
            placeholder="Search Worker ID (TR-ST-...) or name"
          />
          <FilterChips
            scrollable
            options={[
              { key: 'all', label: 'All' },
              { key: 'verified', label: 'Verified' },
              { key: 'unverified', label: 'Unverified' },
              { key: 'flagged', label: 'Flagged' },
              { key: 'suspended', label: 'Suspended' }
            ]}
            value={statusFilter}
            onChange={v => setStatusFilter(v as 'all' | WorkerVerificationStatus)}
          />
          <Button
            label="Search"
            variant="outline"
            size="sm"
            icon="search"
            onPress={() => void load()}
          />

          {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void load()} /> : null}

          {loading ? (
            <LoadingState message="Loading professionals..." size="small" />
          ) : (
            <View style={styles.list}>
              {items.length === 0 ? (
                <Card style={styles.empty}>
                  <Ionicons name="id-card-outline" size={24} color={theme.colors.textMuted} />
                  <AppText variant="caption" color="secondary">
                    No matching staff professionals found.
                  </AppText>
                </Card>
              ) : (
                items.map(item => (
                  <Card key={item.id} style={styles.itemCard}>
                    <View style={styles.itemTop}>
                      <View style={styles.itemIdentity}>
                        <AppText variant="body" weight="700">
                          {item.full_name}
                        </AppText>
                        <AppText variant="caption" color="accent" weight="700">
                          {item.worker_id}
                        </AppText>
                      </View>
                      <View style={styles.statusWrap}>
                        <StatusPill
                          label={item.verification_status}
                          tone={getStatusTone(item.verification_status)}
                        />
                      </View>
                    </View>
                    <AppText variant="micro" color="secondary">
                      Score:{' '}
                      {item.professional_score != null
                        ? `${Math.round(item.professional_score)}%`
                        : '—'}{' '}
                      · Reviews: {item.verified_review_count} · Exp:{' '}
                      {formatMonthsExperience(item.verified_experience_months)} · Shops:{' '}
                      {item.shops_worked} · Pending reqs: {item.pending_requests}
                    </AppText>
                    {canModify ? (
                      <View style={styles.actionsRight}>
                        <Button
                          label="Manage Verification"
                          variant="outline"
                          size="sm"
                          onPress={() => {
                            setEditing(item);
                            setNextStatus(item.verification_status);
                            setReason('');
                          }}
                        />
                      </View>
                    ) : null}
                  </Card>
                ))
              )}
            </View>
          )}
        </View>
      )}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  stack: { gap: 12 },
  list: { gap: 8, paddingBottom: 12 },
  empty: { alignItems: 'center', gap: 6, padding: 20 },
  itemCard: { gap: 6, padding: 12 },
  itemTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  itemIdentity: { flex: 1, minWidth: 0, gap: 2 },
  statusWrap: { flexShrink: 0 },
  actionsRight: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap' },
  reasonInput: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    minHeight: 88,
    textAlignVertical: 'top',
    fontSize: 14
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }
});
