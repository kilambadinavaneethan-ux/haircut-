import { openWebsite, useResponsiveLayout, useTheme } from '@quickcut/ui';
import React, { ComponentRef, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  LayoutChangeEvent,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  getCurrentAppEnvironment,
  getEnvironmentBadgeMeta,
  mapSupabaseAuthError,
  ReferralValidationResult,
  translate,
  validateConfirmPassword,
  validateCustomerSignUp,
  validateEmail,
  validateFullName,
  validateMobileNumber,
  validatePassword,
  validateTermsAccepted
} from '@quickcut/shared';
import type { FocusableInputHandle } from '@quickcut/ui';
import {
  GoogleSignInError,
  SessionUser,
  signInWithEmail,
  signInWithGoogle,
  signUpCustomerAccount,
  validateCustomerReferral
} from '../../services/authService';
import {
  AUTH_LIGHT,
  AUTH_DARK,
  type AuthPalette,
  AUTH_COPY,
  AUTH_GENDER_OPTIONS,
  AUTH_TIMINGS,
  type AuthGenderOption
} from './authTheme';
import {
  AuthSegmentedTabs,
  AuthSubmitButton,
  type AuthTabMode,
  FloatingLabelInput,
  PasswordStrengthMeter,
  SocialAuthButtons,
  triggerLightHaptic
} from './AuthMotionPrimitives';
import { photos } from '../../components/Editorial';
import { Wordmark } from '../../components/Brand';
import { ForgotPasswordSheet } from './ForgotPasswordSheet';

declare const __DEV__: boolean | undefined;

type CustomerAuthField =
  'fullName' | 'gender' | 'email' | 'phone' | 'password' | 'confirmPassword' | 'terms';

export interface AuthSuccessMeta {
  isNewRegistration?: boolean;
}

export interface AuthScreenProps {
  onAuthSuccess: (user?: SessionUser, meta?: AuthSuccessMeta) => void;
  onBack?: () => void;
  initialMode?: AuthTabMode;
  animateEntry?: boolean;
}

