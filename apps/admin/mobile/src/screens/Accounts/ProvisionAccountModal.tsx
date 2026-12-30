import React, { useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  ADMIN_ROLE_META,
  ADMIN_SUBROLES,
  type AdminSubrole,
  type Shop,
  translate,
  UserRole
} from '@quickcut/shared';
import {
  AppText,
  Button,
  FormErrorBanner,
  FormInput,
  ModalSheet,
  PasswordInput,
  SearchBar,
  SubmitButton,
  usePreferences,
  useTheme,
  ValidationSummary
} from '@quickcut/ui';

export type AdminProvisionField =
  | 'role'
  | 'adminScope'
  | 'fullName'
  | 'gender'
  | 'email'
  | 'phone'
  | 'shopId'
  | 'designation'
  | 'password';

export type StaffDesignationKey = 'barber' | 'stylist' | 'senior_stylist' | 'manager';

const STAFF_DESIGNATIONS: Array<{ key: StaffDesignationKey; label: string }> = [
  { key: 'barber', label: 'Barber' },
  { key: 'stylist', label: 'Stylist' },
  { key: 'senior_stylist', label: 'Senior Stylist' },
  { key: 'manager', label: 'Manager' }
];

const ROLE_ITEMS: Array<{
  key: UserRole;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
}> = [
  { key: 'customer', label: 'Customer', icon: 'person-outline' },
  { key: 'owner', label: 'Salon Owner', icon: 'storefront-outline' },
  { key: 'staff', label: 'Staff', icon: 'cut-outline' },
  { key: 'admin', label: 'Administrator', icon: 'shield-checkmark-outline' }
];

interface ProvisionAccountModalProps {
  visible: boolean;
  creating: boolean;
  createError: string | null;
  fieldErrors: Partial<Record<AdminProvisionField, string>>;
  newRole: UserRole | null;
  onChangeRole: (role: UserRole) => void;
  newAdminScope?: AdminSubrole | null;
  onChangeAdminScope?: (scope: AdminSubrole) => void;
  newGender: 'male' | 'female' | null;
  onChangeGender: (gender: 'male' | 'female') => void;
  newName: string;
  onChangeName: (value: string) => void;
  newEmail: string;
  onChangeEmail: (value: string) => void;
  newPhone: string;
  onChangePhone: (value: string) => void;
  newPassword: string;
  onChangePassword: (value: string) => void;
  shops?: Shop[];
  selectedShopId?: string | null;
  onChangeShopId?: (shopId: string) => void;
  designation?: StaffDesignationKey;
  onChangeDesignation?: (next: StaffDesignationKey) => void;
  canCreateAdmin?: boolean;
  onRegeneratePassword: () => void;
  onDismissError?: () => void;
  onClose: () => void;
  onSubmit: () => void;
}

