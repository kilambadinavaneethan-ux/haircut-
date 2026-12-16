import React from 'react';
import { StyleSheet, View } from 'react-native';
import { CustomerGender } from '@quickcut/shared';
import { Button, Input, ModalSheet } from '@quickcut/ui';
import { GenderSelector } from '../../components/GenderSelector';

interface EditProfileModalProps {
  visible: boolean;
  fullName: string;
  onChangeFullName: (val: string) => void;
  phone: string;
  onChangePhone: (val: string) => void;
  gender: CustomerGender | null;
  onChangeGender: (val: 'male' | 'female') => void;
  genderError?: string;
  saving: boolean;
  onClose: () => void;
  onSave: () => void;
}

export function EditProfileModal({
  visible,
  fullName,
  onChangeFullName,
  phone,
  onChangePhone,
  gender,
  onChangeGender,
  genderError,
  saving,
  onClose,
  onSave
}: EditProfileModalProps) {
  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Edit Profile"
      subtitle="Update your name and contact phone number"
      footer={
        <View style={styles.footerActions}>
          <Button label="Cancel" variant="outline" onPress={onClose} style={styles.actionBtn} />
          <Button
            label="Save Changes"
            variant="primary"
            loading={saving}
            onPress={onSave}
            style={styles.actionBtn}
          />
        </View>
      }
    >
      <View style={styles.fields}>
        <Input
          label="Full Name"
          placeholder="Your full name"
          value={fullName}
          onChangeText={onChangeFullName}
          autoCapitalize="words"
          leftIcon="person-outline"
        />
        <Input
          label="Phone Number"
          placeholder="+91 98765 43210"
          value={phone}
          onChangeText={onChangePhone}
          keyboardType="phone-pad"
          leftIcon="call-outline"
        />
        <GenderSelector value={gender} onChange={onChangeGender} errorText={genderError} />
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  fields: {
    gap: 14
  },
  footerActions: {
    flexDirection: 'row',
    gap: 10
  },
  actionBtn: {
    flex: 1
  }
});
