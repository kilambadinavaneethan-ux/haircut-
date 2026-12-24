import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  mapSupabaseAuthError,
  normalizeIndianMobile,
  translate,
  validateStaffProvision
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Chip,
  FormErrorBanner,
  FormInput,
  ModalSheet,
  PasswordInput,
  SubmitButton,
  ValidationSummary
} from '@quickcut/ui';
import type { ProvisionableStaffRole } from '../services/ownerOperationsService';
import { generateTemporaryPassword } from '../utils/stats';

declare const __DEV__: boolean | undefined;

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
  const lang = 'en' as const;

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState(() => generateTemporaryPassword(10));
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<ProvisionableStaffRole>('barber');
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (visible) {
      setName('');
      setEmail('');
      setPassword(generateTemporaryPassword(10));
      setPhone('');
      setRole('barber');
      setHasAttemptedSubmit(false);
      setFieldErrors({});
      setErrorMsg(null);
      setCreating(false);
    }
  }, [visible]);

  const revalidate = (overrides: Record<string, string> = {}) => {
    const res = validateStaffProvision({
      fullName: 'name' in overrides ? overrides.name : name,
      email: 'email' in overrides ? overrides.email : email,
      phone: 'phone' in overrides ? overrides.phone : phone,
      password: 'password' in overrides ? overrides.password : password,
      lang
    });
    setFieldErrors(res.errors as Record<string, string>);
    return res;
  };

  const handleSubmit = async () => {
    if (creating) return;
    setHasAttemptedSubmit(true);
    setErrorMsg(null);

    const validation = revalidate();
    if (!validation.valid) {
      return;
    }

    setCreating(true);
    try {
      const normalizedPhone = phone.trim() ? normalizeIndianMobile(phone) : null;
      const res = await onCreate({
        name: name.trim(),
        email: email.trim(),
        password,
        phone: normalizedPhone,
        role
      });
      if (!res.ok) {
        setErrorMsg(
          mapSupabaseAuthError(
            { message: res.error || 'Failed to create staff account.' },
            {
              lang,
              context: 'provision'
            }
          )
        );
      }
    } finally {
      setCreating(false);
    }
  };

  const handleDevAutofill = () => {
    const suffix = Math.floor(100 + Math.random() * 900);
    setName(`Barber Staff ${suffix}`);
    setEmail(`staff.barber${suffix}@quickcut.com`);
    setPassword(generateTemporaryPassword(10));
    setPhone('+91 97777 33333');
    setRole('barber');
    setFieldErrors({});
    setErrorMsg(null);
  };

  const errorCount = Object.values(fieldErrors).filter(Boolean).length;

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
          <SubmitButton
            label="Create Account"
            loadingLabel="Creating Account..."
            variant="primary"
            loading={creating}
            onPress={handleSubmit}
            style={styles.footerBtn}
          />
        </View>
      }
    >
      <View style={styles.formGap}>
        {errorMsg ? (
          <FormErrorBanner
            message={errorMsg}
            onRetry={() => setErrorMsg(null)}
            retryLabel="Dismiss"
          />
        ) : null}

        <FormInput
          label="Full Name *"
          placeholder="e.g. Sam Wilson"
          value={name}
          onChangeText={val => {
            setName(val);
            if (hasAttemptedSubmit || fieldErrors.fullName) revalidate({ name: val });
          }}
          errorText={fieldErrors.fullName}
          editable={!creating}
          leftIcon="person-outline"
        />

        <FormInput
          label="Login Email *"
          placeholder="staff.sam@quickcut.com"
          value={email}
          onChangeText={val => {
            setEmail(val);
            if (hasAttemptedSubmit || fieldErrors.email) revalidate({ email: val });
          }}
          errorText={fieldErrors.email}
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
              onPress={() => {
                const nextPw = generateTemporaryPassword(10);
                setPassword(nextPw);
                if (hasAttemptedSubmit || fieldErrors.password) revalidate({ password: nextPw });
              }}
            />
          </View>
          <PasswordInput
            value={password}
            onChangeText={val => {
              setPassword(val);
              if (hasAttemptedSubmit || fieldErrors.password) revalidate({ password: val });
            }}
            errorText={fieldErrors.password}
            helperText={translate('validation.password_policy', lang)}
            editable={!creating}
          />
        </View>

        <FormInput
          label="Phone (Optional)"
          placeholder="+91 97777 33333"
          value={phone}
          onChangeText={val => {
            setPhone(val);
            if (hasAttemptedSubmit || fieldErrors.phone) revalidate({ phone: val });
          }}
          errorText={fieldErrors.phone}
          keyboardType="phone-pad"
          editable={!creating}
          leftIcon="call-outline"
        />

        <ValidationSummary errorCount={errorCount} />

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
    flexWrap: 'wrap',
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
    flexWrap: 'wrap',
    gap: 10
  },
  footerBtn: { flexGrow: 1, flexShrink: 1, flexBasis: 154, minWidth: 0 }
});
