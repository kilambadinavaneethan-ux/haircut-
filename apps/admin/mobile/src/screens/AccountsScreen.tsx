import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Profile, Shop, UserRole } from '@quickcut/shared';
import { adminTheme } from '../theme';
import { FLOATING_TAB_BAR_HEIGHT } from '../components/FloatingTabBar';
import {
  AccountRoleFilter,
  AdminBarberItem,
  AdminShopStaffItem
} from '../hooks/useAdminData';
import { generateTemporaryPassword } from '../utils/adminUtils';

export interface ProvisionedAccountReceipt {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

export interface AccountsScreenProps {
  currentAdminId: string;
  accounts: Profile[];
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  refreshing: boolean;
  dataError: string | null;
  barbers: AdminBarberItem[];
  shopStaff: AdminShopStaffItem[];
  shops: Shop[];
  referralCounts: Record<string, number>;
  roleCounts: {
    customers: number;
    owners: number;
    staff: number;
    admins: number;
  };
  bottomInset: number;
  onLoadPage: (opts: {
    roleFilter: AccountRoleFilter;
    search: string;
    reset: boolean;
  }) => Promise<void>;
  onProvisionAccount: (values: {
    role: UserRole;
    name: string;
    email: string;
    phone: string | null;
    password: string;
  }) => Promise<{ ok: boolean; error?: string; receipt?: ProvisionedAccountReceipt }>;
  onChangeRole: (
    profile: Profile,
    newRole: UserRole
  ) => Promise<{ ok: boolean; error?: string }>;
}

function getRoleColors(role: UserRole) {
  switch (role) {
    case 'admin':
      return {
        color: adminTheme.accent,
        bg: adminTheme.accentSoft,
        border: adminTheme.accentBorder
      };
    case 'owner':
      return {
        color: adminTheme.info,
        bg: adminTheme.infoBg,
        border: adminTheme.infoBorder
      };
    case 'staff':
      return {
        color: '#C084FC',
        bg: 'rgba(168, 85, 247, 0.14)',
        border: 'rgba(168, 85, 247, 0.35)'
      };
    default:
      return {
        color: adminTheme.success,
        bg: adminTheme.successBg,
        border: adminTheme.successBorder
      };
  }
}

export function AccountsScreen({
  currentAdminId,
  accounts,
  hasMore,
  loading,
  loadingMore,
  refreshing,
  dataError,
  barbers,
  shopStaff,
  shops,
  referralCounts,
  roleCounts,
  bottomInset,
  onLoadPage,
  onProvisionAccount,
  onChangeRole
}: AccountsScreenProps) {
  const [roleFilter, setRoleFilter] = useState<AccountRoleFilter>('all');
  const [search, setSearch] = useState('');

  // Create Account Modal
  const [createVisible, setCreateVisible] = useState(false);
  const [newRole, setNewRole] = useState<UserRole>('staff');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState(() =>
    generateTemporaryPassword(10)
  );
  const [showPassword, setShowPassword] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ProvisionedAccountReceipt | null>(null);
  const [copiedReceipt, setCopiedReceipt] = useState(false);

  // Role Edit Modal
  const [editingProfile, setEditingProfile] = useState<Profile | null>(null);
  const [targetRole, setTargetRole] = useState<UserRole>('customer');
  const [updatingRole, setUpdatingRole] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      void onLoadPage({ roleFilter, search, reset: true });
    }, 220);
    return () => clearTimeout(timer);
  }, [onLoadPage, roleFilter, search]);

  const handleOpenCreate = () => {
    setNewRole('staff');
    setNewName('');
    setNewEmail('');
    setNewPhone('');
    setNewPassword(generateTemporaryPassword(10));
    setShowPassword(true);
    setCreateError(null);
    setCreateVisible(true);
  };

  const handleCreateSubmit = async () => {
    if (!newName.trim() || !newEmail.trim() || !newPassword.trim()) {
      setCreateError('Please fill in Name, Email, and Password.');
      return;
    }
    if (newPassword.length < 6) {
      setCreateError('Temporary password must be at least 6 characters.');
      return;
    }

    setCreating(true);
    setCreateError(null);
    const res = await onProvisionAccount({
      role: newRole,
      name: newName.trim(),
      email: newEmail.trim(),
      phone: newPhone.trim() || null,
      password: newPassword
    });
    setCreating(false);

    if (!res.ok) {
      setCreateError(res.error || 'Could not create account.');
      return;
    }

    setCreateVisible(false);
    if (res.receipt) {
      setCopiedReceipt(false);
      setReceipt(res.receipt);
    }
    void onLoadPage({ roleFilter, search, reset: true });
  };

  const handleConfirmRoleSave = () => {
    if (!editingProfile) return;
    if (targetRole === editingProfile.role) {
      setEditingProfile(null);
      return;
    }

    const promptMessage =
      targetRole === 'admin'
        ? `Make ${editingProfile.full_name} an admin?`
        : `Change ${editingProfile.full_name}'s role from ${editingProfile.role.toUpperCase()} to ${targetRole.toUpperCase()}?`;

    Alert.alert('Confirm Role Change', promptMessage, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Confirm',
        onPress: async () => {
          setUpdatingRole(true);
          const res = await onChangeRole(editingProfile, targetRole);
          setUpdatingRole(false);
          if (res.ok) {
            setEditingProfile(null);
          } else {
            Alert.alert('Error', res.error || 'Could not update role.');
          }
        }
      }
    ]);
  };

  const receiptMessage = receipt
    ? [
        `QuickCut Account Credentials`,
        `Name: ${receipt.name}`,
        `Role: ${receipt.role.toUpperCase()}`,
        `Email: ${receipt.email}`,
        `Temporary Password: ${receipt.password}`,
        `Ask them to change the password after first login.`
      ].join('\n')
    : '';

  const totalProfiles =
    roleCounts.customers +
    roleCounts.owners +
    roleCounts.staff +
    roleCounts.admins;

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: FLOATING_TAB_BAR_HEIGHT + bottomInset + 24 }
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() =>
              void onLoadPage({ roleFilter, search, reset: true })
            }
            tintColor={adminTheme.accent}
            colors={[adminTheme.accent]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {dataError ? (
          <View style={styles.errorBanner}>
            <Ionicons
              name="alert-circle-outline"
              size={16}
              color={adminTheme.danger}
            />
            <Text style={styles.errorBannerText}>{dataError}</Text>
            <TouchableOpacity
              style={styles.retryBtn}
              onPress={() =>
                void onLoadPage({ roleFilter, search, reset: true })
              }
            >
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={styles.headerRow}>
          <View style={styles.headerCol}>
            <Text style={styles.pageTitle}>
              Accounts Directory ({totalProfiles})
            </Text>
            <Text style={styles.pageSub}>
              {roleCounts.customers} Customers • {roleCounts.owners} Owners •{' '}
              {roleCounts.staff} Staff • {roleCounts.admins} Admins
            </Text>
          </View>

          <TouchableOpacity
            style={styles.createBtn}
            onPress={handleOpenCreate}
            activeOpacity={0.85}
          >
            <Ionicons
              name="person-add-outline"
              size={14}
              color={adminTheme.accentText}
            />
            <Text style={styles.createBtnText}>Provision</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.searchWrap}>
          <Ionicons
            name="search-outline"
            size={16}
            color={adminTheme.textMuted}
          />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by full name or phone..."
            placeholderTextColor={adminTheme.textMuted}
            value={search}
            onChangeText={setSearch}
          />
          {search ? (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons
                name="close-circle"
                size={16}
                color={adminTheme.textMuted}
              />
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={styles.filterRow}>
          {(
            [
              { key: 'all', label: `All (${totalProfiles})` },
              { key: 'customer', label: `Customer (${roleCounts.customers})` },
              { key: 'owner', label: `Owner (${roleCounts.owners})` },
              { key: 'staff', label: `Staff (${roleCounts.staff})` },
              { key: 'admin', label: `Admin (${roleCounts.admins})` }
            ] as const
          ).map((item) => {
            const active = roleFilter === item.key;
            return (
              <TouchableOpacity
                key={item.key}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setRoleFilter(item.key)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    active && styles.filterChipTextActive
                  ]}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {loading && accounts.length === 0 ? (
          <ActivityIndicator
            size="small"
            color={adminTheme.accent}
            style={styles.loader}
          />
        ) : accounts.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons
              name="people-outline"
              size={34}
              color={adminTheme.textMuted}
            />
            <Text style={styles.emptyTitle}>No Accounts Found</Text>
            <Text style={styles.emptySub}>
              No profiles match the selected role filter or search query.
            </Text>
          </View>
        ) : (
          <>
            {accounts.map((p) => {
              const badge = getRoleColors(p.role);
              const linkedBarber = barbers.find((b) => b.user_id === p.id);
              const linkedStaff = shopStaff.find((s) => s.user_id === p.id);
              const shop =
                linkedBarber?.shop ||
                linkedStaff?.shop ||
                shops.find((s) => s.id === linkedStaff?.shop_id);
              const staffCode =
                linkedBarber?.referral_code ||
                p.referral_code ||
                `STF-${(p.full_name || 'STAFF').split(' ')[0].toUpperCase()}`;
              const refCount =
                referralCounts[p.id] || referralCounts[staffCode] || 0;

              return (
                <View key={p.id} style={styles.accountCard}>
                  <View style={styles.cardTop}>
                    <View
                      style={[styles.avatar, { borderColor: badge.color }]}
                    >
                      <Text style={styles.avatarText}>
                        {p.full_name
                          ? p.full_name.charAt(0).toUpperCase()
                          : 'U'}
                      </Text>
                    </View>

                    <View style={styles.cardInfo}>
                      <Text style={styles.accountName} numberOfLines={1}>
                        {p.full_name || 'Unnamed User'}{' '}
                        {p.id === currentAdminId ? (
                          <Text style={styles.youTag}>(You)</Text>
                        ) : null}
                      </Text>
                      <Text style={styles.accountMeta}>
                        {p.phone || 'No phone'} • ID: {p.id.slice(0, 8)}
                      </Text>
                      {p.role === 'staff' ? (
                        <Text style={styles.staffExtra}>
                          {shop ? `${shop.name} • ` : ''}Code: {staffCode} (
                          {refCount} referred)
                        </Text>
                      ) : null}
                      {p.role === 'customer' && p.referred_by_code ? (
                        <Text style={styles.customerExtra}>
                          Referred by: {p.referred_by_code}
                        </Text>
                      ) : null}
                    </View>

                    <View style={styles.rightCol}>
                      <View
                        style={[
                          styles.roleBadge,
                          {
                            backgroundColor: badge.bg,
                            borderColor: badge.border
                          }
                        ]}
                      >
                        <Text style={[styles.roleText, { color: badge.color }]}>
                          {p.role.toUpperCase()}
                        </Text>
                      </View>

                      <TouchableOpacity
                        style={styles.editRoleBtn}
                        onPress={() => {
                          setEditingProfile(p);
                          setTargetRole(p.role);
                        }}
                      >
                        <Text style={styles.editRoleText}>Edit Role</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              );
            })}

            {hasMore ? (
              <TouchableOpacity
                style={styles.loadMoreBtn}
                onPress={() =>
                  void onLoadPage({ roleFilter, search, reset: false })
                }
                disabled={loadingMore}
              >
                {loadingMore ? (
                  <ActivityIndicator size="small" color={adminTheme.accent} />
                ) : (
                  <Text style={styles.loadMoreText}>Load 50 more accounts</Text>
                )}
              </TouchableOpacity>
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Provision Account Modal */}
      <Modal
        visible={createVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCreateVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Provision Account</Text>
              <TouchableOpacity
                style={styles.closeBtn}
                onPress={() => setCreateVisible(false)}
              >
                <Ionicons
                  name="close"
                  size={18}
                  color={adminTheme.textSecondary}
                />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {createError ? (
                <View style={styles.modalError}>
                  <Text style={styles.modalErrorText}>{createError}</Text>
                </View>
              ) : null}

              <Text style={styles.fieldLabel}>ROLE</Text>
              <View style={styles.rolePickRow}>
                {(['staff', 'owner', 'admin', 'customer'] as const).map((r) => (
                  <TouchableOpacity
                    key={r}
                    style={[
                      styles.rolePickBtn,
                      newRole === r && styles.rolePickBtnActive
                    ]}
                    onPress={() => setNewRole(r)}
                  >
                    <Text
                      style={[
                        styles.rolePickText,
                        newRole === r && styles.rolePickTextActive
                      ]}
                    >
                      {r.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>FULL NAME *</Text>
              <TextInput
                style={styles.input}
                placeholder="Rohan Verma"
                placeholderTextColor={adminTheme.textMuted}
                value={newName}
                onChangeText={setNewName}
              />

              <Text style={styles.fieldLabel}>EMAIL *</Text>
              <TextInput
                style={styles.input}
                placeholder="rohan@example.com"
                placeholderTextColor={adminTheme.textMuted}
                value={newEmail}
                onChangeText={setNewEmail}
                keyboardType="email-address"
                autoCapitalize="none"
              />

              <Text style={styles.fieldLabel}>PHONE (OPTIONAL)</Text>
              <TextInput
                style={styles.input}
                placeholder="+91 98765 43210"
                placeholderTextColor={adminTheme.textMuted}
                value={newPhone}
                onChangeText={setNewPhone}
                keyboardType="phone-pad"
              />

              <View style={styles.pwLabelRow}>
                <Text style={styles.fieldLabel}>TEMPORARY PASSWORD *</Text>
                <TouchableOpacity
                  onPress={() => setNewPassword(generateTemporaryPassword(10))}
                >
                  <Text style={styles.regenLink}>Regenerate</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.pwWrap}>
                <TextInput
                  style={styles.pwInput}
                  value={newPassword}
                  onChangeText={setNewPassword}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                />
                <TouchableOpacity
                  style={styles.eyeBtn}
                  onPress={() => setShowPassword((prev) => !prev)}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={18}
                    color={adminTheme.textSecondary}
                  />
                </TouchableOpacity>
              </View>

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => setCreateVisible(false)}
                  disabled={creating}
                >
                  <Text style={styles.cancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.saveBtn}
                  onPress={() => void handleCreateSubmit()}
                  disabled={creating}
                >
                  {creating ? (
                    <ActivityIndicator
                      size="small"
                      color={adminTheme.accentText}
                    />
                  ) : (
                    <Text style={styles.saveText}>Create Account</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Provisioned Credentials Receipt Modal */}
      <Modal
        visible={!!receipt}
        transparent
        animationType="fade"
        onRequestClose={() => setReceipt(null)}
      >
        <View style={styles.modalOverlay}>
          {receipt ? (
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Account Provisioned</Text>
              <Text style={styles.receiptSub}>
                Share these credentials securely with the user.
              </Text>

              <View style={styles.receiptBox}>
                <Text style={styles.receiptLine}>
                  Name: {receipt.name} ({receipt.role.toUpperCase()})
                </Text>
                <Text style={styles.receiptHighlight} selectable>
                  Email: {receipt.email}
                </Text>
                <Text style={styles.receiptHighlight} selectable>
                  Temporary Password: {receipt.password}
                </Text>
              </View>

              <Text style={styles.receiptNote}>
                Ask them to change the password after first login.
              </Text>

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.saveBtn}
                  onPress={async () => {
                    await Clipboard.setStringAsync(receiptMessage);
                    setCopiedReceipt(true);
                    setTimeout(() => setCopiedReceipt(false), 2000);
                  }}
                >
                  <Text style={styles.saveText}>
                    {copiedReceipt ? 'Copied' : 'Copy'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.shareBtn}
                  onPress={async () => {
                    try {
                      await Share.share({ message: receiptMessage });
                    } catch {
                      Alert.alert('Share Failed', 'Could not open share dialog.');
                    }
                  }}
                >
                  <Text style={styles.shareBtnText}>Share</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={[styles.cancelBtn, { marginTop: 10, flex: 0 }]}
                onPress={() => setReceipt(null)}
              >
                <Text style={styles.cancelText}>Done</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      </Modal>

      {/* Edit Role Modal */}
      <Modal
        visible={!!editingProfile}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingProfile(null)}
      >
        <View style={styles.modalOverlay}>
          {editingProfile ? (
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Change User Role</Text>
                <TouchableOpacity
                  style={styles.closeBtn}
                  onPress={() => setEditingProfile(null)}
                >
                  <Ionicons
                    name="close"
                    size={18}
                    color={adminTheme.textSecondary}
                  />
                </TouchableOpacity>
              </View>

              <Text style={styles.receiptSub}>
                Update role for &ldquo;{editingProfile.full_name}&rdquo; (currently{' '}
                {editingProfile.role.toUpperCase()}).
              </Text>

              <View style={styles.rolePickRow}>
                {(['customer', 'staff', 'owner', 'admin'] as const).map((r) => (
                  <TouchableOpacity
                    key={r}
                    style={[
                      styles.rolePickBtn,
                      targetRole === r && styles.rolePickBtnActive
                    ]}
                    onPress={() => setTargetRole(r)}
                    disabled={updatingRole}
                  >
                    <Text
                      style={[
                        styles.rolePickText,
                        targetRole === r && styles.rolePickTextActive
                      ]}
                    >
                      {r.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => setEditingProfile(null)}
                  disabled={updatingRole}
                >
                  <Text style={styles.cancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.saveBtn}
                  onPress={handleConfirmRoleSave}
                  disabled={updatingRole}
                >
                  {updatingRole ? (
                    <ActivityIndicator
                      size="small"
                      color={adminTheme.accentText}
                    />
                  ) : (
                    <Text style={styles.saveText}>Update Role</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: adminTheme.background
  },
  content: {
    paddingHorizontal: 14,
    paddingTop: 14
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: adminTheme.radii.md,
    backgroundColor: adminTheme.dangerBg,
    borderWidth: 1,
    borderColor: adminTheme.dangerBorder,
    marginBottom: 12
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: adminTheme.danger
  },
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.accent
  },
  retryBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: adminTheme.accentText
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12
  },
  headerCol: {
    flex: 1,
    minWidth: 0
  },
  pageTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  pageSub: {
    fontSize: 11,
    color: adminTheme.textSecondary,
    marginTop: 2
  },
  createBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: adminTheme.radii.md,
    backgroundColor: adminTheme.accent
  },
  createBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: adminTheme.accentText
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: adminTheme.surface,
    borderWidth: 1,
    borderColor: adminTheme.border,
    borderRadius: adminTheme.radii.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: adminTheme.textPrimary
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 14
  },
  filterChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: adminTheme.radii.pill,
    backgroundColor: adminTheme.surface,
    borderWidth: 1,
    borderColor: adminTheme.border
  },
  filterChipActive: {
    backgroundColor: adminTheme.accent,
    borderColor: adminTheme.accent
  },
  filterChipText: {
    fontSize: 10,
    fontWeight: '700',
    color: adminTheme.textSecondary
  },
  filterChipTextActive: {
    color: adminTheme.accentText,
    fontWeight: '800'
  },
  loader: {
    marginVertical: 20
  },
  emptyCard: {
    backgroundColor: adminTheme.surface,
    borderRadius: adminTheme.radii.xl,
    borderWidth: 1,
    borderColor: adminTheme.border,
    paddingVertical: 32,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 8
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  emptySub: {
    fontSize: 12,
    color: adminTheme.textSecondary,
    textAlign: 'center'
  },
  accountCard: {
    backgroundColor: adminTheme.surface,
    borderRadius: adminTheme.radii.lg,
    borderWidth: 1,
    borderColor: adminTheme.border,
    padding: 13,
    marginBottom: 10
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: adminTheme.background,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  cardInfo: {
    flex: 1,
    minWidth: 0
  },
  accountName: {
    fontSize: 14,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  youTag: {
    fontSize: 11,
    color: adminTheme.accent
  },
  accountMeta: {
    fontSize: 11,
    color: adminTheme.textMuted,
    marginTop: 2
  },
  staffExtra: {
    fontSize: 11,
    color: adminTheme.accent,
    fontWeight: '600',
    marginTop: 3
  },
  customerExtra: {
    fontSize: 11,
    color: adminTheme.success,
    fontWeight: '600',
    marginTop: 3
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: 6
  },
  roleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: adminTheme.radii.pill,
    borderWidth: 1
  },
  roleText: {
    fontSize: 9,
    fontWeight: '800'
  },
  editRoleBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.surface2,
    borderWidth: 1,
    borderColor: adminTheme.border
  },
  editRoleText: {
    fontSize: 10,
    fontWeight: '700',
    color: adminTheme.textPrimary
  },
  loadMoreBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: adminTheme.radii.md,
    backgroundColor: adminTheme.surface,
    borderWidth: 1,
    borderColor: adminTheme.accentBorder,
    marginTop: 4
  },
  loadMoreText: {
    fontSize: 13,
    fontWeight: '700',
    color: adminTheme.accent
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'center',
    padding: 18
  },
  modalCard: {
    maxHeight: '88%',
    backgroundColor: adminTheme.surface,
    borderRadius: adminTheme.radii.xl,
    borderWidth: 1,
    borderColor: adminTheme.borderStrong,
    padding: 18
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.surface2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  modalError: {
    padding: 10,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.dangerBg,
    borderWidth: 1,
    borderColor: adminTheme.dangerBorder,
    marginBottom: 10
  },
  modalErrorText: {
    fontSize: 12,
    color: adminTheme.danger,
    fontWeight: '600'
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: adminTheme.textMuted,
    letterSpacing: 0.6,
    marginBottom: 5
  },
  rolePickRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 12
  },
  rolePickBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.background,
    borderWidth: 1,
    borderColor: adminTheme.border,
    alignItems: 'center'
  },
  rolePickBtnActive: {
    backgroundColor: adminTheme.accent,
    borderColor: adminTheme.accent
  },
  rolePickText: {
    fontSize: 10,
    fontWeight: '700',
    color: adminTheme.textSecondary
  },
  rolePickTextActive: {
    color: adminTheme.accentText,
    fontWeight: '800'
  },
  input: {
    backgroundColor: adminTheme.background,
    borderWidth: 1,
    borderColor: adminTheme.borderStrong,
    borderRadius: adminTheme.radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: adminTheme.textPrimary,
    marginBottom: 11
  },
  pwLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  regenLink: {
    fontSize: 11,
    fontWeight: '700',
    color: adminTheme.accent,
    marginBottom: 5
  },
  pwWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: adminTheme.background,
    borderWidth: 1,
    borderColor: adminTheme.borderStrong,
    borderRadius: adminTheme.radii.md,
    marginBottom: 14
  },
  pwInput: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: adminTheme.textPrimary
  },
  eyeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10
  },
  cancelBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: adminTheme.radii.md,
    backgroundColor: adminTheme.surface2,
    borderWidth: 1,
    borderColor: adminTheme.border
  },
  cancelText: {
    fontSize: 13,
    fontWeight: '700',
    color: adminTheme.textSecondary
  },
  saveBtn: {
    flex: 1.3,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: adminTheme.radii.md,
    backgroundColor: adminTheme.accent
  },
  saveText: {
    fontSize: 13,
    fontWeight: '800',
    color: adminTheme.accentText
  },
  shareBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: adminTheme.radii.md,
    backgroundColor: adminTheme.accentSoft,
    borderWidth: 1,
    borderColor: adminTheme.accentBorder
  },
  shareBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: adminTheme.accent
  },
  receiptSub: {
    fontSize: 12,
    color: adminTheme.textSecondary,
    marginBottom: 12
  },
  receiptBox: {
    backgroundColor: adminTheme.background,
    borderWidth: 1,
    borderColor: adminTheme.border,
    borderRadius: adminTheme.radii.md,
    padding: 12,
    gap: 6,
    marginBottom: 10
  },
  receiptLine: {
    fontSize: 13,
    fontWeight: '700',
    color: adminTheme.textPrimary
  },
  receiptHighlight: {
    fontSize: 14,
    fontWeight: '800',
    color: adminTheme.accent
  },
  receiptNote: {
    fontSize: 12,
    fontWeight: '600',
    color: adminTheme.warning,
    marginBottom: 14
  }
});
