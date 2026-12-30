import React, { ComponentRef, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  getCurrentAppEnvironment,
  mapSupabaseAuthError,
  translate,
  validateEmail,
  validateStaffSignIn
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  FocusableInputHandle,
  FormErrorBanner,
  FormInput,
  PasswordInput,
  Screen,
  SubmitButton,
  TrimlyLogo,
  useTheme,
  ValidationSummary
} from '@quickcut/ui';
import { signInStaffWithPassword } from '../../services/authService';

declare const __DEV__: boolean | undefined;

interface StaffAuthScreenProps {
  onLoginSuccess: () => void | Promise<void>;
  onBack?: () => void;
}

export function StaffAuthScreen({ onLoginSuccess, onBack }: StaffAuthScreenProps) {
  const theme = useTheme();
  const lang = 'en' as const;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<'email' | 'password', string>>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const submitLockRef = useRef(false);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const emailRef = useRef<FocusableInputHandle>(null);
  const passwordRef = useRef<FocusableInputHandle>(null);

  const executeLogin = async (targetEmail: string, targetPassword: string) => {
    if (submitLockRef.current) return;
    setErrorMessage(null);
    setHasAttemptedSubmit(true);

    const validation = validateStaffSignIn({
      email: targetEmail,
      password: targetPassword,
      lang
    });
    setFieldErrors(validation.errors);
    if (!validation.valid) {
      if (validation.firstErrorField === 'email') emailRef.current?.focus();
      else passwordRef.current?.focus();
      return;
    }

    submitLockRef.current = true;
    setLoading(true);
    try {
      await signInStaffWithPassword(targetEmail, targetPassword);
      await onLoginSuccess();
    } catch (err: unknown) {
      setErrorMessage(mapSupabaseAuthError(err, { lang, context: 'signin' }));
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  };

  const handleLogin = async () => {
    await executeLogin(email, password);
  };

  const isProd = getCurrentAppEnvironment() === 'production';

  const handleQuickTestLogin = () => {
    if (!__DEV__ || isProd) return;
    const devEmail =
      process.env.EXPO_PUBLIC_STAGING_TEST_STAFF_EMAIL?.trim() ||
      'staff.active@staging.trimly.test';
    const devPassword = process.env.EXPO_PUBLIC_STAGING_TEST_STAFF_PASSWORD?.trim() || '';
    setFieldErrors({});
    setHasAttemptedSubmit(false);
    setEmail(devEmail);
    if (devPassword) {
      setPassword(devPassword);
      void executeLogin(devEmail, devPassword);
    } else {
      passwordRef.current?.focus();
    }
  };

  const errorCount = Object.values(fieldErrors).filter(Boolean).length;

  return (
    <Screen paddingHorizontal={0} paddingTop={0} edges={['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardWrap}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.keyboardWrap}
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.xl,
            paddingTop: theme.spacing.lg,
            paddingBottom: theme.spacing.xl + 16
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {onBack ? (
            <View style={styles.backRow}>
              <Button
                label="Back to All Apps"
                variant="ghost"
                size="sm"
                icon="arrow-back"
                onPress={onBack}
              />
            </View>
          ) : null}

          <View style={styles.brandArea}>
            <View
              style={[
                styles.iconCircle,
                {
                  backgroundColor: '#381B15',
                  borderColor: theme.colors.accent
                },
                theme.shadows.md
              ]}
            >
              <TrimlyLogo variant="transparent" size={42} accessibilityLabel="Trimmly Staff" />
            </View>
            <AppText variant="title" weight="800">
              Trimmly Staff
            </AppText>
            <View style={[styles.brandDivider, { backgroundColor: theme.colors.accent }]} />
            <AppText variant="subheading" color="accent" weight="700">
              Your style. Your time.
            </AppText>
            <AppText variant="caption" color="secondary" align="center">
              Manage today&apos;s queue, walk-ins, and chair stations
            </AppText>
          </View>

          <Card style={styles.card}>
            <AppText variant="heading" weight="800">
              Sign In to Station
            </AppText>
            <AppText variant="caption" color="secondary" style={styles.cardSubtext}>
              Enter your barber or stylist credentials
            </AppText>

            {errorMessage ? (
              <View style={styles.alertWrap}>
                <FormErrorBanner
                  message={errorMessage}
                  onRetry={() => setErrorMessage(null)}
                  retryLabel="Dismiss"
                />
              </View>
            ) : null}

            <View style={styles.fieldsGap}>
              <FormInput
                ref={emailRef}
                label="Staff Email"
                placeholder="staff@example.com"
                value={email}
                onChangeText={text => {
                  setEmail(text);
                  if (errorMessage) setErrorMessage(null);
                  if (hasAttemptedSubmit || fieldErrors.email) {
                    const err = validateEmail(text, lang);
                    setFieldErrors(prev => {
                      const next = { ...prev };
                      if (err) next.email = err;
                      else delete next.email;
                      return next;
                    });
                  }
                }}
                errorText={fieldErrors.email}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                leftIcon="mail-outline"
              />

              <PasswordInput
                ref={passwordRef}
                label="Password"
                placeholder="Enter password"
                value={password}
                onChangeText={text => {
                  setPassword(text);
                  if (errorMessage) setErrorMessage(null);
                  if (hasAttemptedSubmit || fieldErrors.password) {
                    const err = !text ? translate('validation.password_required', lang) : null;
                    setFieldErrors(prev => {
                      const next = { ...prev };
                      if (err) next.password = err;
                      else delete next.password;
                      return next;
                    });
                  }
                }}
                errorText={fieldErrors.password}
              />

              <ValidationSummary errorCount={errorCount} />

              <SubmitButton
                label="Open Station Queue"
                loadingLabel="Signing In..."
                variant="primary"
                size="lg"
                iconRight="arrow-forward"
                loading={loading}
                fullWidth
                onPress={handleLogin}
              />

              {__DEV__ && !isProd ? (
                <Button
                  label="Quick Test Login (staff.active)"
                  variant="outline"
                  size="sm"
                  icon="flash-outline"
                  disabled={loading}
                  onPress={handleQuickTestLogin}
                />
              ) : null}
            </View>
          </Card>

          <View style={styles.footer}>
            <Ionicons name="shield-checkmark-outline" size={14} color={theme.colors.textMuted} />
            <AppText variant="caption" color="muted">
              Secure Staff Access Only
            </AppText>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  keyboardWrap: {
    flex: 1
  },
  backRow: {
    alignSelf: 'flex-start',
    marginBottom: 8
  },
  brandArea: {
    alignItems: 'center',
    marginBottom: 22,
    gap: 5
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8
  },
  brandDivider: {
    width: 36,
    height: 2,
    borderRadius: 1,
    marginVertical: 2
  },
  card: {
    padding: 18
  },
  cardSubtext: {
    marginTop: 2,
    marginBottom: 14
  },
  alertWrap: {
    marginBottom: 14
  },
  fieldsGap: {
    gap: 12
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 20
  }
});
