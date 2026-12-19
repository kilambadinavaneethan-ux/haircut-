import React, { ComponentRef, useRef, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  LayoutChangeEvent,
  Platform,
  ScrollView,
  StyleSheet,
  View
} from 'react-native';
import {
  mapSupabaseAuthError,
  ReferralValidationResult,
  translate,
  validateConfirmPassword,
  validateCustomerSignUp,
  validateEmail,
  validateFullName,
  validateMobileNumber,
  validateCustomerGender,
  validatePassword,
  validateTermsAccepted,
  CustomerGender
} from '@quickcut/shared';
import { AppText, Button, FocusableInputHandle, Screen, useTheme } from '@quickcut/ui';
import {
  sendPasswordResetEmail,
  SessionUser,
  signInWithEmail,
  signInWithGoogle,
  signUpCustomerAccount,
  validateCustomerReferral
} from '../../services/authService';
import { AuthFormCard, AuthMode, CustomerAuthField } from './AuthFormCard';

interface AuthScreenProps {
  onAuthSuccess: (user?: SessionUser) => void;
  onBack?: () => void;
}

export function AuthScreen({ onAuthSuccess, onBack }: AuthScreenProps) {
  const theme = useTheme();
  const lang = 'en' as const;

  const [mode, setMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<CustomerGender | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [referralValidation, setReferralValidation] = useState<ReferralValidationResult | null>(
    null
  );
  const [validatingReferral, setValidatingReferral] = useState(false);
  const [loading, setLoading] = useState(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<CustomerAuthField, string>>>({});
  const [formBanner, setFormBanner] = useState<{
    text: string;
    type: 'error' | 'success';
  } | null>(null);

  const submitLockRef = useRef(false);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const cardTopYRef = useRef(0);
  const fieldYRef = useRef<Partial<Record<CustomerAuthField, number>>>({});
  const fullNameRef = useRef<FocusableInputHandle>(null);
  const emailRef = useRef<FocusableInputHandle>(null);
  const passwordRef = useRef<FocusableInputHandle>(null);
  const confirmPasswordRef = useRef<FocusableInputHandle>(null);
  const phoneRef = useRef<FocusableInputHandle>(null);

  const fieldRefs: Partial<
    Record<CustomerAuthField, React.RefObject<FocusableInputHandle | null>>
  > = {
    fullName: fullNameRef,
    email: emailRef,
    password: passwordRef,
    confirmPassword: confirmPasswordRef,
    phone: phoneRef
  };

  const isSignUp = mode === 'signup';

  const handleFieldLayout = (field: CustomerAuthField, event: LayoutChangeEvent) => {
    fieldYRef.current[field] = event.nativeEvent.layout.y;
  };

  const focusAndScrollToField = (firstField: CustomerAuthField | null) => {
    if (!firstField) return;
    const targetY = Math.max(0, cardTopYRef.current + (fieldYRef.current[firstField] ?? 0) - 24);
    scrollRef.current?.scrollTo({ y: targetY, animated: true });
    setTimeout(() => {
      fieldRefs[firstField]?.current?.focus();
    }, 100);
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
    const uppercase = text.toUpperCase();
    setReferralCode(uppercase);

    const trimmed = uppercase.trim();
    if (!trimmed || trimmed.length < 3) {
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

  const executeSignIn = async (targetEmail: string, targetPassword: string) => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setFormBanner(null);
    setLoading(true);
    try {
      const user = await signInWithEmail(targetEmail, targetPassword);
      onAuthSuccess(user);
    } catch (err: unknown) {
      setFormBanner({
        text: mapSupabaseAuthError(err, { lang, context: 'signin' }),
        type: 'error'
      });
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  };

  const handleAuth = async () => {
    if (submitLockRef.current || loading) return;
    setHasAttemptedSubmit(true);
    setFormBanner(null);

    if (!isSignUp) {
      const nextErrors: Partial<Record<CustomerAuthField, string>> = {};
      const emailErr = validateEmail(email, lang);
      if (emailErr) nextErrors.email = emailErr;
      if (!password) nextErrors.password = translate('validation.password_required', lang);

      setFieldErrors(nextErrors);
      if (Object.keys(nextErrors).length > 0) {
        const first = nextErrors.email ? 'email' : 'password';
        focusAndScrollToField(first);
        return;
      }

      await executeSignIn(email, password);
      return;
    }

    const validation = validateCustomerSignUp({
      fullName,
      gender,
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

    setFieldErrors(validation.errors);
    if (!validation.valid) {
      focusAndScrollToField(validation.firstErrorField);
      return;
    }

    submitLockRef.current = true;
    setLoading(true);
    try {
      const result = await signUpCustomerAccount({
        email,
        password,
        fullName,
        phone,
        gender,
        referralCode: referralValidation?.valid ? referralValidation.referral_code : null
      });

      if (result.user) {
        onAuthSuccess(result.user);
        return;
      }
      if (result.alreadyExists) {
        setFormBanner({
          text: 'Unable to complete registration. If you already have an account, try signing in or resetting your password.',
          type: 'error'
        });
        return;
      }
      if (result.needsEmailConfirmation) {
        setMode('signin');
        setFieldErrors({});
        setHasAttemptedSubmit(false);
        setFormBanner({
          text: 'Account created! Please check your email inbox and confirm your address before signing in.',
          type: 'success'
        });
        return;
      }
      if (result.needsManualSignIn) {
        setMode('signin');
        setFieldErrors({});
        setHasAttemptedSubmit(false);
        setFormBanner({
          text: 'Account created! You can now sign in with your credentials.',
          type: 'success'
        });
      }
    } catch (err: unknown) {
      setFormBanner({
        text: mapSupabaseAuthError(err, { lang, context: 'signup' }),
        type: 'error'
      });
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  };

  const handleQuickTestLogin = () => {
    const devEmail = 'customer.rahul@quickcut.com';
    const devPassword = 'Password123!';
    setMode('signin');
    setFieldErrors({});
    setHasAttemptedSubmit(false);
    setEmail(devEmail);
    setPassword(devPassword);
    void executeSignIn(devEmail, devPassword);
  };

  const handleGoogleSignIn = async () => {
    if (submitLockRef.current || loading) return;
    submitLockRef.current = true;
    setLoading(true);
    setFormBanner(null);
    try {
      const user = await signInWithGoogle();
      if (user) {
        onAuthSuccess(user);
      }
    } catch (err: unknown) {
      setFormBanner({
        text: mapSupabaseAuthError(err, { lang, context: 'signin' }),
        type: 'error'
      });
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  };

  const handleForgotPassword = () => {
    const emailErr = validateEmail(email, lang);
    if (emailErr) {
      setFieldErrors({ email: emailErr });
      focusAndScrollToField('email');
      return;
    }

    Alert.alert('Reset Password', `Send password reset link to ${email.trim()}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Send Link',
        onPress: async () => {
          try {
            await sendPasswordResetEmail(email);
            setFormBanner({
              text: 'Password reset email sent! Check your inbox.',
              type: 'success'
            });
          } catch (err: unknown) {
            setFormBanner({
              text: mapSupabaseAuthError(err, { lang, context: 'signin' }),
              type: 'error'
            });
          }
        }
      }
    ]);
  };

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
            paddingTop: theme.spacing.md,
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

        <View style={styles.brandContainer}>
          <View
            style={[
              styles.logoCircle,
              {
                backgroundColor: theme.colors.ink,
                borderColor: theme.colors.accent
              },
              theme.shadows.md
            ]}
          >
            <View style={[styles.logoInnerBorder, { borderColor: theme.colors.accentBorder }]}>
              <Image
                source={require('../../../assets/trimly-logo-transparent.png')}
                style={{ width: 46, height: 46 }}
                resizeMode="contain"
                accessibilityLabel="Trimly"
              />
            </View>
          </View>
          <AppText variant="title" weight="800">
            Trimly
          </AppText>
          <AppText variant="caption" color="secondary">
            Your Style. Your Time.
          </AppText>
        </View>

        <View onLayout={e => (cardTopYRef.current = e.nativeEvent.layout.y)}>
          <AuthFormCard
            mode={mode}
            onChangeMode={nextMode => {
              setMode(nextMode);
              setFieldErrors({});
              setFormBanner(null);
              setHasAttemptedSubmit(false);
            }}
            fullName={fullName}
            onChangeFullName={val => {
              setFullName(val);
              if (hasAttemptedSubmit || fieldErrors.fullName) {
                updateFieldError('fullName', validateFullName(val, lang));
              }
            }}
            gender={gender}
            onChangeGender={val => {
              setGender(val);
              if (hasAttemptedSubmit || fieldErrors.gender) {
                updateFieldError('gender', validateCustomerGender(val, lang));
              }
            }}
            email={email}
            onChangeEmail={val => {
              setEmail(val);
              if (hasAttemptedSubmit || fieldErrors.email) {
                updateFieldError('email', validateEmail(val, lang));
              }
            }}
            password={password}
            onChangePassword={val => {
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
            confirmPassword={confirmPassword}
            onChangeConfirmPassword={val => {
              setConfirmPassword(val);
              if (hasAttemptedSubmit || fieldErrors.confirmPassword) {
                updateFieldError('confirmPassword', validateConfirmPassword(password, val, lang));
              }
            }}
            phone={phone}
            onChangePhone={val => {
              setPhone(val);
              if (hasAttemptedSubmit || fieldErrors.phone) {
                updateFieldError('phone', validateMobileNumber(val, { required: false, lang }));
              }
            }}
            referralCode={referralCode}
            onChangeReferralCode={handleReferralCodeChange}
            termsAccepted={termsAccepted}
            onToggleTerms={() => {
              const next = !termsAccepted;
              setTermsAccepted(next);
              if (hasAttemptedSubmit || fieldErrors.terms) {
                updateFieldError('terms', validateTermsAccepted(next, true, lang));
              }
            }}
            validatingReferral={validatingReferral}
            referralValidation={referralValidation}
            fieldErrors={fieldErrors}
            formBanner={formBanner}
            onDismissBanner={() => setFormBanner(null)}
            fieldRefs={fieldRefs}
            onFieldLayout={handleFieldLayout}
            loading={loading}
            onSubmit={handleAuth}
            onGoogleSignIn={() => {
              void handleGoogleSignIn();
            }}
            onForgotPassword={handleForgotPassword}
            onFillDevCredentials={handleQuickTestLogin}
          />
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
    marginBottom: 4
  },
  brandContainer: {
    alignItems: 'center',
    marginBottom: 12,
    gap: 2
  },
  logoCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4
  },
  logoInnerBorder: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
