import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, DetailRow, ErrorBanner, Input, SectionCard } from '@quickcut/ui';
import { formatShortDate } from '../../utils/staffFormat';

interface ProfilePersonalSectionProps {
  displayName: string;
  email: string;
  phone: string | null | undefined;
  userId: string;
  profileCreatedAt: string | null | undefined;
  shopStaffCreatedAt: string | null;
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
  onShareStaffId: () => void;
}

export function ProfilePersonalSection({
  displayName,
  email,
  phone,
  userId,
  profileCreatedAt,
  shopStaffCreatedAt,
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
    <SectionCard title="Personal details" rightAction={rightAction}>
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
        label="Staff ID"
        icon="finger-print-outline"
        value={userId.slice(0, 8).toUpperCase()}
        actionLabel="Share"
        actionIconName="share-outline"
        onActionPress={onShareStaffId}
      />

      <DetailRow
        label="Member since"
        icon="calendar-outline"
        value={formatShortDate(profileCreatedAt)}
      />

      <DetailRow
        label="At this shop since"
        icon="time-outline"
        value={formatShortDate(shopStaffCreatedAt)}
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
  }
});
