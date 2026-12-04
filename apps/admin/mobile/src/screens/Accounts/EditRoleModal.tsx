import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Profile, UserRole } from '@quickcut/shared';
import { AppText, Button, FilterChips, ModalSheet } from '@quickcut/ui';

interface EditRoleModalProps {
  profile: Profile | null;
  targetRole: UserRole;
  updatingRole: boolean;
  onChangeTargetRole: (role: UserRole) => void;
  onClose: () => void;
  onConfirmSave: () => void;
}

const ROLE_OPTIONS = [
  { key: 'customer' as const, label: 'CUSTOMER' },
  { key: 'staff' as const, label: 'STAFF' },
  { key: 'owner' as const, label: 'OWNER' },
  { key: 'admin' as const, label: 'ADMIN' }
];

export function EditRoleModal({
  profile,
  targetRole,
  updatingRole,
  onChangeTargetRole,
  onClose,
  onConfirmSave
}: EditRoleModalProps) {
  return (
    <ModalSheet
      visible={!!profile}
      onClose={onClose}
      title="Change User Role"
      subtitle={
        profile ? `Currently ${profile.role.toUpperCase()} • ${profile.full_name}` : undefined
      }
      footer={
        <View style={styles.actions}>
          <Button
            label="Cancel"
            variant="outline"
            onPress={onClose}
            disabled={updatingRole}
            style={styles.flexBtn}
          />
          <Button
            label="Update Role"
            variant="primary"
            loading={updatingRole}
            onPress={onConfirmSave}
            style={styles.flexBtn}
          />
        </View>
      }
    >
      {profile ? (
        <>
          <AppText variant="body" color="secondary" style={styles.prompt}>
            Update role for &ldquo;{profile.full_name}&rdquo;:
          </AppText>
          <FilterChips options={ROLE_OPTIONS} value={targetRole} onChange={onChangeTargetRole} />
        </>
      ) : null}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  prompt: {
    marginBottom: 14
  },
  actions: {
    flexDirection: 'row',
    gap: 10
  },
  flexBtn: {
    flex: 1
  }
});
