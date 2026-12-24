import React, { ComponentRef, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  LayoutChangeEvent,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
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
  SessionUser,
  signInWithEmail,
  signInWithGoogle,
  signUpCustomerAccount,
  validateCustomerReferral
} from '../../services/authService';
import {
  AUTH_COLORS,
  AUTH_COPY,
  AUTH_GENDER_OPTIONS,
  AUTH_TIMINGS,
  type AuthGenderOption
} from './authTheme';
import {
  AuthSegmentedTabs,
  AuthSubmitButton,
  type AuthTabMode,
  CustomerBrandMark,
  FloatingLabelInput,
  PasswordStrengthMeter,
  SocialAuthButtons,
  triggerLightHaptic
} from './AuthMotionPrimitives';
import { ForgotPasswordSheet } from './ForgotPasswordSheet';

declare const __DEV__: boolean | undefined;

type CustomerAuthField =
  | 'fullName'
  | 'email'
  | 'phone'
  | 'password'
  | 'confirmPassword'
  | 'terms';

export interface AuthSuccessMeta {
  isNewRegistration?: boolean;
}

export interface AuthScreenProps {
  onAuthSuccess: (user?: SessionUser, meta?: AuthSuccessMeta) => void;
  onBack?: () => void;
  /** When true, runs the full cinematic 5-phase splash sequence in parallel with auth session resolution. */
  showSplashIntro?: boolean;
  /** True while Supabase session restoration is running. */
  authLoading?: boolean;
  /** True when an existing session was restored so the splash exits straight to Home without showing login. */
  isAuthenticated?: boolean;
  /** Called once the splash sequence completes (whether heading to Home or Login). */
  onIntroFinished?: () => void;
}

