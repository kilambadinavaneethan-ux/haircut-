import React, { ComponentRef, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  LayoutChangeEvent,
  Platform,
  ScrollView,
  StyleSheet,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  ADMIN_PROVISION_SCOPES,
  ADMIN_ROLE_META,
  type AdminProvisionScope,
  getCurrentAppEnvironment,
  isValidAdminProvisionScope,
  translate,
  validateAdminAuthSignUp,
  validateConfirmPassword,
  validateEmail,
  validateFullName,
  validateMobileNumber,
  validatePassword
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  FilterChips,
  FocusableInputHandle,
  TrimlyLogo,
  FormErrorBanner,
  FormInput,
  PasswordInput,
  Screen,
  SegmentedControl,
  SubmitButton,
  useTheme,
  ValidationSummary
} from '@quickcut/ui';

declare const __DEV__: boolean | undefined;

type AdminAuthField =
  | 'scope'
  | 'fullName'
  | 'phone'
  | 'email'
  | 'password'
  | 'confirmPassword'
  | 'authorizerEmail'
  | 'authorizerPassword';

export interface AuthScreenProps {
  loggingIn: boolean;
  authError: string | null;
  authSuccess?: string | null;
  onClearError: () => void;
  onBack?: () => void;
  onSignIn: (email: string, password: string) => Promise<void>;
  onSignUp: (params: {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
    scope: AdminProvisionScope;
    authorizerEmail: string;
    authorizerPassword: string;
  }) => Promise<{ signedIn: boolean; shouldSwitchToSignIn?: boolean }>;
}

const AUTH_MODES = [
  { key: 'signin' as const, label: 'Sign In' },
  { key: 'signup' as const, label: 'Create Account' }
];

