import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, DetailRow, ErrorBanner, Input, SectionCard } from '@quickcut/ui';

interface ProfilePersonalSectionProps {
  displayName: string;
  email: string;
  phone: string | null | undefined;
  workerId: string | null;
  specialization: string;
  editing: boolean;
  nameInput: string;
  onChangeName: (val: string) => void;
  phoneInput: string;
  onChangePhone: (val: string) => void;
  saving: boolean;
  formError: string | null;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSave: () => void;
  onCopyWorkerId: () => void;
  onShareStaffId: () => void;
}

export function ProfilePersonalSection({
  displayName,
  email,
  phone,
  workerId,
  specialization,
  editing,
  nameInput,
  onChangeName,
  phoneInput,
  onChangePhone,
  saving,
  formError,
  onStartEdit,
  onCancelEdit,
  onSave,
  onCopyWorkerId,
  onShareStaffId
}: ProfilePersonalSectionProps) {
  const rightAction = !editing ? (
    <Button label="Edit" variant="outline" size="sm" icon="create-outline" onPress={onStartEdit} />
  ) : (
    <View style={styles.editActions}>
      <Button label="Cancel" variant="ghost" size="sm" disabled={saving} onPress={onCancelEdit} />
      <Button label="Save" variant="primary" size="sm" loading={saving} onPress={onSave} />
    </View>
  );

  return (
    <SectionCard title="Personal Information" rightAction={rightAction}>
      {formError ? (
        <View style={styles.errorWrap}>
          <ErrorBanner message={formError} />
        </View>
      ) : null}

      <DetailRow label="Full name" icon="person-outline" value={displayName}>
        {editing ? (
          <Input
            value={nameInput}
            onChangeText={onChangeName}
            placeholder="Your full name"
            autoCapitalize="words"
            editable={!saving}
          />
        ) : undefined}
      </DetailRow>

      <DetailRow label="Phone" icon="call-outline" value={phone || 'Not set'}>
        {editing ? (
          <Input
            value={phoneInput}
            onChangeText={onChangePhone}
            placeholder="10 digits or +91 9876543210"
            keyboardType="phone-pad"
            editable={!saving}
          />
        ) : undefined}
      </DetailRow>

      <DetailRow label="Email" icon="mail-outline" value={email} locked />

      <DetailRow
        label="Trimmly Worker ID"
        icon="id-card-outline"
        value={workerId || 'Generating...'}
        actionLabel={workerId ? 'Share' : undefined}
        actionIconName={workerId ? 'share-outline' : undefined}
        onActionPress={workerId ? onShareStaffId : undefined}
      >
        {workerId ? (
          <View style={styles.workerIdActions}>
            <Button
              label="Copy ID"
              variant="outline"
              size="sm"
              icon="copy-outline"
              onPress={onCopyWorkerId}
            />
          </View>
        ) : undefined}
      </DetailRow>

      <DetailRow
        label="Specialization"
        icon="cut-outline"
        value={specialization}
        isLast
      />
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  editActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  errorWrap: {
    marginBottom: 10
  },
  workerIdActions: {
    marginTop: 6,
    alignSelf: 'flex-start'
  }
});
