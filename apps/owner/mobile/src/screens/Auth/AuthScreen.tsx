import React, { ComponentRef, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  LayoutChangeEvent,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  getCurrentAppEnvironment,
  type SalonType,
  translate,
  UI_ERROR_COLORS,
  validateConfirmPassword,
  validateEmail,
  validateFullName,
  validateMobileNumber,
  validateOwnerFullSignUp,
  validateOwnerShopStep,
  validatePassword,
  validatePinCode,
  validateTermsAccepted
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  TrimlyLogo,
  FieldError,
  FocusableInputHandle,
  FormErrorBanner,
  FormInput,
  PasswordInput,
  Screen,
  SegmentedControl,
  SubmitButton,
  usePreferences,
  useTheme,
  ValidationSummary
} from '@quickcut/ui';
import type { AuthSignUpPayload, LatLngPoint } from '../../services/ownerAuthService';
import { AuthShopStep, OwnerShopField } from './AuthShopStep';

declare const __DEV__: boolean | undefined;

type OwnerAuthField =
  'fullName' | 'phone' | 'email' | 'password' | 'confirmPassword' | 'terms' | OwnerShopField;

export interface AuthScreenProps {
  loggingIn: boolean;
  authError: string | null;
  onClearError: () => void;
  onBack?: () => void;
  onSignIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  onSignUp: (
    payload: AuthSignUpPayload
  ) => Promise<{ ok: boolean; error?: string; needsEmailConfirmation?: boolean }>;
}

const AUTH_MODES = [
  { key: 'signin' as const, label: 'Sign In' },
  { key: 'signup' as const, label: 'Create Shop' }
];

