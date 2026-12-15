import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { translate, UserRole } from '@quickcut/shared';
import {
  AppText,
  Button,
  FilterChips,
  FormErrorBanner,
  FormInput,
  ModalSheet,
  PasswordInput,
  SubmitButton,
  ValidationSummary
} from '@quickcut/ui';

export type AdminProvisionField = 'role' | 'fullName' | 'email' | 'phone' | 'password';

interface ProvisionAccountModalProps {
  visible: boolean;
  creating: boolean;
  createError: string | null;
  fieldErrors: Partial<Record<AdminProvisionField, string>>;
  newRole: UserRole;
  onChangeRole: (role: UserRole) => void;
  newName: string;
  onChangeName: (value: string) => void;
  newEmail: string;
  onChangeEmail: (value: string) => void;
  newPhone: string;
  onChangePhone: (value: string) => void;
  newPassword: string;
  onChangePassword: (value: string) => void;
  onRegeneratePassword: () => void;
  onDismissError?: () => void;
  onClose: () => void;
  onSubmit: () => void;
}

const ROLE_OPTIONS = [
  { key: 'staff' as const, label: 'STAFF' },
  { key: 'owner' as const, label: 'OWNER' },
  { key: 'admin' as const, label: 'ADMIN' },
  { key: 'customer' as const, label: 'CUSTOMER' }
];

export function ProvisionAccountModal({
  visible,
  creating,
  createError,
  fieldErrors,
  newRole,
  onChangeRole,
  newName,
  onChangeName,
  newEmail,
  onChangeEmail,
  newPhone,
  onChangePhone,
  newPassword,
  onChangePassword,
  onRegeneratePassword,
  onDismissError,
  onClose,
  onSubmit
}: ProvisionAccountModalProps) {
  const lang = 'en' as const;
  const errorCount = Object.values(fieldErrors).filter(Boolean).length;

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Provision Account"
      subtitle="Creates a user with a temporary password"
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
            label="Create Account"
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

      <AppText variant="micro" weight="800" color="muted" style={styles.roleLabel}>
        ROLE
      </AppText>
      <FilterChips
        options={ROLE_OPTIONS}
        value={newRole}
        onChange={onChangeRole}
        style={styles.roleRow}
      />

      <FormInput
        label="Full Name *"
        placeholder="Rohan Verma"
        value={newName}
        onChangeText={onChangeName}
        errorText={fieldErrors.fullName}
        editable={!creating}
      />

      <FormInput
        label="Email *"
        placeholder="rohan@example.com"
        value={newEmail}
        onChangeText={onChangeEmail}
        errorText={fieldErrors.email}
        keyboardType="email-address"
        autoCapitalize="none"
        editable={!creating}
      />

      <FormInput
        label="Phone (Optional)"
        placeholder="+91 98765 43210"
        value={newPhone}
        onChangeText={onChangePhone}
        errorText={fieldErrors.phone}
        keyboardType="phone-pad"
        editable={!creating}
      />

      <View style={styles.pwHeader}>
        <AppText variant="micro" weight="800" color="muted" style={styles.pwLabel}>
          TEMPORARY PASSWORD *
        </AppText>
        <TouchableOpacity
          onPress={onRegeneratePassword}
          accessibilityRole="button"
          accessibilityLabel="Regenerate temporary password"
          style={styles.regenBtn}
        >
          <AppText variant="caption" weight="700" color="ink">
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
  );
}

const styles = StyleSheet.create({
  errorBox: {
    marginBottom: 12
  },
  roleLabel: {
    letterSpacing: 0.6,
    marginBottom: 6
  },
  roleRow: {
    marginBottom: 14
  },
  pwHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4
  },
  pwLabel: {
    letterSpacing: 0.6
  },
  regenBtn: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 4
  },
  actions: {
    flexDirection: 'row',
    gap: 10
  },
  flexBtn: {
    flex: 1
  }
});