export function ProvisionAccountModal({
  visible,
  creating,
  createError,
  fieldErrors,
  newRole,
  onChangeRole,
  newAdminScope = null,
  onChangeAdminScope,
  newGender,
  onChangeGender,
  newName,
  onChangeName,
  newEmail,
  onChangeEmail,
  newPhone,
  onChangePhone,
  newPassword,
  onChangePassword,
  shops = [],
  selectedShopId = null,
  onChangeShopId,
  designation = 'barber',
  onChangeDesignation,
  canCreateAdmin = true,
  onRegeneratePassword,
  onDismissError,
  onClose,
  onSubmit
}: ProvisionAccountModalProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const lang = display.language;

  const [roleSheetOpen, setRoleSheetOpen] = useState(false);
  const [adminScopeSheetOpen, setAdminScopeSheetOpen] = useState(false);
  const [permPreviewOpen, setPermPreviewOpen] = useState(true);
  const [salonSheetOpen, setSalonSheetOpen] = useState(false);
  const [salonSearch, setSalonSearch] = useState('');

  const errorCount = Object.values(fieldErrors).filter(Boolean).length;

  const availableRoles = useMemo(
    () => (canCreateAdmin ? ROLE_ITEMS : ROLE_ITEMS.filter(r => r.key !== 'admin')),
    [canCreateAdmin]
  );

  const selectedRoleItem = newRole ? (availableRoles.find(r => r.key === newRole) ?? null) : null;

  const eligibleSalons = useMemo(() => shops.filter(s => s.status !== 'suspended'), [shops]);

  const filteredSalons = useMemo(() => {
    const q = salonSearch.trim().toLowerCase();
    if (!q) return eligibleSalons;
    return eligibleSalons.filter(s =>
      [s.name, s.address, s.city ?? '', s.district ?? ''].join(' ').toLowerCase().includes(q)
    );
  }, [eligibleSalons, salonSearch]);

  const selectedSalon = selectedShopId
    ? (eligibleSalons.find(s => s.id === selectedShopId) ?? null)
    : null;

  return (
    <>
      <ModalSheet
        visible={visible}
        onClose={creating ? () => undefined : onClose}
        title={translate('create_account', lang)}
        subtitle="Create a new Trimmly user account."
        footer={
          <View style={styles.actions}>
            <Button
              label="Cancel"
              variant="outline"
              onPress={onClose}
              disabled={creating}
              style={styles.flexBtn}
            />
            <SubmitButton
              label={translate('create_account', lang)}
              loadingLabel="Creating Account..."
              variant="primary"
              loading={creating}
              onPress={onSubmit}
              style={styles.flexBtn}
            />
          </View>
        }
      >
        {createError ? (
          <FormErrorBanner
            message={createError}
            onRetry={onDismissError}
            retryLabel="Dismiss"
            style={styles.errorBox}
          />
        ) : null}

        {/* 1. Account Type * Dropdown */}
        <View style={styles.fieldGroup}>
          <AppText variant="caption" weight="700" color="secondary" style={styles.label}>
            {translate('account_type', lang)} *
          </AppText>
          <TouchableOpacity
            disabled={creating}
            onPress={() => setRoleSheetOpen(true)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={translate('account_type', lang)}
            style={[
              styles.dropdown,
              {
                backgroundColor: theme.colors.surface,
                borderColor: fieldErrors.role ? '#DC2626' : theme.colors.borderStrong
              }
            ]}
          >
            {selectedRoleItem ? (
              <Ionicons name={selectedRoleItem.icon} size={18} color={theme.colors.ink} />
            ) : (
              <Ionicons name="person-circle-outline" size={18} color={theme.colors.textMuted} />
            )}
            <AppText
              variant="body"
              weight={selectedRoleItem ? '700' : '400'}
              color={selectedRoleItem ? 'primary' : 'muted'}
              style={styles.flexOne}
            >
              {selectedRoleItem ? selectedRoleItem.label : 'Select account type'}
            </AppText>
            <Ionicons name="chevron-down" size={16} color={theme.colors.textSecondary} />
          </TouchableOpacity>
          {fieldErrors.role ? (
            <AppText variant="micro" weight="600" color="danger">
              {fieldErrors.role}
            </AppText>
          ) : null}
        </View>

        {/* 2. Full Name * */}
        <FormInput
          label={`${translate('full_name', lang)} *`}
          placeholder="Enter full name"
          value={newName}
          onChangeText={onChangeName}
          errorText={fieldErrors.fullName}
          editable={!creating}
        />

        {/* 3. Mandatory Gender * (immediately below Full Name) */}
        <View style={styles.fieldGroup}>
          <AppText variant="caption" weight="700" color="secondary" style={styles.label}>
            {translate('gender.label', lang)} *
          </AppText>
          <View style={styles.genderRow}>
            {(['male', 'female'] as const).map(g => {
              const selected = newGender === g;
              const isMale = g === 'male';
              const accentColor = isMale ? '#2563EB' : '#DB2777';
              const bgTint = isMale ? '#EFF6FF' : '#FDF2F8';

              return (
                <TouchableOpacity
                  key={g}
                  disabled={creating}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => onChangeGender(g)}
                  style={[
                    styles.genderOption,
                    {
                      borderColor: selected
                        ? accentColor
                        : fieldErrors.gender
                          ? '#DC2626'
                          : theme.colors.borderStrong,
                      backgroundColor: selected ? bgTint : theme.colors.surface
                    }
                  ]}
                >
                  <Ionicons
                    name={isMale ? 'male' : 'female'}
                    size={16}
                    color={selected ? accentColor : theme.colors.textSecondary}
                  />
                  <AppText
                    variant="caption"
                    weight="700"
                    style={{ color: selected ? accentColor : theme.colors.text }}
                  >
                    {isMale ? translate('gender.male', lang) : translate('gender.female', lang)}
                  </AppText>
                  {selected ? (
                    <Ionicons name="checkmark-circle" size={15} color={accentColor} />
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
          {fieldErrors.gender ? (
            <AppText variant="micro" weight="600" color="danger">
              {fieldErrors.gender}
            </AppText>
          ) : null}
        </View>

        {/* 4. Email Address * */}
        <FormInput
          label={`${translate('email_address', lang)} *`}
          placeholder="Enter email address"
          value={newEmail}
          onChangeText={onChangeEmail}
          errorText={fieldErrors.email}
          keyboardType="email-address"
          autoCapitalize="none"
          editable={!creating}
        />

        {/* 5. Phone Number (Optional) */}
        <FormInput
          label={`${translate('phone_number', lang)} (Optional)`}
          placeholder="Enter mobile number"
          value={newPhone}
          onChangeText={onChangePhone}
          errorText={fieldErrors.phone}
          keyboardType="phone-pad"
          editable={!creating}
        />

        {/* 6. Role-Specific Fields */}
        {newRole === 'owner' ? (
          <View
            style={[
              styles.infoBanner,
              {
                backgroundColor: theme.colors.surfaceMuted,
                borderColor: theme.colors.border
              }
            ]}
          >
            <Ionicons name="storefront-outline" size={16} color={theme.colors.accent} />
            <AppText variant="micro" color="secondary" style={styles.flexOne}>
              Salon owners can register or manage their salon profile after signing in.
            </AppText>
          </View>
        ) : null}

        {newRole === 'staff' ? (
          <View style={styles.staffSection}>
            <View style={styles.fieldGroup}>
              <AppText variant="caption" weight="700" color="secondary" style={styles.label}>
                {translate('select_salon', lang)} *
              </AppText>
              <TouchableOpacity
                disabled={creating}
                onPress={() => setSalonSheetOpen(true)}
                activeOpacity={0.8}
                style={[
                  styles.dropdown,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: fieldErrors.shopId ? '#DC2626' : theme.colors.borderStrong
                  }
                ]}
              >
                <Ionicons name="storefront-outline" size={18} color={theme.colors.textSecondary} />
                <AppText
                  variant="body"
                  weight={selectedSalon ? '700' : '400'}
                  color={selectedSalon ? 'primary' : 'muted'}
                  numberOfLines={1}
                  style={styles.flexOne}
                >
                  {selectedSalon ? selectedSalon.name : translate('select_salon', lang)}
                </AppText>
                <Ionicons name="chevron-down" size={16} color={theme.colors.textSecondary} />
              </TouchableOpacity>
              {fieldErrors.shopId ? (
                <AppText variant="micro" weight="600" color="danger">
                  {fieldErrors.shopId}
                </AppText>
              ) : null}
            </View>

            <View style={styles.fieldGroup}>
              <AppText variant="caption" weight="700" color="secondary" style={styles.label}>
                Staff Designation *
              </AppText>
              <View style={styles.designationWrap}>
                {STAFF_DESIGNATIONS.map(item => {
                  const active = designation === item.key;
                  return (
                    <TouchableOpacity
                      key={item.key}
                      disabled={creating}
                      onPress={() => onChangeDesignation?.(item.key)}
                      style={[
                        styles.designationChip,
                        {
                          backgroundColor: active ? theme.colors.ink : theme.colors.surfaceMuted,
                          borderColor: active ? theme.colors.ink : theme.colors.border
                        }
                      ]}
                    >
                      <AppText variant="micro" weight="700" color={active ? 'onInk' : 'primary'}>
                        {item.label}
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>
        ) : null}

        {newRole === 'admin' ? (
          <View style={styles.staffSection}>
            <View style={styles.fieldGroup}>
              <AppText variant="caption" weight="700" color="secondary" style={styles.label}>
                ADMIN ROLE *
              </AppText>
              <TouchableOpacity
                disabled={creating}
                onPress={() => setAdminScopeSheetOpen(true)}
                activeOpacity={0.8}
                style={[
                  styles.dropdown,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: fieldErrors.adminScope ? '#DC2626' : theme.colors.borderStrong
                  }
                ]}
              >
                <Ionicons
                  name={newAdminScope ? ADMIN_ROLE_META[newAdminScope].icon : 'shield-outline'}
                  size={18}
                  color={
                    newAdminScope ? ADMIN_ROLE_META[newAdminScope].color : theme.colors.textMuted
                  }
                />
                <AppText
                  variant="body"
                  weight={newAdminScope ? '700' : '400'}
                  color={newAdminScope ? 'primary' : 'muted'}
                  style={styles.flexOne}
                >
                  {newAdminScope ? ADMIN_ROLE_META[newAdminScope].label : 'Select admin role'}
                </AppText>
                <Ionicons name="chevron-down" size={16} color={theme.colors.textSecondary} />
              </TouchableOpacity>
              {fieldErrors.adminScope ? (
                <AppText variant="micro" weight="600" color="danger">
                  {fieldErrors.adminScope}
                </AppText>
              ) : null}
            </View>

            {newAdminScope ? (
              <View
                style={[
                  styles.permPreviewCard,
                  {
                    backgroundColor: theme.colors.surfaceMuted,
                    borderColor: theme.colors.border
                  }
                ]}
              >
                <TouchableOpacity
                  onPress={() => setPermPreviewOpen(prev => !prev)}
                  style={styles.permHeader}
                >
                  <AppText variant="caption" weight="800" color="primary">
                    Permission Preview · {ADMIN_ROLE_META[newAdminScope].label}
                  </AppText>
                  <Ionicons
                    name={permPreviewOpen ? 'chevron-up' : 'chevron-down'}
                    size={16}
                    color={theme.colors.textSecondary}
                  />
                </TouchableOpacity>
                {permPreviewOpen ? (
                  <View style={styles.permBody}>
                    <AppText variant="micro" weight="700" color="success">
                      Can access:
                    </AppText>
                    {ADMIN_ROLE_META[newAdminScope].canAccess.map(item => (
                      <AppText key={item} variant="micro" color="secondary">
                        • {item}
                      </AppText>
                    ))}
                    <AppText variant="micro" weight="700" color="danger" style={{ marginTop: 4 }}>
                      Cannot access:
                    </AppText>
                    {ADMIN_ROLE_META[newAdminScope].cannotAccess.map(item => (
                      <AppText key={item} variant="micro" color="secondary">
                        • {item}
                      </AppText>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}

            <View
              style={[
                styles.infoBanner,
                {
                  backgroundColor: theme.colors.status.warning.bg,
                  borderColor: theme.colors.status.warning.border
                }
              ]}
            >
              <Ionicons
                name="warning-outline"
                size={18}
                color={theme.colors.status.warning.solid}
              />
              <AppText variant="caption" weight="700" color="warning" style={styles.flexOne}>
                This account will have administrative access.
              </AppText>
            </View>
          </View>
        ) : null}

        {/* 7. Temporary Password * */}
        <View style={styles.pwHeader}>
          <AppText variant="caption" weight="700" color="secondary">
            {translate('temporary_password', lang)} *
          </AppText>
          <TouchableOpacity
            disabled={creating}
            onPress={onRegeneratePassword}
            accessibilityRole="button"
            accessibilityLabel="Regenerate temporary password"
            style={styles.regenBtn}
          >
            <Ionicons name="refresh" size={14} color={theme.colors.accent} />
            <AppText variant="caption" weight="700" color="accent">
              Regenerate
            </AppText>
          </TouchableOpacity>
        </View>

        <PasswordInput
          value={newPassword}
          onChangeText={onChangePassword}
          errorText={fieldErrors.password}
          helperText={translate('validation.password_policy', lang)}
          editable={!creating}
        />

        <ValidationSummary errorCount={errorCount} />
      </ModalSheet>

      {/* Account Type Dropdown Sheet */}
      <ModalSheet
        visible={roleSheetOpen}
        onClose={() => setRoleSheetOpen(false)}
        title={translate('account_type', lang)}
      >
        {availableRoles.map((item, idx) => {
          const active = newRole === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              onPress={() => {
                onChangeRole(item.key);
                setRoleSheetOpen(false);
              }}
              style={[
                styles.sheetRow,
                {
                  borderBottomColor: theme.colors.borderSubtle,
                  borderBottomWidth:
                    idx === availableRoles.length - 1 ? 0 : StyleSheet.hairlineWidth
                }
              ]}
            >
              <Ionicons
                name={item.icon}
                size={20}
                color={active ? theme.colors.accent : theme.colors.textSecondary}
              />
              <AppText
                variant="body"
                weight={active ? '800' : '600'}
                color={active ? 'accent' : 'primary'}
                style={styles.flexOne}
              >
                {item.label}
              </AppText>
              {active ? (
                <Ionicons name="checkmark-circle" size={20} color={theme.colors.accent} />
              ) : null}
            </TouchableOpacity>
          );
        })}
      </ModalSheet>

      {/* Admin Subrole Dropdown Sheet */}
      <ModalSheet
        visible={adminScopeSheetOpen}
        onClose={() => setAdminScopeSheetOpen(false)}
        title="Admin Role"
      >
        {ADMIN_SUBROLES.map((sub, idx) => {
          const meta = ADMIN_ROLE_META[sub];
          const active = newAdminScope === sub;
          return (
            <TouchableOpacity
              key={sub}
              onPress={() => {
                onChangeAdminScope?.(sub);
                setAdminScopeSheetOpen(false);
              }}
              style={[
                styles.sheetRow,
                {
                  borderBottomColor: theme.colors.borderSubtle,
                  borderBottomWidth:
                    idx === ADMIN_SUBROLES.length - 1 ? 0 : StyleSheet.hairlineWidth
                }
              ]}
            >
              <Ionicons name={meta.icon} size={20} color={meta.color} />
              <View style={styles.flexOne}>
                <AppText
                  variant="body"
                  weight={active ? '800' : '600'}
                  color={active ? 'accent' : 'primary'}
                >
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
      </ModalSheet>

      {/* Searchable Salon Picker Sheet (for Staff) */}
      <ModalSheet
        visible={salonSheetOpen}
        onClose={() => setSalonSheetOpen(false)}
        title={translate('select_salon', lang)}
        subtitle={`${filteredSalons.length} eligible salons`}
      >
        <View style={styles.salonSheetBody}>
          <SearchBar
            value={salonSearch}
            onChangeText={setSalonSearch}
            placeholder="Search salon name or city..."
          />
          {filteredSalons.length === 0 ? (
            <AppText
              variant="caption"
              color="secondary"
              align="center"
              style={{ paddingVertical: 14 }}
            >
              No matching salons found.
            </AppText>
          ) : (
            filteredSalons.slice(0, 40).map((s, idx) => {
              const active = selectedShopId === s.id;
              return (
                <TouchableOpacity
                  key={s.id}
                  onPress={() => {
                    onChangeShopId?.(s.id);
                    setSalonSheetOpen(false);
                  }}
                  style={[
                    styles.sheetRow,
                    {
                      borderBottomColor: theme.colors.borderSubtle,
                      borderBottomWidth:
                        idx === Math.min(39, filteredSalons.length - 1)
                          ? 0
                          : StyleSheet.hairlineWidth
                    }
                  ]}
                >
                  <View style={styles.flexOne}>
                    <AppText
                      variant="body"
                      weight={active ? '800' : '600'}
                      color={active ? 'accent' : 'primary'}
                      numberOfLines={1}
                    >
                      {s.name}
                    </AppText>
                    <AppText variant="micro" color="muted" numberOfLines={1}>
                      {s.city || s.address}
                    </AppText>
                  </View>
                  {active ? (
                    <Ionicons name="checkmark-circle" size={20} color={theme.colors.accent} />
                  ) : null}
                </TouchableOpacity>
              );
            })
          )}
        </View>
      </ModalSheet>
    </>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1
  },
  errorBox: {
    marginBottom: 10
  },
  fieldGroup: {
    marginBottom: 12,
    gap: 5
  },
  label: {
    marginBottom: 2
  },
  dropdown: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8
  },
  genderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  genderOption: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 154,
    minWidth: 0,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6
  },
  staffSection: {
    gap: 2
  },
  designationWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  designationChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12
  },
  pwHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4
  },
  regenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 32,
    paddingHorizontal: 4
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  flexBtn: { flexGrow: 1, flexShrink: 1, flexBasis: 154, minWidth: 0, minHeight: 48 },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 13,
    minHeight: 48
  },
  salonSheetBody: {
    gap: 8
  },
  permPreviewCard: {
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10
  },
  permHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  permBody: {
    marginTop: 6,
    gap: 2
  }
});
