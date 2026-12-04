import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Button, Chip, ErrorBanner, Input, ModalSheet } from '@quickcut/ui';
import type { IssuedStaffCredentials } from '../hooks/useOwnerApp';
import type { ProvisionableStaffRole } from '../services/ownerOperationsService';
import { generateTemporaryPassword } from '../utils/stats';

declare const __DEV__: boolean | undefined;

export type { IssuedStaffCredentials, ProvisionableStaffRole };

export interface StaffAccountModalProps {
  visible: boolean;
  shopName: string;
  onClose: () => void;
  onCreate: (values: {
    name: string;
    email: string;
    password: string;
    phone: string | null;
    role: ProvisionableStaffRole;
  }) => Promise<{ ok: boolean; error?: string }>;
}

const ROLE_OPTIONS: readonly { id: ProvisionableStaffRole; label: string }[] = [
  { id: 'barber', label: 'Barber' },
  { id: 'senior_barber', label: 'Senior' },
  { id: 'manager', label: 'Manager' }
];

export function StaffAccountModal({
  visible,
  shopName,
  onClose,
  onCreate
}: StaffAccountModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState(() => generateTemporaryPassword(10));
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<ProvisionableStaffRole>('barber');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (visible) {
      setName('');
      setEmail('');
      setPassword(generateTemporaryPassword(10));
      setPhone('');
      setRole('barber');
      setErrorMsg(null);
      setCreating(false);
    }
  }, [visible]);

  const handleSubmit = async () => {
    if (!name.trim()) {
      setErrorMsg('Please enter the barber staff full name.');
      return;
    }
    if (!email.trim()) {
      setErrorMsg('Please enter the staff login email.');
      return;
    }
    if (!password || password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }

    setCreating(true);
    setErrorMsg(null);
    const res = await onCreate({
      name: name.trim(),
      email: email.trim(),
      password,
      phone: phone.trim() || null,
      role
    });
    setCreating(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Failed to create staff account.');
    }
  };

  const handleDevAutofill = () => {
    const suffix = Math.floor(100 + Math.random() * 900);
    setName(`Barber Staff ${suffix}`);
    setEmail(`staff.barber${suffix}@quickcut.com`);
    setPassword(generateTemporaryPassword(10));
    setPhone('+91 97777 33333');
    setRole('barber');
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Give Staff Account"
      subtitle={`Create login for "${shopName}". They sign into the Staff App.`}
      footer={
        <View style={styles.footerRow}>
          <Button
            label="Cancel"
            variant="outline"
            disabled={creating}
            onPress={onClose}
            style={styles.footerBtn}
          />
          <Button
            label="Create Account"
            variant="primary"
            loading={creating}
            onPress={handleSubmit}
            style={styles.footerBtn}
          />
        </View>
      }
    >
      <View style={styles.formGap}>
        {errorMsg ? <ErrorBanner message={errorMsg} /> : null}

        <Input
          label="Full Name *"
          placeholder="e.g. Sam Wilson"
          value={name}
          onChangeText={setName}
          editable={!creating}
          leftIcon="person-outline"
        />

        <Input
          label="Login Email *"
          placeholder="staff.sam@quickcut.com"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          editable={!creating}
          leftIcon="mail-outline"
        />

        <View>
          <View style={styles.passwordHeader}>
            <AppText variant="micro" color="muted" weight="700">
              TEMPORARY PASSWORD *
            </AppText>
            <Button
              label="Regenerate"
              variant="ghost"
              size="sm"
              disabled={creating}
              onPress={() => setPassword(generateTemporaryPassword(10))}
            />
          </View>
          <Input
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            editable={!creating}
            leftIcon="lock-closed-outline"
          />
        </View>

        <Input
          label="Phone (Optional)"
          placeholder="+91 97777 33333"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          editable={!creating}
          leftIcon="call-outline"
        />

        <View style={styles.roleWrap}>
          <AppText variant="micro" color="muted" weight="700">
            ROLE
          </AppText>
          <View style={styles.roleRow}>
            {ROLE_OPTIONS.map(r => (
              <Chip
                key={r.id}
                label={r.label}
                selected={role === r.id}
                disabled={creating}
                onPress={() => setRole(r.id)}
              />
            ))}
          </View>
        </View>

        {__DEV__ ? (
          <Button
            label="Autofill Dev Staff Credentials"
            variant="ghost"
            size="sm"
            onPress={handleDevAutofill}
            disabled={creating}
          />
        ) : null}
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  formGap: {
    gap: 12
  },
  passwordHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  roleWrap: {
    gap: 8
  },
  roleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10
  },
  footerBtn: {
    flex: 1
  }
});