export function AuthScreen({
  loggingIn,
  authError,
  authSuccess,
  onClearError,
  onBack,
  onSignIn,
  onSignUp
}: AuthScreenProps) {
  const theme = useTheme();
  const lang = 'en' as const;

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [adminScope, setAdminScope] = useState<AdminProvisionScope | null>(null);
  const [authorizerEmail, setAuthorizerEmail] = useState('');
  const [authorizerPassword, setAuthorizerPassword] = useState('');
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<AdminAuthField, string>>>({});

  const submitLockRef = useRef(false);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const cardTopYRef = useRef(0);
  const fieldYRef = useRef<Partial<Record<AdminAuthField, number>>>({});
  const fullNameRef = useRef<FocusableInputHandle>(null);
  const phoneRef = useRef<FocusableInputHandle>(null);
  const emailRef = useRef<FocusableInputHandle>(null);
  const passwordRef = useRef<FocusableInputHandle>(null);
  const confirmPasswordRef = useRef<FocusableInputHandle>(null);
  const authorizerEmailRef = useRef<FocusableInputHandle>(null);
  const authorizerPasswordRef = useRef<FocusableInputHandle>(null);

  const fieldRefs: Partial<Record<AdminAuthField, React.RefObject<FocusableInputHandle | null>>> = {
    fullName: fullNameRef,
    phone: phoneRef,
    email: emailRef,
    password: passwordRef,
    confirmPassword: confirmPasswordRef,
    authorizerEmail: authorizerEmailRef,
    authorizerPassword: authorizerPasswordRef
  };

  const isSignUp = mode === 'signup';

  const onFieldLayout = (field: AdminAuthField, event: LayoutChangeEvent) => {
    fieldYRef.current[field] = event.nativeEvent.layout.y;
  };

  const scrollToError = (field: AdminAuthField | null) => {
    if (!field) return;
    const targetY = Math.max(0, cardTopYRef.current + (fieldYRef.current[field] ?? 0) - 24);
    scrollRef.current?.scrollTo({ y: targetY, animated: true });
    setTimeout(() => {
      fieldRefs[field]?.current?.focus();
    }, 100);
  };

  const updateFieldError = (field: AdminAuthField, errMsg: string | null) => {
    setFieldErrors(prev => {
      if (!prev[field] && !errMsg) return prev;
      const next = { ...prev };
      if (errMsg) next[field] = errMsg;
      else delete next[field];
      return next;
    });
  };

  const handleSubmit = async () => {
    if (submitLockRef.current || loggingIn) return;
    onClearError();
    setHasAttemptedSubmit(true);

    if (!isSignUp) {
      const nextErrors: Partial<Record<AdminAuthField, string>> = {};
      const emailErr = validateEmail(email, lang);
      if (emailErr) nextErrors.email = emailErr;
      if (!password) nextErrors.password = translate('validation.password_required', lang);

      setFieldErrors(nextErrors);
      if (Object.keys(nextErrors).length > 0) {
        scrollToError(nextErrors.email ? 'email' : 'password');
        return;
      }

      submitLockRef.current = true;
      try {
        await onSignIn(email, password);
      } finally {
        submitLockRef.current = false;
      }
      return;
    }

    const validation = validateAdminAuthSignUp({
      fullName,
      phone,
      email,
      password,
      confirmPassword,
      scope: adminScope,
      authorizerEmail,
      authorizerPassword,
      lang
    });

    setFieldErrors(validation.errors as Partial<Record<AdminAuthField, string>>);
    if (!validation.valid || !isValidAdminProvisionScope(adminScope)) {
      scrollToError((validation.firstErrorField as AdminAuthField) ?? null);
      return;
    }

    submitLockRef.current = true;
    try {
      const result = await onSignUp({
        fullName,
        email,
        password,
        phone,
        scope: adminScope,
        authorizerEmail,
        authorizerPassword
      });
      if (result.shouldSwitchToSignIn) {
        setMode('signin');
        setFieldErrors({});
        setHasAttemptedSubmit(false);
      }
    } finally {
      submitLockRef.current = false;
    }
  };

  const isProd = getCurrentAppEnvironment() === 'production';

  const handleQuickTestLogin = () => {
    if (!__DEV__ || isProd) return;
    const devEmail =
      process.env.EXPO_PUBLIC_STAGING_TEST_ADMIN_EMAIL?.trim() ||
      'admin.super@staging.trimly.test';
    const devPassword = process.env.EXPO_PUBLIC_STAGING_TEST_ADMIN_PASSWORD?.trim() || '';
    setMode('signin');
    setFieldErrors({});
    setHasAttemptedSubmit(false);
    setEmail(devEmail);
    onClearError();
    if (devPassword) {
      setPassword(devPassword);
      void onSignIn(devEmail, devPassword);
    } else {
      passwordRef.current?.focus();
    }
  };

  const errorCount = Object.values(fieldErrors).filter(Boolean).length;

  return (
    <Screen paddingHorizontal={0} paddingTop={0} edges={['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {onBack ? (
            <Button
              label="Back to All Apps"
              icon="arrow-back"
              variant="outline"
              size="sm"
              onPress={onBack}
              style={styles.backBtn}
            />
          ) : null}

          <View style={styles.header}>
            <View
              style={[
                styles.logoCircle,
                {
                  backgroundColor: '#381B15',
                  borderColor: theme.colors.accent
                },
                theme.shadows.md
              ]}
            >
              <TrimlyLogo variant="transparent" size={42} accessibilityLabel="Trimly Admin" />
            </View>
            <AppText variant="title" weight="800" color="primary">
              Trimly Admin
            </AppText>
            <AppText variant="caption" color="secondary" style={styles.subtitle}>
              Platform Operations & Payments Console
            </AppText>
          </View>

          <View onLayout={e => (cardTopYRef.current = e.nativeEvent.layout.y)}>
            <Card padding={20} style={{ borderRadius: theme.radius.xl, gap: 12 }}>
              <SegmentedControl
                options={AUTH_MODES}
                value={mode}
                onChange={next => {
                  setMode(next);
                  setFieldErrors({});
                  setHasAttemptedSubmit(false);
                  onClearError();
                }}
              />

              <AppText variant="heading" weight="800" color="primary">
                {isSignUp ? 'Create Admin Account' : 'Administrator Sign In'}
              </AppText>
              <AppText variant="caption" color="secondary">
                {isSignUp
                  ? 'Requires verification from an active Super Admin account.'
                  : 'Sign in with a verified administrator account. Access is enforced server-side.'}
              </AppText>

              {authError ? (
                <FormErrorBanner
                  message={authError}
                  onRetry={onClearError}
                  retryLabel="Dismiss"
                  style={styles.errorBox}
                />
              ) : null}
              {authSuccess ? (
                <Card muted>
                  <AppText variant="caption" color="success" weight="700">
                    {authSuccess}
                  </AppText>
                </Card>
              ) : null}

              {isSignUp ? (
                <>
                  <FormInput
                    ref={fullNameRef}
                    onWrapperLayout={e => onFieldLayout('fullName', e)}
                    label="Full Name *"
                    leftIcon="person-outline"
                    placeholder="Elena Rostova"
                    value={fullName}
                    onChangeText={text => {
                      setFullName(text);
                      if (authError) onClearError();
                      if (hasAttemptedSubmit || fieldErrors.fullName) {
                        updateFieldError('fullName', validateFullName(text, lang));
                      }
                    }}
                    errorText={fieldErrors.fullName}
                    autoCapitalize="words"
                    editable={!loggingIn}
                  />
                  <FormInput
                    ref={phoneRef}
                    onWrapperLayout={e => onFieldLayout('phone', e)}
                    label="Phone Number (Optional)"
                    leftIcon="call-outline"
                    placeholder="+91 98000 12345"
                    value={phone}
                    onChangeText={text => {
                      setPhone(text);
                      if (hasAttemptedSubmit || fieldErrors.phone) {
                        updateFieldError(
                          'phone',
                          validateMobileNumber(text, { required: false, lang })
                        );
                      }
                    }}
                    errorText={fieldErrors.phone}
                    keyboardType="phone-pad"
                    editable={!loggingIn}
                  />
                  <AppText variant="caption" weight="700" color="secondary">
                    Admin Role Scope *
                  </AppText>
                  <FilterChips
                    scrollable
                    options={ADMIN_PROVISION_SCOPES.map(s => ({ key: s.key, label: s.label }))}
                    value={adminScope ?? ''}
                    onChange={val => {
                      setAdminScope(val as AdminProvisionScope);
                      updateFieldError('scope', null);
                    }}
                  />
                  {fieldErrors.scope ? (
                    <AppText variant="caption" color="danger">
                      {fieldErrors.scope}
                    </AppText>
                  ) : null}
                  {adminScope ? (
                    <View
                      style={{
                        borderWidth: 1,
                        borderColor: theme.colors.border,
                        backgroundColor: theme.colors.surfaceMuted,
                        borderRadius: 10,
                        padding: 10,
                        gap: 4
                      }}
                    >
                      <AppText variant="caption" weight="700">
                        Selected Role: {ADMIN_ROLE_META[adminScope].label}
                      </AppText>
                      <AppText variant="micro" color="secondary">
                        Access: {ADMIN_ROLE_META[adminScope].canAccess.join(' • ')}
                      </AppText>
                      <AppText variant="micro" color="muted">
                        Restricted: {ADMIN_ROLE_META[adminScope].cannotAccess.join(' • ')}
                      </AppText>
                    </View>
                  ) : (
                    <AppText variant="micro" color="muted">
                      Select a role to preview accessible pages and restrictions.
                    </AppText>
                  )}
                </>
              ) : null}

              <FormInput
                ref={emailRef}
                onWrapperLayout={e => onFieldLayout('email', e)}
                label={isSignUp ? 'New Admin Email *' : 'Admin Email *'}
                leftIcon="mail-outline"
                placeholder="admin@quickcut.com"
                value={email}
                onChangeText={text => {
                  setEmail(text);
                  if (authError) onClearError();
                  if (hasAttemptedSubmit || fieldErrors.email) {
                    updateFieldError('email', validateEmail(text, lang));
                  }
                }}
                errorText={fieldErrors.email}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!loggingIn}
              />

              <PasswordInput
                ref={passwordRef}
                onWrapperLayout={e => onFieldLayout('password', e)}
                label={isSignUp ? 'New Password *' : 'Password *'}
                placeholder="••••••••••••"
                value={password}
                onChangeText={text => {
                  setPassword(text);
                  if (authError) onClearError();
                  if (hasAttemptedSubmit || fieldErrors.password) {
                    updateFieldError(
                      'password',
                      isSignUp
                        ? validatePassword(text, lang)
                        : !text
                          ? translate('validation.password_required', lang)
                          : null
                    );
                  }
                  if (isSignUp && (hasAttemptedSubmit || fieldErrors.confirmPassword)) {
                    updateFieldError(
                      'confirmPassword',
                      validateConfirmPassword(text, confirmPassword, lang)
                    );
                  }
                }}
                errorText={fieldErrors.password}
                helperText={isSignUp ? translate('validation.password_policy', lang) : undefined}
                editable={!loggingIn}
              />

              {isSignUp ? (
                <>
                  <PasswordInput
                    ref={confirmPasswordRef}
                    onWrapperLayout={e => onFieldLayout('confirmPassword', e)}
                    label="Confirm Password *"
                    placeholder="Re-enter password"
                    value={confirmPassword}
                    onChangeText={text => {
                      setConfirmPassword(text);
                      if (hasAttemptedSubmit || fieldErrors.confirmPassword) {
                        updateFieldError(
                          'confirmPassword',
                          validateConfirmPassword(password, text, lang)
                        );
                      }
                    }}
                    errorText={fieldErrors.confirmPassword}
                    editable={!loggingIn}
                  />

                  <Card muted style={{ gap: 10 }}>
                    <AppText variant="micro" color="accent" weight="800">
                      AUTHORIZING SUPER ADMIN
                    </AppText>
                    <FormInput
                      ref={authorizerEmailRef}
                      onWrapperLayout={e => onFieldLayout('authorizerEmail', e)}
                      label="Authorizing Admin Email *"
                      leftIcon="shield-outline"
                      placeholder="admin@quickcut.com"
                      value={authorizerEmail}
                      onChangeText={text => {
                        setAuthorizerEmail(text);
                        if (hasAttemptedSubmit || fieldErrors.authorizerEmail) {
                          updateFieldError('authorizerEmail', validateEmail(text, lang));
                        }
                      }}
                      errorText={fieldErrors.authorizerEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!loggingIn}
                    />
                    <PasswordInput
                      ref={authorizerPasswordRef}
                      onWrapperLayout={e => onFieldLayout('authorizerPassword', e)}
                      label="Authorizing Admin Password *"
                      leftIcon="key-outline"
                      placeholder="••••••••••••"
                      value={authorizerPassword}
                      onChangeText={text => {
                        setAuthorizerPassword(text);
                        if (hasAttemptedSubmit || fieldErrors.authorizerPassword) {
                          updateFieldError(
                            'authorizerPassword',
                            !text ? translate('validation.password_required', lang) : null
                          );
                        }
                      }}
                      errorText={fieldErrors.authorizerPassword}
                      editable={!loggingIn}
                    />
                    {__DEV__ && !isProd ? (
                      <Button
                        label="Fill Staging Super Admin"
                        variant="ghost"
                        size="sm"
                        disabled={loggingIn}
                        onPress={() => {
                          const devEmail =
                            process.env.EXPO_PUBLIC_STAGING_TEST_ADMIN_EMAIL?.trim() ||
                            'admin.super@staging.trimly.test';
                          const devPassword =
                            process.env.EXPO_PUBLIC_STAGING_TEST_ADMIN_PASSWORD?.trim() || '';
                          setAuthorizerEmail(devEmail);
                          if (devPassword) setAuthorizerPassword(devPassword);
                          updateFieldError('authorizerEmail', null);
                          updateFieldError('authorizerPassword', null);
                        }}
                      />
                    ) : null}
                  </Card>
                </>
              ) : null}

              <ValidationSummary errorCount={errorCount} />

              <SubmitButton
                label={isSignUp ? 'Create Admin Account' : 'Access Admin Station'}
                loadingLabel={isSignUp ? 'Creating Account...' : 'Signing In...'}
                variant="primary"
                size="lg"
                fullWidth
                loading={loggingIn}
                onPress={() => void handleSubmit()}
              />

              {__DEV__ && !isProd && !isSignUp ? (
                <Button
                  label="Quick Test Login (admin.super)"
                  variant="outline"
                  size="sm"
                  icon="flash-outline"
                  disabled={loggingIn}
                  onPress={handleQuickTestLogin}
                />
              ) : null}
            </Card>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 24
  },
  backBtn: {
    alignSelf: 'flex-start',
    marginBottom: 18
  },
  header: {
    alignItems: 'center',
    marginBottom: 20
  },
  logoCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12
  },
  subtitle: {
    marginTop: 4
  },
  errorBox: {
    marginBottom: 4
  }
});