export function AuthScreen({
  onAuthSuccess,
  onBack,
  showSplashIntro = false,
  authLoading = false,
  isAuthenticated = false,
  onIntroFinished
}: AuthScreenProps) {
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const appEnv = getCurrentAppEnvironment();
  const isProd = appEnv === 'production';
  const envBadge = getEnvironmentBadgeMeta(appEnv);
  const lang = 'en' as const;

  const isCompactDevice = screenHeight < 700;
  const heroExpandedHeight = Math.round(
    Math.max(198, Math.min(280, screenHeight * (isCompactDevice ? 0.27 : 0.31)))
  );
  const heroCompactHeight = Math.round(Math.max(108, insets.top + 86));

  // Reduced motion preference
  const [reducedMotion, setReducedMotion] = useState(false);
  const [motionChecked, setMotionChecked] = useState(false);

  // Splash lifecycle
  const [splashStage, setSplashStage] = useState<'intro' | 'login'>(
    showSplashIntro ? 'intro' : 'login'
  );
  const [sweepActive, setSweepActive] = useState(false);
  const splashSettledRef = useRef(!showSplashIntro);
  const introTimerDoneRef = useRef(!showSplashIntro);
  const authLoadingRef = useRef(authLoading);
  const isAuthenticatedRef = useRef(isAuthenticated);

  // Keep refs updated for splash exit coordination
  useEffect(() => {
    authLoadingRef.current = authLoading;
  }, [authLoading]);
  useEffect(() => {
    isAuthenticatedRef.current = isAuthenticated;
  }, [isAuthenticated]);

  // Continuous cinematic animated values
  const rootOpacity = useRef(new Animated.Value(1)).current;
  const logoOpacity = useRef(new Animated.Value(showSplashIntro ? 0 : 1)).current;
  const logoScale = useRef(new Animated.Value(showSplashIntro ? 0.82 : 1)).current;
  const brandOpacity = useRef(new Animated.Value(showSplashIntro ? 0 : 1)).current;
  const brandTranslateY = useRef(new Animated.Value(showSplashIntro ? 14 : 0)).current;
  const taglineOpacity = useRef(new Animated.Value(showSplashIntro ? 0 : 1)).current;
  // 0 = centered splash, 1 = seated in top hero
  const transitionAnim = useRef(new Animated.Value(showSplashIntro ? 0 : 1)).current;
  const formCrossfade = useRef(new Animated.Value(1)).current;
  const formSlideX = useRef(new Animated.Value(0)).current;
  const keyboardCollapse = useRef(new Animated.Value(0)).current;

  // Form state
  const [mode, setMode] = useState<AuthTabMode>('signin');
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
      .catch(() => undefined)
      .finally(() => {
        if (active) setMotionChecked(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Coordinate smooth transition when splash finishes AND auth session check finishes
  const runSplashExit = useRef(() => {});
  runSplashExit.current = () => {
    if (splashSettledRef.current) return;
    if (!introTimerDoneRef.current || authLoadingRef.current) return;
    splashSettledRef.current = true;

    if (isAuthenticatedRef.current) {
      // Authenticated returning customer: fade straight into Home (never flash login!)
      if (reducedMotion) {
        onIntroFinished?.();
        return;
      }
      Animated.timing(rootOpacity, {
        toValue: 0,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true
      }).start(() => {
        onIntroFinished?.();
      });
      return;
    }

    // Logged-out customer: continuous single-scene transition to login sheet
    setSplashStage('login');
    if (reducedMotion) {
      transitionAnim.setValue(1);
      onIntroFinished?.();
      return;
    }
    Animated.timing(transitionAnim, {
      toValue: 1,
      duration: AUTH_TIMINGS.splashTransitionMs,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true
    }).start(() => {
      onIntroFinished?.();
    });
  };

  // Re-evaluate splash exit if authLoading completes after splash timeline
  useEffect(() => {
    if (!authLoading && introTimerDoneRef.current && !splashSettledRef.current) {
      runSplashExit.current();
    }
  }, [authLoading, isAuthenticated]);

  // Run 5-phase cinematic splash timeline ONCE on cold launch
  useEffect(() => {
    if (!showSplashIntro || !motionChecked) return;

    if (reducedMotion) {
      logoOpacity.setValue(1);
      logoScale.setValue(1);
      brandOpacity.setValue(1);
      brandTranslateY.setValue(0);
      taglineOpacity.setValue(1);
      const t = setTimeout(() => {
        introTimerDoneRef.current = true;
        runSplashExit.current();
      }, 360);
      return () => clearTimeout(t);
    }

    let cancelled = false;
    const sweepTimer = setTimeout(() => {
      if (!cancelled) setSweepActive(true);
    }, AUTH_TIMINGS.splashBgMs + 140);

    const sequence = Animated.sequence([
      // Phase 1: Background (0-250ms)
      Animated.delay(AUTH_TIMINGS.splashBgMs),
      // Phase 2: Golden Logo Reveal (250-950ms)
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 420,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true
        }),
        Animated.spring(logoScale, {
          toValue: 1,
          friction: 7,
          tension: 65,
          useNativeDriver: true
        }),
        Animated.delay(AUTH_TIMINGS.splashLogoRevealMs)
      ]),
      // Phase 3: Brand Name (950-1400ms)
      Animated.parallel([
        Animated.timing(brandOpacity, {
          toValue: 1,
          duration: AUTH_TIMINGS.splashBrandMs,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true
        }),
        Animated.timing(brandTranslateY, {
          toValue: 0,
          duration: AUTH_TIMINGS.splashBrandMs,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true
        })
      ]),
      // Phase 4: Tagline (1400-1800ms)
      Animated.timing(taglineOpacity, {
        toValue: 1,
        duration: AUTH_TIMINGS.splashTaglineMs,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true
      })
    ]);

    sequence.start(() => {
      if (cancelled) return;
      introTimerDoneRef.current = true;
      runSplashExit.current();
    });

    return () => {
      cancelled = true;
      clearTimeout(sweepTimer);
      sequence.stop();
    };
  }, [
    brandOpacity,
    brandTranslateY,
    logoOpacity,
    logoScale,
    motionChecked,
    reducedMotion,
    showSplashIntro,
    taglineOpacity
  ]);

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

    // Optional gender — never block registration if omitted
    const validation = validateCustomerSignUp({
      fullName,
      gender: gender ?? undefined,
      email,
      phone,
      password,
      confirmPassword,
      termsAccepted,
      requireGender: false,
      requireTerms: true,
      requirePhone: false,
      lang
    });

    const filteredErrors: Partial<Record<CustomerAuthField, string>> = {};
    for (const [k, v] of Object.entries(validation.errors)) {
      if (k !== 'gender' && v) {
        filteredErrors[k as CustomerAuthField] = v;
      }
    }
    setFieldErrors(filteredErrors);
    if (Object.keys(filteredErrors).length > 0) {
      const order: CustomerAuthField[] = [
        'fullName',
        'email',
        'phone',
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
        text: mapSupabaseAuthError(err, { lang, context: 'signin' }),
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

  // Continuous interpolation from splash center -> hero header
  const splashBrandTranslateY = transitionAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -screenHeight * 0.34]
  });
  const splashBrandScale = transitionAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0.72]
  });
  const splashOverlayOpacity = transitionAnim.interpolate({
    inputRange: [0, 0.72, 1],
    outputRange: [1, 0.15, 0]
  });
  const sheetTranslateY = transitionAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [screenHeight * 0.78, 0]
  });
  const heroHeight = keyboardCollapse.interpolate({
    inputRange: [0, 1],
    outputRange: [heroExpandedHeight, heroCompactHeight]
  });
  const heroLogoSize = isCompactDevice ? 82 : keyboardOpen ? 54 : 98;
  const passwordsMatch =
    isSignUp && confirmPassword.length > 0 && password === confirmPassword;

  return (
    <Animated.View style={[styles.root, { opacity: rootOpacity }]}>
      <StatusBar style="light" />

      {/* ---------------------- TOP DARK CHOCOLATE HERO ---------------------- */}
      <Animated.View
        style={[
          styles.heroSection,
          {
            height: heroHeight,
            paddingTop: Math.max(insets.top, 10)
          }
        ]}
      >
        {/* Subtle decorative curved gold accents */}
        <View pointerEvents="none" style={styles.heroArcOuter} />
        <View pointerEvents="none" style={styles.heroArcInner} />
        <View pointerEvents="none" style={styles.heroRadialGlow} />

        {onBack && splashStage === 'login' ? (
          <TouchableOpacity
            onPress={onBack}
            style={[styles.backPill, { top: Math.max(insets.top, 8) + 6 }]}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Back to All Apps"
          >
            <Ionicons name="arrow-back" size={16} color={AUTH_COLORS.softGold} />
          </TouchableOpacity>
        ) : null}

        {envBadge.label && !isProd && splashStage === 'login' ? (
          <View
            style={[
              styles.envBadge,
              {
                top: Math.max(insets.top, 8) + 8,
                backgroundColor: envBadge.color || '#D97706'
              }
            ]}
          >
            <Text style={styles.envBadgeText}>
              {envBadge.label === 'BETA' ? 'BETA' : 'DEV'}
            </Text>
          </View>
        ) : null}

        <View style={styles.heroCenter}>
          <CustomerBrandMark size={heroLogoSize} reducedMotion={reducedMotion} />
          {!keyboardOpen ? (
            <>
              <Text style={styles.heroBrandName}>{AUTH_COPY.brandName}</Text>
              <Text style={styles.heroTagline}>{AUTH_COPY.splashTagline}</Text>
            </>
          ) : null}
        </View>
      </Animated.View>

      {/* ---------------------- BOTTOM CREAM AUTH SHEET ---------------------- */}
      <Animated.View
        style={[
          styles.authSheet,
          {
            transform: [{ translateY: sheetTranslateY }]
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
                  name={
                    formBanner.type === 'success'
                      ? 'checkmark-circle'
                      : 'alert-circle'
                  }
                  size={19}
                  color={
                    formBanner.type === 'success'
                      ? AUTH_COLORS.successGreen
                      : AUTH_COLORS.errorRed
                  }
                />
                <Text
                  style={[
                    styles.bannerText,
                    {
                      color:
                        formBanner.type === 'success'
                          ? AUTH_COLORS.successGreen
                          : AUTH_COLORS.errorRed
                    }
                  ]}
                >
                  {formBanner.text}
                </Text>
                <Ionicons name="close" size={16} color={AUTH_COLORS.secondaryText} />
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

                  <View style={styles.genderSection}>
                    <Text style={styles.genderLabel}>Gender (Optional)</Text>
                    <View style={styles.genderGrid}>
                      {AUTH_GENDER_OPTIONS.map(opt => {
                        const selected = gender === opt.value;
                        return (
                          <TouchableOpacity
                            key={opt.value}
                            activeOpacity={0.82}
                            accessibilityRole="radio"
                            accessibilityState={{ selected }}
                            onPress={() => setGender(prev => (prev === opt.value ? null : opt.value))}
                            style={[
                              styles.genderChip,
                              selected ? styles.genderChipActive : styles.genderChipIdle
                            ]}
                          >
                            <Ionicons
                              name={opt.icon}
                              size={14}
                              color={
                                selected ? AUTH_COLORS.softGold : AUTH_COLORS.darkChocolate
                              }
                            />
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.genderChipText,
                                selected
                                  ? styles.genderChipTextActive
                                  : styles.genderChipTextIdle
                              ]}
                            >
                              {opt.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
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
                        <Ionicons
                          name="checkmark-circle"
                          size={19}
                          color={AUTH_COLORS.successGreen}
                        />
                      ) : null
                    }
                    reducedMotion={reducedMotion}
                  />

                  <View onLayout={e => handleFieldLayout('terms', e)} style={styles.termsWrap}>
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
                      style={[
                        styles.termsRow,
                        fieldErrors.terms ? styles.termsRowError : null
                      ]}
                    >
                      <Ionicons
                        name={termsAccepted ? 'checkbox' : 'square-outline'}
                        size={21}
                        color={
                          fieldErrors.terms
                            ? AUTH_COLORS.errorRed
                            : termsAccepted
                              ? AUTH_COLORS.darkChocolate
                              : AUTH_COLORS.secondaryText
                        }
                      />
                      <Text style={styles.termsText}>
                        I agree to Trimly’s{' '}
                        <Text style={styles.legalLink}>Terms of Service</Text> and{' '}
                        <Text style={styles.legalLink}>Privacy Policy</Text>.
                      </Text>
                    </TouchableOpacity>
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

              <SocialAuthButtons
                onGooglePress={() => void handleGoogleSignIn()}
                disabled={busy}
              />

              <Text style={styles.legalFooter}>
                By continuing, you agree to our{' '}
                <Text style={styles.legalLink}>Terms of Service</Text> and{' '}
                <Text style={styles.legalLink}>Privacy Policy</Text>.
              </Text>

              {__DEV__ && !isProd && !isSignUp ? (
                <TouchableOpacity
                  onPress={handleQuickStagingLogin}
                  style={styles.devPrefillBtn}
                  activeOpacity={0.78}
                >
                  <Ionicons name="flask-outline" size={14} color={AUTH_COLORS.secondaryText} />
                  <Text style={styles.devPrefillText}>Prefill staging test login</Text>
                </TouchableOpacity>
              ) : null}
            </Animated.View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Animated.View>

      {/* ------------ CONTINUOUS CINEMATIC SPLASH OVERLAY LAYER -------------- */}
      {splashStage === 'intro' ? (
        <Animated.View
          pointerEvents="auto"
          style={[styles.splashOverlay, { opacity: splashOverlayOpacity }]}
        >
          <View pointerEvents="none" style={styles.splashGlow} />
          <Animated.View
            style={[
              styles.splashContent,
              {
                transform: [
                  { translateY: splashBrandTranslateY },
                  { scale: splashBrandScale }
                ]
              }
            ]}
          >
            <Animated.View
              style={{
                opacity: logoOpacity,
                transform: [{ scale: logoScale }]
              }}
            >
              <CustomerBrandMark
                size={156}
                sweepActive={sweepActive}
                reducedMotion={reducedMotion}
              />
            </Animated.View>

            <Animated.View
              style={[
                styles.splashTextBlock,
                {
                  opacity: brandOpacity,
                  transform: [{ translateY: brandTranslateY }]
                }
              ]}
            >
              <Text style={styles.splashTitle}>{AUTH_COPY.brandName}</Text>
            </Animated.View>

            <Animated.View style={{ opacity: taglineOpacity }}>
              <Text style={styles.splashTagline}>{AUTH_COPY.splashTagline}</Text>
            </Animated.View>
          </Animated.View>
        </Animated.View>
      ) : null}

      <ForgotPasswordSheet
        visible={forgotVisible}
        initialEmail={email}
        reducedMotion={reducedMotion}
        onClose={() => setForgotVisible(false)}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: AUTH_COLORS.darkChocolate
  },
  flex: {
    flex: 1
  },
  heroSection: {
    backgroundColor: AUTH_COLORS.darkChocolate,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    paddingHorizontal: 24
  },
  heroArcOuter: {
    position: 'absolute',
    width: 340,
    height: 340,
    borderRadius: 170,
    borderWidth: 1,
    borderColor: 'rgba(226, 183, 104, 0.14)',
    top: -110,
    right: -90
  },
  heroArcInner: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    borderWidth: 1,
    borderColor: 'rgba(226, 183, 104, 0.1)',
    bottom: -95,
    left: -60
  },
  heroRadialGlow: {
    position: 'absolute',
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: 'rgba(226, 183, 104, 0.08)'
  },
  backPill: {
    position: 'absolute',
    left: 16,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(40, 19, 15, 0.72)',
    borderWidth: 1,
    borderColor: AUTH_COLORS.goldMuted,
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
    color: AUTH_COLORS.white,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7
  },
  heroCenter: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  heroBrandName: {
    fontSize: 28,
    fontWeight: '800',
    color: AUTH_COLORS.creamBg,
    letterSpacing: 1.2,
    marginTop: 6
  },
  heroTagline: {
    fontSize: 12.5,
    fontWeight: '600',
    color: AUTH_COLORS.softGold,
    letterSpacing: 0.6,
    marginTop: 2
  },
  authSheet: {
    flex: 1,
    backgroundColor: AUTH_COLORS.creamBg,
    borderTopLeftRadius: 36,
    borderTopRightRadius: 36,
    overflow: 'hidden',
    shadowColor: '#1E0D09',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.2,
    shadowRadius: 18,
    elevation: 10
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 24
  },
  welcomeHeading: {
    fontSize: 25,
    fontWeight: '800',
    color: AUTH_COLORS.primaryText,
    letterSpacing: -0.3
  },
  welcomeSubtitle: {
    fontSize: 13.5,
    lineHeight: 20,
    color: AUTH_COLORS.secondaryText,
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
    backgroundColor: AUTH_COLORS.errorBg,
    borderColor: AUTH_COLORS.errorBorder
  },
  bannerSuccess: {
    backgroundColor: AUTH_COLORS.successBg,
    borderColor: AUTH_COLORS.successBorder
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
    color: AUTH_COLORS.secondaryText,
    marginBottom: 7,
    marginLeft: 2
  },
  genderGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  genderChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1.1
  },
  genderChipActive: {
    backgroundColor: AUTH_COLORS.darkChocolate,
    borderColor: AUTH_COLORS.darkChocolate
  },
  genderChipIdle: {
    backgroundColor: AUTH_COLORS.white,
    borderColor: AUTH_COLORS.borderNeutral
  },
  genderChipText: {
    fontSize: 12.5,
    fontWeight: '600'
  },
  genderChipTextActive: {
    color: AUTH_COLORS.creamBg
  },
  genderChipTextIdle: {
    color: AUTH_COLORS.primaryText
  },
  forgotLinkWrap: {
    alignSelf: 'flex-end',
    paddingVertical: 4,
    marginTop: -4,
    marginBottom: 14
  },
  forgotLink: {
    fontSize: 13,
    fontWeight: '700',
    color: AUTH_COLORS.darkChocolate
  },
  termsWrap: {
    marginBottom: 14
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: AUTH_COLORS.white,
    borderWidth: 1,
    borderColor: AUTH_COLORS.borderNeutral,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 11
  },
  termsRowError: {
    borderColor: AUTH_COLORS.errorRed,
    backgroundColor: AUTH_COLORS.errorBg
  },
  termsText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    color: AUTH_COLORS.secondaryText
  },
  termsErrText: {
    fontSize: 12,
    fontWeight: '600',
    color: AUTH_COLORS.errorRed,
    marginTop: 5,
    marginLeft: 4
  },
  legalFooter: {
    fontSize: 11.5,
    lineHeight: 17,
    color: AUTH_COLORS.secondaryText,
    textAlign: 'center',
    marginTop: 18,
    paddingHorizontal: 8
  },
  legalLink: {
    color: AUTH_COLORS.darkChocolate,
    fontWeight: '700'
  },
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
    borderColor: AUTH_COLORS.borderStrong,
    backgroundColor: AUTH_COLORS.creamSurface
  },
  devPrefillText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: AUTH_COLORS.secondaryText
  },
  splashOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: AUTH_COLORS.darkChocolate,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50
  },
  splashGlow: {
    position: 'absolute',
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(226, 183, 104, 0.08)'
  },
  splashContent: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  splashTextBlock: {
    marginTop: 14
  },
  splashTitle: {
    fontSize: 38,
    fontWeight: '800',
    color: AUTH_COLORS.softGold,
    letterSpacing: 1.8
  },
  splashTagline: {
    fontSize: 14,
    fontWeight: '600',
    color: AUTH_COLORS.creamBg,
    letterSpacing: 0.9,
    marginTop: 8,
    opacity: 0.92
  }
});