export function AuthScreen({
  onAuthSuccess,
  onBack,
  initialMode = 'signin',
  animateEntry = false
}: AuthScreenProps) {
  const { styles, palette } = useAuthStyles();
  const insets = useSafeAreaInsets();
  const { height: screenHeight, short, stack, gutter } = useResponsiveLayout();
  const appEnv = getCurrentAppEnvironment();
  const isProd = appEnv === 'production';
  const envBadge = getEnvironmentBadgeMeta(appEnv);
  const lang = 'en' as const;

  const isCompactDevice = screenHeight < 700;
  const heroExpandedHeight = short
    ? insets.top + 111
    : Math.round(Math.max(198, Math.min(280, screenHeight * (isCompactDevice ? 0.27 : 0.31))));
  const heroCompactHeight = Math.round(insets.top + 70);

  // Reduced motion preference
  const [reducedMotion, setReducedMotion] = useState(false);
  const sheetEntry = useRef(new Animated.Value(animateEntry ? 0 : 1)).current;
  useEffect(() => {
    if (!animateEntry || reducedMotion) {
      sheetEntry.setValue(1);
      return;
    }
    const reveal = Animated.timing(sheetEntry, {
      toValue: 1,
      duration: 190,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
      isInteraction: false
    });
    reveal.start();
    return () => reveal.stop();
  }, [animateEntry, reducedMotion, sheetEntry]);
  const formCrossfade = useRef(new Animated.Value(1)).current;
  const formSlideX = useRef(new Animated.Value(0)).current;
  const keyboardCollapse = useRef(new Animated.Value(0)).current;

  // Form state
  const [mode, setMode] = useState<AuthTabMode>(initialMode);
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<AuthGenderOption | null>(null);
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [referralValidation, setReferralValidation] = useState<ReferralValidationResult | null>(
    null
  );
  const [validatingReferral, setValidatingReferral] = useState(false);
  const [submitState, setSubmitState] = useState<'idle' | 'loading' | 'success'>('idle');
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<CustomerAuthField, string>>>({});
  const [formBanner, setFormBanner] = useState<{
    text: string;
    type: 'error' | 'success';
  } | null>(null);
  const [forgotVisible, setForgotVisible] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  const submitLockRef = useRef(false);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const fieldYRef = useRef<Partial<Record<CustomerAuthField, number>>>({});
  const fullNameRef = useRef<FocusableInputHandle>(null);
  const emailRef = useRef<FocusableInputHandle>(null);
  const phoneRef = useRef<FocusableInputHandle>(null);
  const passwordRef = useRef<FocusableInputHandle>(null);
  const confirmPasswordRef = useRef<FocusableInputHandle>(null);

  const fieldRefs: Partial<
    Record<CustomerAuthField, React.RefObject<FocusableInputHandle | null>>
  > = {
    fullName: fullNameRef,
    email: emailRef,
    phone: phoneRef,
    password: passwordRef,
    confirmPassword: confirmPasswordRef
  };

  // Detect OS reduced motion
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(enabled => {
        if (active) setReducedMotion(Boolean(enabled));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // Collapse header gracefully when keyboard opens on smaller Android displays
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => {
      setKeyboardOpen(true);
      Animated.timing(keyboardCollapse, {
        toValue: 1,
        duration: reducedMotion ? 0 : 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false
      }).start();
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardOpen(false);
      Animated.timing(keyboardCollapse, {
        toValue: 0,
        duration: reducedMotion ? 0 : 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false
      }).start();
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [keyboardCollapse, reducedMotion]);

  const isSignUp = mode === 'signup';
  const busy = submitState === 'loading' || submitState === 'success';

  const switchMode = (nextMode: AuthTabMode) => {
    if (nextMode === mode || busy) return;
    setFieldErrors({});
    setFormBanner(null);
    setHasAttemptedSubmit(false);
    setMode(nextMode);
    scrollRef.current?.scrollTo({ y: 0, animated: !reducedMotion });

    if (reducedMotion) return;
    const dir = nextMode === 'signup' ? 18 : -18;
    formCrossfade.setValue(0.3);
    formSlideX.setValue(dir);
    Animated.parallel([
      Animated.timing(formCrossfade, {
        toValue: 1,
        duration: AUTH_TIMINGS.tabSwitchMs,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true
      }),
      Animated.timing(formSlideX, {
        toValue: 0,
        duration: AUTH_TIMINGS.tabSwitchMs,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true
      })
    ]).start();
  };

  const handleFieldLayout = (field: CustomerAuthField, event: LayoutChangeEvent) => {
    fieldYRef.current[field] = event.nativeEvent.layout.y;
  };

  const focusAndScrollToField = (firstField: CustomerAuthField | null) => {
    if (!firstField) return;
    const targetY = Math.max(0, (fieldYRef.current[firstField] ?? 0) - 24);
    scrollRef.current?.scrollTo({ y: targetY, animated: !reducedMotion });
    setTimeout(() => fieldRefs[firstField]?.current?.focus(), 100);
  };

  const updateFieldError = (field: CustomerAuthField, errMsg: string | null) => {
    setFieldErrors(prev => {
      if (!prev[field] && !errMsg) return prev;
      const next = { ...prev };
      if (errMsg) next[field] = errMsg;
      else delete next[field];
      return next;
    });
  };

  const handleReferralCodeChange = async (text: string) => {
    const upper = text.toUpperCase();
    setReferralCode(upper);
    const trimmed = upper.trim();
    if (trimmed.length < 3) {
      setReferralValidation(null);
      return;
    }
    setValidatingReferral(true);
    try {
      const result = await validateCustomerReferral(trimmed);
      setReferralValidation(result);
    } catch {
      setReferralValidation(null);
    } finally {
      setValidatingReferral(false);
    }
  };

  const finalizeSuccess = (user: SessionUser, meta?: AuthSuccessMeta) => {
    triggerLightHaptic(!reducedMotion);
    setSubmitState('success');
    const delay = reducedMotion ? 120 : AUTH_TIMINGS.successCheckMs;
    setTimeout(() => {
      onAuthSuccess(user, meta);
    }, delay);
  };

  const executeSignIn = async (targetEmail: string, targetPassword: string) => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    Keyboard.dismiss();
    setFormBanner(null);
    setSubmitState('loading');
    try {
      const user = await signInWithEmail(targetEmail, targetPassword);
      finalizeSuccess(user, { isNewRegistration: false });
    } catch (err: unknown) {
      setSubmitState('idle');
      setFormBanner({
        text: mapSupabaseAuthError(err, { lang, context: 'signin' }),
        type: 'error'
      });
    } finally {
      submitLockRef.current = false;
    }
  };

  const handleSubmit = async () => {
    if (submitLockRef.current || busy) return;
    setHasAttemptedSubmit(true);
    setFormBanner(null);

    if (!isSignUp) {
      const nextErrors: Partial<Record<CustomerAuthField, string>> = {};
      const emailErr = validateEmail(email, lang);
      if (emailErr) nextErrors.email = emailErr;
      if (!password) nextErrors.password = translate('validation.password_required', lang);

      setFieldErrors(nextErrors);
      if (Object.keys(nextErrors).length > 0) {
        focusAndScrollToField(nextErrors.email ? 'email' : 'password');
        return;
      }
      await executeSignIn(email, password);
      return;
    }

    // Mandatory gender — require selecting Male, Female, or Other before registration
    const validation = validateCustomerSignUp({
      fullName,
      gender: gender ?? undefined,
      email,
      phone,
      password,
      confirmPassword,
      termsAccepted,
      requireGender: true,
      requireTerms: true,
      requirePhone: false,
      lang
    });

    const filteredErrors: Partial<Record<CustomerAuthField, string>> = {};
    for (const [k, v] of Object.entries(validation.errors)) {
      if (k === 'gender') {
        if (gender !== 'male' && gender !== 'female' && gender !== 'other') {
          filteredErrors.gender = v || translate('gender.required', lang);
        }
      } else if (v) {
        filteredErrors[k as CustomerAuthField] = v;
      }
    }
    setFieldErrors(filteredErrors);
    if (Object.keys(filteredErrors).length > 0) {
      const order: CustomerAuthField[] = [
        'fullName',
        'email',
        'phone',
        'gender',
        'password',
        'confirmPassword',
        'terms'
      ];
      const first = order.find(f => Boolean(filteredErrors[f])) ?? null;
      focusAndScrollToField(first);
      return;
    }

    submitLockRef.current = true;
    Keyboard.dismiss();
    setSubmitState('loading');
    try {
      const normalizedPhoneInput = phone.trim()
        ? phone.trim().startsWith('+')
          ? phone.trim()
          : `+91${phone.replace(/\D/g, '')}`
        : '';

      const result = await signUpCustomerAccount({
        email,
        password,
        fullName,
        phone: normalizedPhoneInput,
        gender,
        referralCode: referralValidation?.valid ? referralValidation.referral_code : null
      });

      if (result.user) {
        finalizeSuccess(result.user, { isNewRegistration: true });
        return;
      }
      setSubmitState('idle');
      if (result.alreadyExists) {
        setFormBanner({
          text: 'Unable to complete registration. If you already have an account, try signing in or resetting your password.',
          type: 'error'
        });
        return;
      }
      if (result.needsEmailConfirmation) {
        switchMode('signin');
        setFormBanner({
          text: 'Account created! Please check your email inbox and confirm your address before signing in.',
          type: 'success'
        });
        return;
      }
      if (result.needsManualSignIn) {
        switchMode('signin');
        setFormBanner({
          text: 'Account created! Sign in with your new credentials to get started.',
          type: 'success'
        });
      }
    } catch (err: unknown) {
      setSubmitState('idle');
      setFormBanner({
        text: mapSupabaseAuthError(err, { lang, context: 'signup' }),
        type: 'error'
      });
    } finally {
      submitLockRef.current = false;
    }
  };

  const handleGoogleSignIn = async () => {
    if (submitLockRef.current || busy) return;
    submitLockRef.current = true;
    setSubmitState('loading');
    setFormBanner(null);
    try {
      const user = await signInWithGoogle();
      if (user) {
        finalizeSuccess(user, { isNewRegistration: false });
      } else {
        setSubmitState('idle');
      }
    } catch (err: unknown) {
      setSubmitState('idle');
      setFormBanner({
        text:
          err instanceof GoogleSignInError
            ? err.message
            : mapSupabaseAuthError(err, { lang, context: 'signin' }),
        type: 'error'
      });
    } finally {
      submitLockRef.current = false;
    }
  };

  const handleQuickStagingLogin = () => {
    if (!__DEV__ || isProd) return;
    const devEmail =
      process.env.EXPO_PUBLIC_STAGING_TEST_CUSTOMER_EMAIL?.trim() ||
      'customer.male@staging.trimly.test';
    const devPassword = process.env.EXPO_PUBLIC_STAGING_TEST_CUSTOMER_PASSWORD?.trim() || '';

    setMode('signin');
    setFieldErrors({});
    setHasAttemptedSubmit(false);
    setEmail(devEmail);

    if (devPassword) {
      setPassword(devPassword);
      setFormBanner(null);
    } else {
      setFormBanner({
        text: 'Email filled. Set EXPO_PUBLIC_STAGING_TEST_CUSTOMER_PASSWORD in your local .env.staging to prefill the password too.',
        type: 'error'
      });
      passwordRef.current?.focus();
    }
  };

  const heroHeight = keyboardCollapse.interpolate({
    inputRange: [0, 1],
    outputRange: [heroExpandedHeight, heroCompactHeight]
  });
  const heroLogoSize = keyboardOpen || short ? 116 : stack ? 148 : 178;
  const passwordsMatch = isSignUp && confirmPassword.length > 0 && password === confirmPassword;

  return (
    <View style={styles.root}>
      <StatusBar style="light" />

      {/* ---------------------- SALON PHOTO HERO ---------------------- */}
      <Animated.View
        style={[
          styles.heroSection,
          {
            height: heroHeight,
            paddingTop: Math.max(insets.top, 10)
          }
        ]}
      >
        <Image
          source={photos.barber}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          accessible={false}
        />
        <View pointerEvents="none" style={styles.heroShade} />
        {onBack ? (
          <TouchableOpacity
            onPress={onBack}
            style={[styles.backPill, { top: Math.max(insets.top, 8) + 6 }]}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Back to All Apps"
          >
            <Ionicons name="arrow-back" size={16} color={palette.softGold} />
          </TouchableOpacity>
        ) : null}

        {envBadge.label && !isProd ? (
          <View
            style={[
              styles.envBadge,
              {
                top: Math.max(insets.top, 8) + 8,
                backgroundColor: envBadge.color || '#D97706'
              }
            ]}
          >
            <Text style={styles.envBadgeText}>{envBadge.label === 'BETA' ? 'BETA' : 'DEV'}</Text>
          </View>
        ) : null}

        <View style={[styles.heroCenter, keyboardOpen && { alignSelf: 'center' }]}>
          <Wordmark width={heroLogoSize} light />
        </View>
      </Animated.View>

      {/* ---------------------- BOTTOM CREAM AUTH SHEET ---------------------- */}
      <Animated.View
        style={[
          styles.authSheet,
          {
            opacity: sheetEntry,
            transform: [
              { translateY: sheetEntry.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }
            ]
          }
        ]}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.flex}
        >
          <ScrollView
            ref={scrollRef}
            style={styles.flex}
            contentContainerStyle={[
              styles.scrollContent,
              { paddingHorizontal: stack ? gutter : 24 },
              { paddingBottom: Math.max(insets.bottom, 16) + 28 }
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.welcomeHeading}>
              {isSignUp ? AUTH_COPY.signUpTitle : AUTH_COPY.signInTitle}
            </Text>
            <Text style={styles.welcomeSubtitle}>
              {isSignUp ? AUTH_COPY.signUpSubtitle : AUTH_COPY.signInSubtitle}
            </Text>

            <AuthSegmentedTabs
              mode={mode}
              onChangeMode={switchMode}
              reducedMotion={reducedMotion}
              disabled={busy}
            />

            {formBanner ? (
              <TouchableOpacity
                activeOpacity={0.9}
                onPress={() => setFormBanner(null)}
                style={[
                  styles.banner,
                  formBanner.type === 'success' ? styles.bannerSuccess : styles.bannerError
                ]}
              >
                <Ionicons
                  name={formBanner.type === 'success' ? 'checkmark-circle' : 'alert-circle'}
                  size={19}
                  color={formBanner.type === 'success' ? palette.successGreen : palette.errorRed}
                />
                <Text
                  style={[
                    styles.bannerText,
                    {
                      color: formBanner.type === 'success' ? palette.successGreen : palette.errorRed
                    }
                  ]}
                >
                  {formBanner.text}
                </Text>
                <Ionicons name="close" size={16} color={palette.secondaryText} />
              </TouchableOpacity>
            ) : null}

            <Animated.View
              style={{
                opacity: formCrossfade,
                transform: [{ translateX: formSlideX }]
              }}
            >
              {isSignUp ? (
                <FloatingLabelInput
                  ref={fullNameRef}
                  onWrapperLayout={e => handleFieldLayout('fullName', e)}
                  label="Full name"
                  leftIcon="person-outline"
                  value={fullName}
                  onChangeText={val => {
                    setFullName(val);
                    if (hasAttemptedSubmit || fieldErrors.fullName) {
                      updateFieldError('fullName', validateFullName(val, lang));
                    }
                  }}
                  errorText={fieldErrors.fullName}
                  autoCapitalize="words"
                  autoComplete="name"
                  textContentType="name"
                  returnKeyType="next"
                  onSubmitEditing={() => emailRef.current?.focus()}
                  reducedMotion={reducedMotion}
                />
              ) : null}

              <FloatingLabelInput
                ref={emailRef}
                onWrapperLayout={e => handleFieldLayout('email', e)}
                label="Email address"
                leftIcon="mail-outline"
                value={email}
                onChangeText={val => {
                  setEmail(val);
                  if (hasAttemptedSubmit || fieldErrors.email) {
                    updateFieldError('email', validateEmail(val, lang));
                  }
                }}
                errorText={fieldErrors.email}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="next"
                onSubmitEditing={() =>
                  isSignUp ? phoneRef.current?.focus() : passwordRef.current?.focus()
                }
                reducedMotion={reducedMotion}
              />

              {isSignUp ? (
                <>
                  <FloatingLabelInput
                    ref={phoneRef}
                    onWrapperLayout={e => handleFieldLayout('phone', e)}
                    label="Mobile number (Optional)"
                    leftIcon="call-outline"
                    prefixText="+91"
                    value={phone}
                    onChangeText={val => {
                      const clean = val.replace(/[^\d\s]/g, '').slice(0, 12);
                      setPhone(clean);
                      if (hasAttemptedSubmit || fieldErrors.phone) {
                        const checkVal = clean.trim() ? `+91${clean.replace(/\D/g, '')}` : '';
                        updateFieldError(
                          'phone',
                          validateMobileNumber(checkVal, { required: false, lang })
                        );
                      }
                    }}
                    errorText={fieldErrors.phone}
                    keyboardType="phone-pad"
                    autoComplete="tel"
                    textContentType="telephoneNumber"
                    returnKeyType="next"
                    onSubmitEditing={() => passwordRef.current?.focus()}
                    reducedMotion={reducedMotion}
                  />

                  <View onLayout={e => handleFieldLayout('gender', e)} style={styles.genderSection}>
                    <Text style={styles.genderLabel}>Gender *</Text>
                    <View style={styles.genderGrid}>
                      {AUTH_GENDER_OPTIONS.map(opt => {
                        const selected = gender === opt.value;
                        return (
                          <TouchableOpacity
                            key={opt.value}
                            activeOpacity={0.82}
                            accessibilityRole="radio"
                            accessibilityState={{ selected }}
                            onPress={() => {
                              setGender(opt.value);
                              if (fieldErrors.gender) {
                                updateFieldError('gender', null);
                              }
                            }}
                            style={[
                              styles.genderChip,
                              selected
                                ? styles.genderChipActive
                                : fieldErrors.gender
                                  ? styles.genderChipError
                                  : styles.genderChipIdle
                            ]}
                          >
                            <Ionicons
                              name={opt.icon}
                              size={14}
                              color={selected ? palette.onAction : palette.link}
                            />
                            <Text
                              style={[
                                styles.genderChipText,
                                selected ? styles.genderChipTextActive : styles.genderChipTextIdle
                              ]}
                            >
                              {opt.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    {fieldErrors.gender ? (
                      <Text accessibilityRole="alert" style={styles.termsErrText}>
                        {fieldErrors.gender}
                      </Text>
                    ) : null}
                  </View>
                </>
              ) : null}

              <FloatingLabelInput
                ref={passwordRef}
                onWrapperLayout={e => handleFieldLayout('password', e)}
                label="Password"
                leftIcon="lock-closed-outline"
                isPassword
                value={password}
                onChangeText={val => {
                  setPassword(val);
                  if (hasAttemptedSubmit || fieldErrors.password) {
                    updateFieldError(
                      'password',
                      isSignUp
                        ? validatePassword(val, lang)
                        : !val
                          ? translate('validation.password_required', lang)
                          : null
                    );
                  }
                  if (isSignUp && (hasAttemptedSubmit || fieldErrors.confirmPassword)) {
                    updateFieldError(
                      'confirmPassword',
                      validateConfirmPassword(val, confirmPassword, lang)
                    );
                  }
                }}
                errorText={fieldErrors.password}
                autoComplete={isSignUp ? 'new-password' : 'current-password'}
                textContentType={isSignUp ? 'newPassword' : 'password'}
                returnKeyType={isSignUp ? 'next' : 'done'}
                onSubmitEditing={() =>
                  isSignUp ? confirmPasswordRef.current?.focus() : void handleSubmit()
                }
                reducedMotion={reducedMotion}
              />

              {isSignUp ? <PasswordStrengthMeter password={password} /> : null}

              {isSignUp ? (
                <>
                  <FloatingLabelInput
                    ref={confirmPasswordRef}
                    onWrapperLayout={e => handleFieldLayout('confirmPassword', e)}
                    label="Confirm password"
                    leftIcon="shield-checkmark-outline"
                    isPassword
                    value={confirmPassword}
                    onChangeText={val => {
                      setConfirmPassword(val);
                      if (hasAttemptedSubmit || fieldErrors.confirmPassword) {
                        updateFieldError(
                          'confirmPassword',
                          validateConfirmPassword(password, val, lang)
                        );
                      }
                    }}
                    errorText={fieldErrors.confirmPassword}
                    helperText={passwordsMatch ? 'Passwords match' : undefined}
                    autoComplete="new-password"
                    textContentType="newPassword"
                    returnKeyType="done"
                    reducedMotion={reducedMotion}
                  />

                  <FloatingLabelInput
                    label="Referral code (Optional)"
                    leftIcon="gift-outline"
                    value={referralCode}
                    onChangeText={val => void handleReferralCodeChange(val)}
                    autoCapitalize="characters"
                    helperText={
                      validatingReferral
                        ? 'Checking code...'
                        : referralValidation?.valid
                          ? `Applied: ${referralValidation.referrer_name || referralValidation.referral_code}`
                          : undefined
                    }
                    rightSlot={
                      referralValidation?.valid ? (
                        <Ionicons name="checkmark-circle" size={19} color={palette.successGreen} />
                      ) : null
                    }
                    reducedMotion={reducedMotion}
                  />

                  <View onLayout={e => handleFieldLayout('terms', e)} style={styles.termsWrap}>
                    <View
                      style={[styles.termsRow, fieldErrors.terms ? styles.termsRowError : null]}
                    >
                      <TouchableOpacity
                        onPress={() => {
                          const next = !termsAccepted;
                          setTermsAccepted(next);
                          if (hasAttemptedSubmit || fieldErrors.terms) {
                            updateFieldError('terms', validateTermsAccepted(next, true, lang));
                          }
                        }}
                        activeOpacity={0.82}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: termsAccepted }}
                        accessibilityLabel="I agree to Trimmly’s Terms of Service and Privacy Policy"
                        hitSlop={10}
                      >
                        <Ionicons
                          name={termsAccepted ? 'checkbox' : 'square-outline'}
                          size={21}
                          color={
                            fieldErrors.terms
                              ? palette.errorRed
                              : termsAccepted
                                ? palette.link
                                : palette.secondaryText
                          }
                        />
                      </TouchableOpacity>
                      <Text style={styles.termsText}>
                        I agree to Trimmly’s{' '}
                        <Text
                          accessibilityRole="link"
                          style={styles.legalLink}
                          onPress={() => void openWebsite('terms')}
                        >
                          Terms of Service
                        </Text>{' '}
                        and{' '}
                        <Text
                          accessibilityRole="link"
                          style={styles.legalLink}
                          onPress={() => void openWebsite('privacy')}
                        >
                          Privacy Policy
                        </Text>
                        .
                      </Text>
                    </View>
                    {fieldErrors.terms ? (
                      <Text style={styles.termsErrText}>{fieldErrors.terms}</Text>
                    ) : null}
                  </View>
                </>
              ) : (
                <TouchableOpacity
                  onPress={() => setForgotVisible(true)}
                  activeOpacity={0.75}
                  style={styles.forgotLinkWrap}
                  accessibilityRole="button"
                >
                  <Text style={styles.forgotLink}>Forgot password?</Text>
                </TouchableOpacity>
              )}

              <AuthSubmitButton
                label={isSignUp ? 'Create Account' : 'Sign In'}
                loadingLabel={isSignUp ? 'Creating account...' : 'Signing in...'}
                state={submitState}
                reducedMotion={reducedMotion}
                onPress={() => void handleSubmit()}
              />

              <SocialAuthButtons onGooglePress={() => void handleGoogleSignIn()} disabled={busy} />

              <View style={styles.legalFooter}>
                <TouchableOpacity
                  accessibilityRole="link"
                  style={styles.policyLink}
                  onPress={() => void openWebsite('terms')}
                >
                  <Text style={styles.legalLink}>Terms of Service</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="link"
                  style={styles.policyLink}
                  onPress={() => void openWebsite('privacy')}
                >
                  <Text style={styles.legalLink}>Privacy Policy</Text>
                </TouchableOpacity>
              </View>

              {__DEV__ && !isProd && !isSignUp ? (
                <TouchableOpacity
                  onPress={handleQuickStagingLogin}
                  style={styles.devPrefillBtn}
                  activeOpacity={0.78}
                >
                  <Ionicons name="flask-outline" size={14} color={palette.secondaryText} />
                  <Text style={styles.devPrefillText}>Prefill staging test login</Text>
                </TouchableOpacity>
              ) : null}
            </Animated.View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Animated.View>

      <ForgotPasswordSheet
        visible={forgotVisible}
        initialEmail={email}
        reducedMotion={reducedMotion}
        onClose={() => setForgotVisible(false)}
      />
    </View>
  );
}

const createStyles = (palette: AuthPalette) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: palette.darkChocolate
    },
    flex: {
      flex: 1
    },
    heroSection: {
      backgroundColor: palette.darkChocolate,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      paddingHorizontal: 24
    },
    heroShade: {
      ...StyleSheet.absoluteFill,
      backgroundColor: 'rgba(35,16,9,0.16)',
      backgroundImage:
        'linear-gradient(65deg, rgba(30,11,6,0.94) 0%, rgba(45,19,11,0.44) 45%, rgba(45,19,11,0.03) 100%)'
    },
    backPill: {
      position: 'absolute',
      left: 16,
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: 'rgba(40, 19, 15, 0.72)',
      borderWidth: 1,
      borderColor: palette.goldMuted,
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 10
    },
    envBadge: {
      position: 'absolute',
      right: 16,
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: 999,
      zIndex: 10
    },
    envBadgeText: {
      color: palette.white,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.7
    },
    heroCenter: { alignSelf: 'flex-start', marginTop: 'auto', paddingBottom: 22 },
    authSheet: {
      marginTop: -18,
      flex: 1,
      backgroundColor: palette.creamBg,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      overflow: 'hidden',
      shadowColor: '#1E0D09',
      shadowOffset: { width: 0, height: -8 },
      shadowOpacity: 0.2,
      shadowRadius: 18,
      elevation: 10
    },
    scrollContent: {
      alignSelf: 'center',
      width: '100%',
      maxWidth: 560,
      paddingHorizontal: 24,
      paddingTop: 24
    },
    welcomeHeading: {
      fontSize: 26,
      fontWeight: '700',
      color: palette.primaryText,
      letterSpacing: -0.3
    },
    welcomeSubtitle: {
      fontSize: 13.5,
      lineHeight: 20,
      color: palette.secondaryText,
      marginTop: 4,
      marginBottom: 18
    },
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      borderRadius: 14,
      borderWidth: 1,
      paddingHorizontal: 14,
      paddingVertical: 11,
      marginBottom: 14
    },
    bannerError: {
      backgroundColor: palette.errorBg,
      borderColor: palette.errorBorder
    },
    bannerSuccess: {
      backgroundColor: palette.successBg,
      borderColor: palette.successBorder
    },
    bannerText: {
      flex: 1,
      fontSize: 12.5,
      fontWeight: '600',
      lineHeight: 18
    },
    genderSection: {
      marginBottom: 13
    },
    genderLabel: {
      fontSize: 12.5,
      fontWeight: '700',
      color: palette.secondaryText,
      marginBottom: 7,
      marginLeft: 2
    },
    genderGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8
    },
    genderChip: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: 12,
      borderWidth: 1.1
    },
    genderChipActive: {
      backgroundColor: palette.action,
      borderColor: palette.action
    },
    genderChipIdle: {
      backgroundColor: palette.field,
      borderColor: palette.borderNeutral
    },
    genderChipError: {
      backgroundColor: palette.errorBg,
      borderColor: palette.errorBorder
    },
    genderChipText: { flexShrink: 1, fontSize: 12.5, fontWeight: '600' },
    genderChipTextActive: {
      color: palette.onAction
    },
    genderChipTextIdle: {
      color: palette.primaryText
    },
    forgotLinkWrap: {
      minHeight: 48,
      justifyContent: 'center',
      alignSelf: 'flex-end',
      paddingVertical: 4,
      marginTop: -4,
      marginBottom: 14
    },
    forgotLink: {
      fontSize: 13,
      fontWeight: '700',
      color: palette.link
    },
    termsWrap: {
      marginBottom: 14
    },
    termsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: palette.field,
      borderWidth: 1,
      borderColor: palette.borderNeutral,
      borderRadius: 14,
      paddingHorizontal: 12,
      paddingVertical: 11
    },
    termsRowError: {
      borderColor: palette.errorRed,
      backgroundColor: palette.errorBg
    },
    termsText: {
      flex: 1,
      fontSize: 12.5,
      lineHeight: 18,
      color: palette.secondaryText
    },
    termsErrText: {
      fontSize: 12,
      fontWeight: '600',
      color: palette.errorRed,
      marginTop: 5,
      marginLeft: 4
    },
    legalFooter: {
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginTop: 12,
      gap: 16
    },
    policyLink: { minHeight: 48, justifyContent: 'center' },
    legalLink: { fontSize: 13, color: palette.link, fontWeight: '700' },
    devPrefillBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      alignSelf: 'center',
      marginTop: 14,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.borderStrong,
      backgroundColor: palette.creamSurface
    },
    devPrefillText: {
      fontSize: 11.5,
      fontWeight: '600',
      color: palette.secondaryText
    }
  });

const lightStyles = createStyles(AUTH_LIGHT);
const darkStyles = createStyles(AUTH_DARK);
function useAuthStyles() {
  const dark = useTheme().mode === 'dark';
  return { styles: dark ? darkStyles : lightStyles, palette: dark ? AUTH_DARK : AUTH_LIGHT };
}
