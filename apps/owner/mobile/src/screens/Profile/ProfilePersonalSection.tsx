import React from 'react';
import { StyleSheet, View } from 'react-native';
import {
  AppText,
  Button,
  Card,
  DetailRow,
  ErrorBanner,
  Input,
  SectionCard,
  useTheme
} from '@quickcut/ui';

interface ProfilePersonalSectionProps {
  displayName: string;
  phone: string | null | undefined;
  ownerEmail: string;
  editing: boolean;
  nameInput: string;
  onChangeName: (v: string) => void;
  phoneInput: string;
  onChangePhone: (v: string) => void;
  saving: boolean;
  error: string | null;
  success: string | null;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSave: () => void;
}

export function ProfilePersonalSection({
  displayName,
  phone,
  ownerEmail,
  editing,
  nameInput,
  onChangeName,
  phoneInput,
  onChangePhone,
  saving,
  error,
  success,
  onStartEdit,
  onCancelEdit,
  onSave
}: ProfilePersonalSectionProps) {
  const theme = useTheme();

  const rightAction = !editing ? (
    <Button label="Edit" variant="outline" size="sm" icon="create-outline" onPress={onStartEdit} />
  ) : (
    <View style={styles.editGroup}>
      <Button label="Cancel" variant="ghost" size="sm" disabled={saving} onPress={onCancelEdit} />
      <Button label="Save" variant="primary" size="sm" loading={saving} onPress={onSave} />
    </View>
  );

  return (
    <SectionCard title="Personal details" rightAction={rightAction}>
      {error ? (
        <View style={styles.feedbackWrap}>
          <ErrorBanner message={error} />
        </View>
      ) : null}

      {success ? (
        <Card
          padding={theme.spacing.sm}
          style={[
            styles.feedbackWrap,
            {
              backgroundColor: theme.colors.status.success.bg,
              borderColor: theme.colors.status.success.border
            }
          ]}
        >
          <AppText variant="caption" color="success" weight="600">
            {success}
          </AppText>
        </Card>
      ) : null}

      <DetailRow label="Full name" icon="person-outline" value={displayName}>
        {editing ? (
          <Input
            value={nameInput}
            onChangeText={onChangeName}
            placeholder="Your full name"
            editable={!saving}
          />
        ) : undefined}
      </DetailRow>

      <DetailRow label="Phone" icon="call-outline" value={phone || 'Not set'}>
        {editing ? (
          <Input
            value={phoneInput}
            onChangeText={onChangePhone}
            placeholder="+91 98765 12345"
            keyboardType="phone-pad"
            editable={!saving}
          />
        ) : undefined}
      </DetailRow>

      <DetailRow label="Email" icon="mail-outline" value={ownerEmail} locked isLast />
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  editGroup: {
    flexDirection: 'row',
    gap: 6
  },
  feedbackWrap: {
    marginBottom: 10
  }
});
