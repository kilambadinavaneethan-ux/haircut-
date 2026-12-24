import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  ADMIN_ROLE_META,
  ADMIN_SUBROLES,
  type AdminSubrole,
  classifyCustomerGender,
  getSupabaseClient,
  hasAdminPermission,
  normalizeAdminSubrole,
  type Profile
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  DetailRow,
  EmptyState,
  Input,
  ModalSheet,
  Screen,
  SearchBar,
  StatusPill,
  useTabBarHeight,
  usePreferences,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import { AdminRoleBadge } from '../../components/AdminRoleBadge';

interface AdminManagementScreenProps {
  currentAdminId: string;
  currentAdminScope: AdminSubrole | null;
  bottomInset: number;
  onBack: () => void;
  onCreateAdmin: () => void;
  onViewAuditForAdmin: (adminId: string) => void;
}

export function AdminManagementScreen({
  currentAdminId,
  currentAdminScope,
  bottomInset,
  onBack,
  onCreateAdmin,
  onViewAuditForAdmin
}: AdminManagementScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const { display } = usePreferences();
  const lang = display.language;

  const canManageAdmins = hasAdminPermission(currentAdminScope, 'admins.manage');

  const [admins, setAdmins] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [actionTarget, setActionTarget] = useState<Profile | null>(null);
  const [detailTarget, setDetailTarget] = useState<Profile | null>(null);
  const [roleTarget, setRoleTarget] = useState<Profile | null>(null);
  const [selectedScope, setSelectedScope] = useState<AdminSubrole>('operations_admin');
  const [suspendTarget, setSuspendTarget] = useState<Profile | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadAdmins = useCallback(async () => {
    if (!canManageAdmins) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data } = await getSupabaseClient()
        .from('profiles')
        .select('*')
        .eq('role', 'admin')
        .order('created_at', { ascending: false });
      setAdmins((data as unknown as Profile[]) || []);
    } finally {
      setLoading(false);
    }
  }, [canManageAdmins]);

  useEffect(() => {
    void loadAdmins();
  }, [loadAdmins]);

  const stats = useMemo(() => {
    const total = admins.length;
    const active = admins.filter(a => (a.account_state ?? 'active') === 'active').length;
    const suspended = admins.filter(a => a.account_state === 'suspended').length;
    const byRole: Record<AdminSubrole, number> = {
      super_admin: 0,
      operations_admin: 0,
      finance_admin: 0,
      support_admin: 0,
      account_admin: 0,
      analytics_admin: 0,
      review_admin: 0,
      read_only_analyst: 0
    };
    for (const a of admins) {
      const s = normalizeAdminSubrole(a.admin_scope);
      if (s) byRole[s] += 1;
    }
    return { total, active, suspended, byRole };
  }, [admins]);

  const filteredAdmins = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return admins;
    return admins.filter(a =>
      [a.full_name || '', a.id, a.phone || '', a.admin_scope || '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [admins, search]);

  if (!canManageAdmins) {
    return (
      <Screen scroll bottomPadding={tabBarHeight + bottomInset} edges={['left', 'right']}>
        <Button label="Back" variant="ghost" size="sm" icon="arrow-back" onPress={onBack} />
        <EmptyState
          icon="lock-closed-outline"
          title="Permission Denied"
          subtitle="Only Super Admin can access Admin Management."
        />
      </Screen>
    );
  }

  const handleSaveRole = async () => {
    if (!roleTarget || submitting) return;
    setSubmitting(true);
    try {
      const rpc = getSupabaseClient() as unknown as {
        rpc: (
          fn: string,
          args: Record<string, unknown>
        ) => Promise<{ error: { message?: string } | null }>;
      };
      const { error } = await rpc.rpc('admin_set_admin_scope', {
        p_user_id: roleTarget.id,
        p_scope: selectedScope
      });
      if (error) {
        trimlyAlert('Role Update Rejected', error.message || 'Could not update admin role.');
        return;
      }
      const { data: verifiedRow, error: verifyErr } = await getSupabaseClient()
        .from('profiles')
        .select('admin_scope')
        .eq('id', roleTarget.id)
        .maybeSingle();
      const persistedScope = (verifiedRow as { admin_scope?: string | null } | null)?.admin_scope;
      if (verifyErr || persistedScope !== selectedScope) {
        trimlyAlert(
          'Role Verification Failed',
          `Expected "${selectedScope}", but database contains "${persistedScope ?? 'none'}".`
        );
        return;
      }
      setRoleTarget(null);
      await loadAdmins();
      trimlyAlert(
        'Role Updated',
        `Administrator role updated to ${ADMIN_ROLE_META[selectedScope].label}.`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleSuspend = async () => {
    if (!suspendTarget || submitting) return;
    const isSuspended = suspendTarget.account_state === 'suspended';
    if (!isSuspended && !suspendReason.trim()) {
      trimlyAlert('Reason Required', 'Please enter a reason for suspending this administrator.');
      return;
    }
    if (suspendTarget.id === currentAdminId) {
      trimlyAlert('Action Blocked', 'You cannot suspend your own administrator account.');
      return;
    }

    setSubmitting(true);
    try {
      const rpc = getSupabaseClient() as unknown as {
        rpc: (
          fn: string,
          args: Record<string, unknown>
        ) => Promise<{ error: { message?: string } | null }>;
      };
      const { error } = await rpc.rpc('admin_set_account_state', {
        p_user_id: suspendTarget.id,
        p_state: isSuspended ? 'active' : 'suspended',
        p_reason: isSuspended ? 'Reactivated by Super Admin' : suspendReason.trim()
      });
      if (error) {
        trimlyAlert('Action Rejected', error.message || 'Could not update administrator status.');
        return;
      }
      setSuspendTarget(null);
      setSuspendReason('');
      await loadAdmins();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen
      scroll
      refreshing={loading}
      onRefresh={() => void loadAdmins()}
      bottomPadding={tabBarHeight + bottomInset + 16}
      edges={['left', 'right']}
    >
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn} accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
        </TouchableOpacity>
        <View style={styles.flexOne}>
          <AppText variant="heading" weight="800" color="primary">
            Admin Management
          </AppText>
          <AppText variant="caption" color="secondary">
            Manage administrator roles &amp; permissions
          </AppText>
        </View>
        <Button
          label="New Admin"
          icon="person-add-outline"
          variant="accent"
          size="sm"
          onPress={onCreateAdmin}
        />
      </View>

      {/* Summary Grid */}
      <View style={styles.summaryRow}>
        <Card padding={10} style={styles.summaryCard}>
          <AppText variant="micro" color="secondary">
            Total Admins
          </AppText>
          <AppText variant="heading" weight="800" color="primary">
            {stats.total}
          </AppText>
        </Card>
        <Card padding={10} style={styles.summaryCard}>
          <AppText variant="micro" color="secondary">
            Active
          </AppText>
          <AppText
            variant="heading"
            weight="800"
            style={{ color: theme.colors.status.success.solid }}
          >
            {stats.active}
          </AppText>
        </Card>
        <Card padding={10} style={styles.summaryCard}>
          <AppText variant="micro" color="secondary">
            Suspended
          </AppText>
          <AppText
            variant="heading"
            weight="800"
            style={{ color: theme.colors.status.danger.solid }}
          >
            {stats.suspended}
          </AppText>
        </Card>
      </View>

      <SearchBar
        value={search}
        onChangeText={setSearch}
        placeholder="Search administrators..."
        style={styles.searchBar}
      />

      {loading && admins.length === 0 ? (
        <ActivityIndicator
          size="small"
          color={theme.colors.accent}
          style={{ marginVertical: 20 }}
        />
      ) : filteredAdmins.length === 0 ? (
        <EmptyState
          icon="shield-outline"
          title="No Administrators Found"
          subtitle="Adjust your search query."
        />
      ) : (
        filteredAdmins.map(admin => {
          const genderBucket = classifyCustomerGender(admin.gender);
          const isSuspended = admin.account_state === 'suspended';
          const isSelf = admin.id === currentAdminId;
          const initials = (admin.full_name || 'A')
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map(w => w[0]?.toUpperCase() || '')
            .join('');

          return (
            <Card key={admin.id} padding={12} style={styles.adminCard}>
              <View style={styles.cardRow}>
                <View
                  style={[
                    styles.avatar,
                    {
                      backgroundColor:
                        genderBucket === 'male'
                          ? '#DBEAFE'
                          : genderBucket === 'female'
                            ? '#FCE7F3'
                            : theme.colors.surfaceMuted
                    }
                  ]}
                >
                  <AppText
                    variant="caption"
                    weight="800"
                    style={{
                      color:
                        genderBucket === 'male'
                          ? '#1D4ED8'
                          : genderBucket === 'female'
                            ? '#BE185D'
                            : theme.colors.text
                    }}
                  >
                    {initials || 'A'}
                  </AppText>
                </View>

                <View style={styles.flexOne}>
                  <View style={styles.nameRow}>
                    <AppText variant="body" weight="700" color="primary" numberOfLines={1}>
                      {admin.full_name || 'Administrator'}
                      {isSelf ? ' (You)' : ''}
                    </AppText>
                    {genderBucket === 'male' || genderBucket === 'female' ? (
                      <Ionicons
                        name={genderBucket === 'male' ? 'male' : 'female'}
                        size={14}
                        color={genderBucket === 'male' ? '#2563EB' : '#DB2777'}
                      />
                    ) : null}
                  </View>
                  <AppText variant="micro" color="muted">
                    ADM-{admin.id.slice(0, 6).toUpperCase()}
                  </AppText>
                  <View style={styles.badgesRow}>
                    <AdminRoleBadge scope={admin.admin_scope} lang={lang} compact />
                    <StatusPill
                      label={isSuspended ? 'SUSPENDED' : 'ACTIVE'}
                      tone={isSuspended ? 'danger' : 'success'}
                    />
                  </View>
                </View>

                <TouchableOpacity
                  onPress={() => setActionTarget(admin)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Actions for ${admin.full_name}`}
                  style={styles.menuBtn}
                >
                  <Ionicons name="ellipsis-vertical" size={18} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              </View>
            </Card>
          );
        })
      )}

      {/* Three-dot Actions Sheet */}
      <ModalSheet
        visible={!!actionTarget}
        onClose={() => setActionTarget(null)}
        title={actionTarget?.full_name || 'Administrator'}
        subtitle={actionTarget ? `ADM-${actionTarget.id.slice(0, 6).toUpperCase()}` : undefined}
      >
        {actionTarget ? (
          <View style={styles.sheetList}>
            <TouchableOpacity
              onPress={() => {
                const t = actionTarget;
                setActionTarget(null);
                setDetailTarget(t);
              }}
              style={styles.sheetRow}
            >
              <Ionicons name="person-outline" size={18} color={theme.colors.text} />
              <AppText variant="body" weight="600">
                View Details
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                const t = actionTarget;
                setActionTarget(null);
                setSelectedScope(normalizeAdminSubrole(t.admin_scope) ?? 'operations_admin');
                setRoleTarget(t);
              }}
              style={styles.sheetRow}
            >
              <Ionicons name="swap-horizontal-outline" size={18} color={theme.colors.text} />
              <AppText variant="body" weight="600">
                Change Administrator Role
              </AppText>
            </TouchableOpacity>

            {actionTarget.id !== currentAdminId ? (
              <TouchableOpacity
                onPress={() => {
                  const t = actionTarget;
                  setActionTarget(null);
                  setSuspendReason('');
                  setSuspendTarget(t);
                }}
                style={styles.sheetRow}
              >
                <Ionicons
                  name={
                    actionTarget.account_state === 'suspended'
                      ? 'refresh-circle-outline'
                      : 'ban-outline'
                  }
                  size={18}
                  color={
                    actionTarget.account_state === 'suspended'
                      ? theme.colors.status.success.solid
                      : theme.colors.status.danger.solid
                  }
                />
                <AppText
                  variant="body"
                  weight="600"
                  color={actionTarget.account_state === 'suspended' ? 'success' : 'danger'}
                >
                  {actionTarget.account_state === 'suspended'
                    ? 'Reactivate Administrator'
                    : 'Suspend Administrator'}
                </AppText>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              onPress={() => {
                const id = actionTarget.id;
                setActionTarget(null);
                onViewAuditForAdmin(id);
              }}
              style={styles.sheetRow}
            >
              <Ionicons name="document-text-outline" size={18} color={theme.colors.text} />
              <AppText variant="body" weight="600">
                View Activity History
              </AppText>
            </TouchableOpacity>
          </View>
        ) : null}
      </ModalSheet>

      {/* Admin Details Sheet */}
      <ModalSheet
        visible={!!detailTarget}
        onClose={() => setDetailTarget(null)}
        title="Administrator Details"
      >
        {detailTarget ? (
          <View>
            <DetailRow label="Full Name" value={detailTarget.full_name || 'Administrator'} />
            <DetailRow label="Admin ID" value={detailTarget.id} />
            <DetailRow
              label="Assigned Role"
              value={
                ADMIN_ROLE_META[normalizeAdminSubrole(detailTarget.admin_scope) ?? 'support_admin']
                  .label
              }
            />
            <DetailRow
              label="Status"
              value={(detailTarget.account_state ?? 'active').toUpperCase()}
            />
            <DetailRow
              label="Registered"
              value={new Date(detailTarget.created_at).toLocaleDateString('en-IN')}
              isLast
            />
          </View>
        ) : null}
      </ModalSheet>

      {/* Change Admin Role Sheet */}
      <ModalSheet
        visible={!!roleTarget}
        onClose={() => (submitting ? undefined : setRoleTarget(null))}
        title="Change Administrator Role"
        subtitle={roleTarget?.full_name || undefined}
        footer={
          <View style={styles.footerRow}>
            <Button
              label="Cancel"
              variant="outline"
              disabled={submitting}
              onPress={() => setRoleTarget(null)}
              style={styles.flexOne}
            />
            <Button
              label={submitting ? 'Saving...' : 'Confirm Role'}
              variant="accent"
              disabled={submitting}
              onPress={() => void handleSaveRole()}
              style={styles.flexOne}
            />
          </View>
        }
      >
        <View style={styles.sheetList}>
          {ADMIN_SUBROLES.map(sub => {
            const active = selectedScope === sub;
            const meta = ADMIN_ROLE_META[sub];
            return (
              <TouchableOpacity
                key={sub}
                onPress={() => setSelectedScope(sub)}
                style={styles.sheetRow}
              >
                <Ionicons name={meta.icon} size={18} color={meta.color} />
                <View style={styles.flexOne}>
                  <AppText variant="body" weight={active ? '800' : '600'} color="primary">
                    {meta.label}
                  </AppText>
                  <AppText variant="micro" color="muted" numberOfLines={1}>
                    {meta.canAccess.join(' · ')}
                  </AppText>
                </View>
                {active ? (
                  <Ionicons name="checkmark-circle" size={20} color={theme.colors.accent} />
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </ModalSheet>

      {/* Suspend / Reactivate Admin Confirmation Sheet */}
      <ModalSheet
        visible={!!suspendTarget}
        onClose={() => (submitting ? undefined : setSuspendTarget(null))}
        title={
          suspendTarget?.account_state === 'suspended'
            ? 'Reactivate Administrator'
            : 'Suspend Administrator'
        }
        subtitle={suspendTarget?.full_name || undefined}
        footer={
          <View style={styles.footerRow}>
            <Button
              label="Cancel"
              variant="outline"
              disabled={submitting}
              onPress={() => setSuspendTarget(null)}
              style={styles.flexOne}
            />
            <Button
              label={
                submitting
                  ? 'Updating...'
                  : suspendTarget?.account_state === 'suspended'
                    ? 'Reactivate'
                    : 'Suspend'
              }
              variant={suspendTarget?.account_state === 'suspended' ? 'accent' : 'danger'}
              disabled={submitting}
              onPress={() => void handleToggleSuspend()}
              style={styles.flexOne}
            />
          </View>
        }
      >
        {suspendTarget ? (
          <View style={{ gap: 10 }}>
            <AppText variant="body" color="primary">
              {suspendTarget.account_state === 'suspended'
                ? `Restore administrative access for ${suspendTarget.full_name}?`
                : `Immediately revoke administrative access for ${suspendTarget.full_name}?`}
            </AppText>
            {suspendTarget.account_state !== 'suspended' ? (
              <Input
                label="Reason (Required) *"
                value={suspendReason}
                onChangeText={setSuspendReason}
                placeholder="Enter reason for suspension..."
                multiline
              />
            ) : null}
          </View>
        ) : null}
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12
  },
  backBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center'
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12
  },
  summaryCard: {
    flex: 1,
    gap: 2,
    borderRadius: 14
  },
  searchBar: {
    marginBottom: 12
  },
  adminCard: {
    marginBottom: 10,
    borderRadius: 16
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center'
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6
  },
  menuBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center'
  },
  sheetList: {
    gap: 4
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    minHeight: 48
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10
  }
});