export function AuthScreen({
  loggingIn,
  authError,
  onClearError,
  onBack,
  onSignIn,
  onSignUp
}: AuthScreenProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const lang = 'en' as const;
  const isDark = display.mode === 'dark';

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);

  const [shopName, setShopName] = useState('');
  const [salonType, setSalonType] = useState<SalonType | null>(null);
  const [shopAddress, setShopAddress] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [openingTime, setOpeningTime] = useState('09:00:00');
  const [closingTime, setClosingTime] = useState('21:00:00');
  const [shopLocation, setShopLocation] = useState<LatLngPoint | null>(null);
  const [showLocationPicker, setShowLocationPicker] = useState(true);

  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<OwnerAuthField, string>>>({});
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const submitLockRef = useRef(false);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const cardTopYRef = useRef(0);
  const fieldYRef = useRef<Partial<Record<OwnerAuthField, number>>>({});
  const fullNameRef = useRef<FocusableInputHandle>(null);
  const phoneRef = useRef<FocusableInputHandle>(null);
  const emailRef = useRef<FocusableInputHandle>(null);
  const passwordRef = useRef<FocusableInputHandle>(null);
  const confirmPasswordRef = useRef<FocusableInputHandle>(null);
  const shopNameRef = useRef<FocusableInputHandle>(null);
  const shopAddressRef = useRef<FocusableInputHandle>(null);
  const pinCodeRef = useRef<FocusableInputHandle>(null);
  const shopPhoneRef = useRef<FocusableInputHandle>(null);

  const fieldRefs: Partial<Record<OwnerAuthField, React.RefObject<FocusableInputHandle | null>>> = {
    fullName: fullNameRef,
    phone: phoneRef,
    email: emailRef,
    password: passwordRef,
    confirmPassword: confirmPasswordRef,
    shopName: shopNameRef,
    shopAddress: shopAddressRef,
    pinCode: pinCodeRef,
    shopPhone: shopPhoneRef
  };

  const isSignUp = mode === 'signup';

  const onFieldLayout = (field: OwnerAuthField, event: LayoutChangeEvent) => {
    fieldYRef.current[field] = event.nativeEvent.layout.y;
  };

  const scrollToFirstError = (field: OwnerAuthField | null) => {
    if (!field) return;
    const targetY = Math.max(0, cardTopYRef.current + (fieldYRef.current[field] ?? 0) - 24);
    scrollRef.current?.scrollTo({ y: targetY, animated: true });
    setTimeout(() => {
      fieldRefs[field]?.current?.focus();
    }, 100);
  };

  const setSingleFieldError = (field: OwnerAuthField, errMsg: string | null) => {
    setFieldErrors(prev => {
      if (!prev[field] && !errMsg) return prev;
      const next = { ...prev };
      if (errMsg) next[field] = errMsg;
      else delete next[field];
      return next;
    });
  };

  const revalidateShop = (overrides: Partial<AuthSignUpPayload & { pinCode: string }>) => {
    if (!hasAttemptedSubmit) return;
    const res = validateOwnerShopStep({
      salonType: overrides.salonType !== undefined ? overrides.salonType : salonType,
      shopName: overrides.shopName !== undefined ? overrides.shopName : shopName,
      shopAddress: overrides.shopAddress !== undefined ? overrides.shopAddress : shopAddress,
      shopPhone: overrides.shopPhone !== undefined ? overrides.shopPhone : shopPhone,
      pinCode: overrides.pinCode !== undefined ? overrides.pinCode : pinCode,
      openingTime: overrides.openingTime !== undefined ? overrides.openingTime : openingTime,
      closingTime: overrides.closingTime !== undefined ? overrides.closingTime : closingTime,
      lang
    });
    setFieldErrors(prev => {
      const next = { ...prev };
      for (const k of [
        'salonType',
        'shopName',
        'shopAddress',
        'shopPhone',
        'pinCode',
        'hours',
        'shopLocation'
      ] as const) {
        if (res.errors[k]) next[k] = res.errors[k];
        else delete next[k];
      }
      return next;
    });
  };

  const handleSubmit = async () => {
    if (submitLockRef.current || loggingIn) return;
    onClearError();
    setSuccessMsg(null);
    setHasAttemptedSubmit(true);

    if (!isSignUp) {
      const nextErrors: Partial<Record<OwnerAuthField, string>> = {};
      const emailErr = validateEmail(email, lang);
      if (emailErr) nextErrors.email = emailErr;
      if (!password) nextErrors.password = translate('validation.password_required', lang);

      setFieldErrors(nextErrors);
      if (Object.keys(nextErrors).length > 0) {
        scrollToFirstError(nextErrors.email ? 'email' : 'password');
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

    const validation = validateOwnerFullSignUp({
      fullName,
      phone,
      email,
      password,
      confirmPassword,
      termsAccepted,
      salonType,
      shopName,
      shopAddress,
      shopPhone,
      pinCode,
      openingTime,
      closingTime,
      lang
    });

    setFieldErrors(validation.errors);
    if (!validation.valid) {
      scrollToFirstError(validation.firstErrorField as OwnerAuthField | null);
      return;
    }

    submitLockRef.current = true;
    try {
      const res = await onSignUp({
        email,
        password,
        fullName,
        phone,
        shopName,
        salonType,
        shopAddress,
        shopPhone,
        pinCode,
        openingTime,
        closingTime,
        location: showLocationPicker ? shopLocation : null
      });
      if (res.needsEmailConfirmation) {
        setMode('signin');
        setFieldErrors({});
        setHasAttemptedSubmit(false);
        setSuccessMsg(
          'Account created! Please check your email inbox to confirm your address before signing in.'
        );
      }
    } finally {
      submitLockRef.current = false;
    }
  };

  const isProd = getCurrentAppEnvironment() === 'production';

  const handleQuickTestLogin = () => {
    if (!__DEV__ || isProd) return;
    const devEmail =
      process.env.EXPO_PUBLIC_STAGING_TEST_OWNER_EMAIL?.trim() ||
      'owner.primary@staging.trimly.test';
    const devPassword = process.env.EXPO_PUBLIC_STAGING_TEST_OWNER_PASSWORD?.trim() || '';
    setEmail(devEmail);
    setFieldErrors({});
    setHasAttemptedSubmit(false);
    setMode('signin');
    onClearError();
    if (devPassword) {
      setPassword(devPassword);
      void onSignIn(devEmail, devPassword);
    } else {
      passwordRef.current?.focus();
    }
  };

  const errorCount = Object.values(fieldErrors).filter(Boolean).length;
  const termsHasError = Boolean(fieldErrors.terms);
  const termsBorderColor = termsHasError
    ? isDark
      ? theme.colors.status.danger.border
      : UI_ERROR_COLORS.border
    : theme.colors.borderStrong;
  const termsBg = termsHasError
    ? isDark
      ? theme.colors.status.danger.bg
      : UI_ERROR_COLORS.background
    : theme.colors.surface;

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
            paddingHorizontal: theme.spacing.lg,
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
              <TrimlyLogo variant="transparent" size={42} accessibilityLabel="Trimmly Owner" />
            </View>
            <AppText variant="title" weight="800">
              Trimmly Owner
            </AppText>
            <AppText variant="caption" color="secondary" align="center">
              Salon Management, Live Queue & Revenue
            </AppText>
          </View>

          <View onLayout={e => (cardTopYRef.current = e.nativeEvent.layout.y)}>
            <Card style={styles.card}>
              <SegmentedControl
                options={AUTH_MODES}
                value={mode}
                onChange={next => {
                  setMode(next);
                  setFieldErrors({});
                  setHasAttemptedSubmit(false);
                  setSuccessMsg(null);
                  onClearError();
                }}
              />

              <View style={styles.titleBlock}>
                <AppText variant="heading" weight="800">
                  {isSignUp ? 'Register Owner & Salon' : 'Shop Owner Sign In'}
                </AppText>
                <AppText variant="caption" color="secondary">
                  {isSignUp
                    ? 'Create your owner account and list your salon to manage queues, stylists, and earnings.'
                    : 'Sign in to manage your live customer queue, staff stylists, services, and shop location.'}
                </AppText>
              </View>

              {authError ? (
                <FormErrorBanner message={authError} onRetry={onClearError} retryLabel="Dismiss" />
              ) : null}

              {successMsg ? (
                <Card
                  style={[
                    styles.successBox,
                    {
                      backgroundColor: theme.colors.status.success.bg,
                      borderColor: theme.colors.status.success.border
                    }
                  ]}
                >
                  <AppText variant="caption" color="success" weight="600">
                    {successMsg}
                  </AppText>
                </Card>
              ) : null}

              <View style={styles.formGap}>
                <AppText variant="micro" color="accent" weight="800" style={styles.sectionLabel}>
                  1. OWNER ACCOUNT DETAILS
                </AppText>

                {isSignUp ? (
                  <>
                    <FormInput
                      ref={fullNameRef}
                      onWrapperLayout={e => onFieldLayout('fullName', e)}
                      label="Owner Full Name *"
                      placeholder="Vikram Malhotra"
                      value={fullName}
                      onChangeText={val => {
                        setFullName(val);
                        if (hasAttemptedSubmit || fieldErrors.fullName) {
                          setSingleFieldError('fullName', validateFullName(val, lang));
                        }
                      }}
                      errorText={fieldErrors.fullName}
                      editable={!loggingIn}
                      leftIcon="person-outline"
                    />
                    <FormInput
                      ref={phoneRef}
                      onWrapperLayout={e => onFieldLayout('phone', e)}
                      label="Mobile Number *"
                      placeholder="+91 98765 12345"
                      value={phone}
                      onChangeText={val => {
                        setPhone(val);
                        if (hasAttemptedSubmit || fieldErrors.phone) {
                          setSingleFieldError(
                            'phone',
                            validateMobileNumber(val, { required: true, lang })
                          );
                        }
                      }}
                      errorText={fieldErrors.phone}
                      keyboardType="phone-pad"
                      editable={!loggingIn}
                      leftIcon="call-outline"
                    />
                  </>
                ) : null}

                <FormInput
                  ref={emailRef}
                  onWrapperLayout={e => onFieldLayout('email', e)}
                  label="Owner Email *"
                  placeholder="owner@example.com"
                  value={email}
                  onChangeText={val => {
                    setEmail(val);
                    if (hasAttemptedSubmit || fieldErrors.email) {
                      setSingleFieldError('email', validateEmail(val, lang));
                    }
                  }}
                  errorText={fieldErrors.email}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!loggingIn}
                  leftIcon="mail-outline"
                />

                <PasswordInput
                  ref={passwordRef}
                  onWrapperLayout={e => onFieldLayout('password', e)}
                  label="Password *"
                  placeholder="Enter password"
                  value={password}
                  onChangeText={val => {
                    setPassword(val);
                    if (hasAttemptedSubmit || fieldErrors.password) {
                      setSingleFieldError(
                        'password',
                        isSignUp
                          ? validatePassword(val, lang)
                          : !val
                            ? translate('validation.password_required', lang)
                            : null
                      );
                    }
                    if (isSignUp && (hasAttemptedSubmit || fieldErrors.confirmPassword)) {
                      setSingleFieldError(
                        'confirmPassword',
                        validateConfirmPassword(val, confirmPassword, lang)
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
                      onChangeText={val => {
                        setConfirmPassword(val);
                        if (hasAttemptedSubmit || fieldErrors.confirmPassword) {
                          setSingleFieldError(
                            'confirmPassword',
                            validateConfirmPassword(password, val, lang)
                          );
                        }
                      }}
                      errorText={fieldErrors.confirmPassword}
                      editable={!loggingIn}
                    />

                    <AuthShopStep
                      shopName={shopName}
                      onChangeShopName={val => {
                        setShopName(val);
                        if (hasAttemptedSubmit || fieldErrors.shopName)
                          revalidateShop({ shopName: val });
                      }}
                      salonType={salonType}
                      onChangeSalonType={val => {
                        setSalonType(val);
                        if (hasAttemptedSubmit || fieldErrors.salonType) {
                          revalidateShop({ salonType: val });
                        }
                      }}
                      shopAddress={shopAddress}
                      onChangeShopAddress={val => {
                        setShopAddress(val);
                        if (hasAttemptedSubmit || fieldErrors.shopAddress) {
                          revalidateShop({ shopAddress: val });
                        }
                      }}
                      shopPhone={shopPhone}
                      onChangeShopPhone={val => {
                        setShopPhone(val);
                        if (hasAttemptedSubmit || fieldErrors.shopPhone) {
                          revalidateShop({ shopPhone: val });
                        }
                      }}
                      pinCode={pinCode}
                      onChangePinCode={val => {
                        setPinCode(val);
                        if (hasAttemptedSubmit || fieldErrors.pinCode) {
                          setSingleFieldError(
                            'pinCode',
                            validatePinCode(val, { required: false, lang })
                          );
                        }
                      }}
                      openingTime={openingTime}
                      onChangeOpeningTime={val => {
                        setOpeningTime(val);
                        if (hasAttemptedSubmit || fieldErrors.hours)
                          revalidateShop({ openingTime: val });
                      }}
                      closingTime={closingTime}
                      onChangeClosingTime={val => {
                        setClosingTime(val);
                        if (hasAttemptedSubmit || fieldErrors.hours)
                          revalidateShop({ closingTime: val });
                      }}
                      shopLocation={shopLocation}
                      onChangeLocation={setShopLocation}
                      showLocationPicker={showLocationPicker}
                      onToggleLocationPicker={setShowLocationPicker}
                      fieldErrors={fieldErrors}
                      fieldRefs={fieldRefs}
                      onFieldLayout={onFieldLayout}
                      loggingIn={loggingIn}
                    />

                    <View onLayout={e => onFieldLayout('terms', e)}>
                      <TouchableOpacity
                        onPress={() => {
                          const next = !termsAccepted;
                          setTermsAccepted(next);
                          if (hasAttemptedSubmit || fieldErrors.terms) {
                            setSingleFieldError('terms', validateTermsAccepted(next, true, lang));
                          }
                        }}
                        activeOpacity={0.8}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: termsAccepted }}
                        style={[
                          styles.termsRow,
                          {
                            backgroundColor: termsBg,
                            borderColor: termsBorderColor,
                            borderRadius: theme.radius.md
                          }
                        ]}
                      >
                        <Ionicons
                          name={termsAccepted ? 'checkbox' : 'square-outline'}
                          size={20}
                          color={
                            termsHasError
                              ? UI_ERROR_COLORS.text
                              : termsAccepted
                                ? theme.colors.ink
                                : theme.colors.textMuted
                          }
                        />
                        <AppText variant="caption" weight="600" style={styles.termsText}>
                          I accept the Trimmly Owner Terms and Conditions & Privacy Policy.
                        </AppText>
                      </TouchableOpacity>
                      <FieldError message={fieldErrors.terms} />
                    </View>
                  </>
                ) : null}

                <ValidationSummary errorCount={errorCount} />

                <SubmitButton
                  label={isSignUp ? 'Create Account & Shop' : 'Sign In'}
                  loadingLabel={isSignUp ? 'Creating Account...' : 'Signing In...'}
                  variant="primary"
                  size="lg"
                  loading={loggingIn}
                  fullWidth
                  onPress={handleSubmit}
                />

                {__DEV__ && !isProd && !isSignUp ? (
                  <Button
                    label="Quick Test Login (owner.primary)"
                    variant="outline"
                    size="sm"
                    icon="flash-outline"
                    disabled={loggingIn}
                    onPress={handleQuickTestLogin}
                  />
                ) : null}
              </View>
            </Card>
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
  header: {
    alignItems: 'center',
    gap: 5,
    marginBottom: 18
  },
  logoCircle: {
    width: 64,
    height: 64,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6
  },
  card: {
    gap: 14,
    padding: 18
  },
  titleBlock: {
    gap: 3
  },
  successBox: {
    padding: 12
  },
  formGap: {
    gap: 8
  },
  sectionLabel: {
    letterSpacing: 0.7
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    minHeight: 46
  },
  termsText: {
    flex: 1,
    lineHeight: 18
  }
});
