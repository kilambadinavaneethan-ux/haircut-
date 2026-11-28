import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  getSupabaseClient,
  validateReferralCode,
  applyCustomerReferral,
  ReferralValidationResult,
  COLORS,
  TYPOGRAPHY,
  SPACING,
  RADIUS,
  SHADOWS
} from '@quickcut/shared';

declare const __DEV__: boolean | undefined;

interface AuthScreenProps {
  onAuthSuccess: (user?: { id: string; email: string }) => void;
  onBack?: () => void;
}

interface FloatingInputProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  keyboardType?: 'default' | 'email-address' | 'phone-pad';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  isPassword?: boolean;
  rightElement?: React.ReactNode;
  iconName?: any;
}

function FloatingInput({
  label,
  value,
  onChangeText,
  keyboardType = 'default',
  autoCapitalize = 'none',
  isPassword = false,
  rightElement,
  iconName
}: FloatingInputProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const isFloating = isFocused || value.length > 0;

  return (
    <View
      style={[
        styles.floatingInputWrapper,
        isFocused && styles.floatingInputWrapperFocused
      ]}
    >
      {iconName && (
        <Ionicons
          name={iconName}
          size={18}
          color={isFocused ? COLORS.brand.gold : COLORS.dark.text.muted}
          style={styles.inputLeftIcon}
        />
      )}
      <View style={styles.floatingInputInner}>
        <Text
          style={[
            styles.floatingLabel,
            isFloating && styles.floatingLabelActive,
            isFocused && { color: COLORS.brand.gold }
          ]}
        >
          {label}
        </Text>
        <TextInput
          style={styles.floatingTextInput}
          value={value}
          onChangeText={onChangeText}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          secureTextEntry={isPassword && !showPassword}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          placeholder=""
        />
      </View>
      {isPassword ? (
        <TouchableOpacity
          onPress={() => setShowPassword(!showPassword)}
          style={styles.inputActionBtn}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons
            name={showPassword ? 'eye-off-outline' : 'eye-outline'}
            size={20}
            color={COLORS.dark.text.muted}
          />
        </TouchableOpacity>
      ) : (
        rightElement
      )}
    </View>
  );
}

export function AuthScreen({ onAuthSuccess, onBack }: AuthScreenProps) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [referralValidation, setReferralValidation] = useState<ReferralValidationResult | null>(null);
  const [validatingReferral, setValidatingReferral] = useState(false);
  const [loading, setLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'error' | 'success' } | null>(null);

  const supabase = getSupabaseClient();

  const showToast = (text: string, type: 'error' | 'success') => {
    setToastMessage({ text, type });
  };

  const clearToast = () => {
    setToastMessage(null);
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
      const result = await validateReferralCode(trimmed);
      setReferralValidation(result);
    } catch {
      setReferralValidation(null);
    } finally {
      setValidatingReferral(false);
    }
  };

  const handleAuth = async () => {
    clearToast();

    if (!email.trim() || !password.trim()) {
      showToast('Please enter both email and password.', 'error');
      return;
    }

    if (isSignUp && !fullName.trim()) {
      showToast('Please enter your full name.', 'error');
      return;
    }

    if (password.length < 6) {
      showToast('Password must be at least 6 characters long.', 'error');
      return;
    }

    setLoading(true);
    try {
      if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password: password,
          options: {
            data: {
              full_name: fullName.trim(),
              phone: phone.trim() || null,
              role: 'customer',
              referral_code: referralValidation?.valid ? referralValidation.referral_code : null
            }
          }
        });

        if (error) throw error;

        const registeredUserId = data.session?.user?.id || data.user?.id;
        if (registeredUserId && referralValidation?.valid && referralValidation.referral_code) {
          try {
            await applyCustomerReferral(registeredUserId, referralValidation.referral_code);
          } catch (refErr) {
            console.warn('Could not apply customer referral:', refErr);
          }
        }

        if (data.session?.user) {
          onAuthSuccess({ id: data.session.user.id, email: data.session.user.email || '' });
          return;
        }

        if (data.user && data.user.identities && data.user.identities.length === 0) {
          setIsSignUp(false);
          showToast('An account with this email already exists. Please sign in.', 'error');
          return;
        }

        const { data: signInData } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password: password
        });

        if (signInData?.session?.user) {
          if (referralValidation?.valid && referralValidation.referral_code) {
            try {
              await applyCustomerReferral(signInData.session.user.id, referralValidation.referral_code);
            } catch (refErr) {
              console.warn('Could not apply customer referral on signin:', refErr);
            }
          }
          onAuthSuccess({ id: signInData.session.user.id, email: signInData.session.user.email || '' });
          return;
        }

        if (data.user) {
          setIsSignUp(false);
          showToast('Account created! You can now sign in with your credentials.', 'success');
          return;
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password: password
        });

        if (error) throw error;
        if (data.user) {
          onAuthSuccess({ id: data.user.id, email: data.user.email || '' });
        }
      }
    } catch (err: unknown) {
      let message = err instanceof Error ? err.message : 'Authentication failed';
      if (message.includes('Invalid login credentials')) {
        message = 'Invalid email or password. Please verify and try again.';
      } else if (message.includes('User already registered')) {
        setIsSignUp(false);
        message = 'An account with this email already exists. Please sign in.';
      }
      showToast(message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = () => {
    if (!email.trim()) {
      showToast('Enter your email above to receive password reset instructions.', 'error');
      return;
    }
    Alert.alert(
      'Reset Password',
      `Send password reset link to ${email.trim()}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send Link',
          onPress: async () => {
            try {
              await supabase.auth.resetPasswordForEmail(email.trim());
              showToast('Password reset email sent! Check your inbox.', 'success');
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : 'Failed to send reset email';
              showToast(msg, 'error');
            }
          }
        }
      ]
    );
  };

  const handleSocialLogin = (provider: 'Google' | 'Apple') => {
    showToast(`${provider} Sign-In is configured for production builds.`, 'success');
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {onBack && (
          <TouchableOpacity
            style={styles.backButton}
            onPress={onBack}
            activeOpacity={0.7}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="arrow-back" size={18} color={COLORS.brand.gold} />
            <Text style={styles.backButtonText}>Back to All Apps</Text>
          </TouchableOpacity>
        )}

        {/* Brand Logo Header */}
        <View style={styles.brandContainer}>
          <View style={styles.logoCircle}>
            <View style={styles.logoInnerBorder}>
              <Text style={styles.logoText}>QC</Text>
            </View>
          </View>
          <Text style={styles.brandTitle}>QuickCut</Text>
          <Text style={styles.brandTagline}>Barbershop Queue Platform</Text>
        </View>

        {/* Floating Toast Notification */}
        {toastMessage && (
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={clearToast}
            style={[
              styles.toastContainer,
              toastMessage.type === 'error' ? styles.toastError : styles.toastSuccess
            ]}
          >
            <Ionicons
              name={toastMessage.type === 'error' ? 'alert-circle' : 'checkmark-circle'}
              size={18}
              color={toastMessage.type === 'error' ? '#EF4444' : '#22C55E'}
              style={styles.toastIcon}
            />
            <Text style={styles.toastText} numberOfLines={3}>
              {toastMessage.text}
            </Text>
            <Ionicons name="close" size={16} color={COLORS.dark.text.muted} />
          </TouchableOpacity>
        )}

        {/* Auth Card */}
        <View style={styles.card}>
          {/* Mode Switcher Tabs */}
          <View style={styles.tabSwitcher}>
            <TouchableOpacity
              style={[styles.switcherTab, !isSignUp && styles.switcherTabActive]}
              onPress={() => {
                setIsSignUp(false);
                clearToast();
              }}
            >
              <Text
                style={[styles.switcherTabText, !isSignUp && styles.switcherTabTextActive]}
              >
                Sign In
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.switcherTab, isSignUp && styles.switcherTabActive]}
              onPress={() => {
                setIsSignUp(true);
                clearToast();
              }}
            >
              <Text
                style={[styles.switcherTabText, isSignUp && styles.switcherTabTextActive]}
              >
                Register
              </Text>
            </TouchableOpacity>
          </View>

          {/* Form Fields with Floating Labels */}
          <View style={styles.formContainer}>
            {isSignUp && (
              <FloatingInput
                label="Full Name"
                value={fullName}
                onChangeText={setFullName}
                autoCapitalize="words"
                iconName="person-outline"
              />
            )}

            <FloatingInput
              label="Email Address"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              iconName="mail-outline"
            />

            <FloatingInput
              label="Password"
              value={password}
              onChangeText={setPassword}
              isPassword
              iconName="lock-closed-outline"
            />

            {isSignUp && (
              <>
                <FloatingInput
                  label="Phone Number (Optional)"
                  value={phone}
                  onChangeText={setPhone}
                  keyboardType="phone-pad"
                  iconName="call-outline"
                />

                <FloatingInput
                  label="Referral Code (Optional)"
                  value={referralCode}
                  onChangeText={handleReferralCodeChange}
                  autoCapitalize="characters"
                  iconName="gift-outline"
                  rightElement={
                    validatingReferral ? (
                      <ActivityIndicator size="small" color={COLORS.brand.gold} />
                    ) : referralValidation?.valid ? (
                      <Ionicons name="checkmark-circle" size={20} color="#22C55E" />
                    ) : null
                  }
                />
              </>
            )}

            {/* Forgot Password Link */}
            {!isSignUp && (
              <TouchableOpacity
                onPress={handleForgotPassword}
                style={styles.forgotPasswordBtn}
              >
                <Text style={styles.forgotPasswordText}>Forgot Password?</Text>
              </TouchableOpacity>
            )}

            {/* Primary Action Button */}
            <TouchableOpacity
              style={[styles.primaryBtn, loading && styles.primaryBtnDisabled]}
              onPress={handleAuth}
              disabled={loading}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator color={COLORS.brand.espresso} />
              ) : (
                <Text style={styles.primaryBtnText}>
                  {isSignUp ? 'Create Account' : 'Sign In'}
                </Text>
              )}
            </TouchableOpacity>

            {/* Divider */}
            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>or continue with</Text>
              <View style={styles.dividerLine} />
            </View>

            {/* Social Logins (UI Only) */}
            <View style={styles.socialRow}>
              <TouchableOpacity
                style={styles.socialBtn}
                onPress={() => handleSocialLogin('Apple')}
                activeOpacity={0.8}
              >
                <Ionicons name="logo-apple" size={18} color={COLORS.dark.text.primary} />
                <Text style={styles.socialBtnText}>Apple</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.socialBtn}
                onPress={() => handleSocialLogin('Google')}
                activeOpacity={0.8}
              >
                <Ionicons name="logo-google" size={18} color={COLORS.dark.text.primary} />
                <Text style={styles.socialBtnText}>Google</Text>
              </TouchableOpacity>
            </View>

            {/* Dev helper toggle (Hidden subtle link for easy local testing) */}
            {__DEV__ && (
              <TouchableOpacity
                onPress={() => {
                  setEmail('customer.rahul@quickcut.com');
                  setPassword('Password123!');
                  setIsSignUp(false);
                }}
                style={styles.devAutoFillBtn}
              >
                <Text style={styles.devAutoFillText}>Fill Dev Test Credentials</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.dark.bg.primary
  },
  scrollContent: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING['3xl'],
    paddingBottom: SPACING['4xl'],
    alignItems: 'center'
  },
  brandContainer: {
    alignItems: 'center',
    marginBottom: SPACING.xl
  },
  logoCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: COLORS.brand.espresso,
    borderWidth: 2,
    borderColor: COLORS.brand.gold,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
    ...SHADOWS.md
  },
  logoInnerBorder: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 110, 0.4)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  logoText: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.brand.gold,
    letterSpacing: 1
  },
  brandTitle: {
    fontSize: TYPOGRAPHY.title.fontSize,
    fontWeight: '800',
    color: COLORS.brand.gold,
    letterSpacing: 0.5
  },
  brandTagline: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.muted,
    marginTop: 2
  },
  toastContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
    width: '100%',
    borderWidth: 1
  },
  toastError: {
    backgroundColor: '#2D1212',
    borderColor: '#7F1D1D'
  },
  toastSuccess: {
    backgroundColor: '#12261B',
    borderColor: '#14532D'
  },
  toastIcon: {
    marginRight: SPACING.sm
  },
  toastText: {
    flex: 1,
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.primary,
    lineHeight: 18
  },
  card: {
    width: '100%',
    backgroundColor: COLORS.dark.bg.secondary,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.dark.border.default,
    ...SHADOWS.md
  },
  tabSwitcher: {
    flexDirection: 'row',
    backgroundColor: COLORS.dark.bg.tertiary,
    borderRadius: RADIUS.md,
    padding: 3,
    marginBottom: SPACING.lg
  },
  switcherTab: {
    flex: 1,
    paddingVertical: SPACING.sm,
    alignItems: 'center',
    borderRadius: RADIUS.sm
  },
  switcherTabActive: {
    backgroundColor: COLORS.brand.gold
  },
  switcherTabText: {
    fontSize: TYPOGRAPHY.body.fontSize,
    fontWeight: '600',
    color: COLORS.dark.text.muted
  },
  switcherTabTextActive: {
    color: COLORS.brand.espresso,
    fontWeight: '700'
  },
  formContainer: {
    gap: SPACING.md
  },
  floatingInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.dark.bg.tertiary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.dark.border.default,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    minHeight: 56
  },
  floatingInputWrapperFocused: {
    borderColor: COLORS.brand.gold,
    backgroundColor: COLORS.dark.bg.secondary
  },
  inputLeftIcon: {
    marginRight: SPACING.sm
  },
  floatingInputInner: {
    flex: 1,
    justifyContent: 'center'
  },
  floatingLabel: {
    fontSize: TYPOGRAPHY.body.fontSize,
    color: COLORS.dark.text.muted
  },
  floatingLabelActive: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: COLORS.dark.text.secondary,
    marginBottom: 2
  },
  floatingTextInput: {
    fontSize: TYPOGRAPHY.body.fontSize,
    color: COLORS.dark.text.primary,
    padding: 0,
    margin: 0
  },
  inputActionBtn: {
    padding: SPACING.xs
  },
  forgotPasswordBtn: {
    alignSelf: 'flex-end',
    marginTop: -SPACING.xs
  },
  forgotPasswordText: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.brand.gold,
    fontWeight: '600'
  },
  primaryBtn: {
    backgroundColor: COLORS.brand.gold,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.xs,
    ...SHADOWS.sm
  },
  primaryBtnDisabled: {
    opacity: 0.7
  },
  primaryBtnText: {
    fontSize: TYPOGRAPHY.body.fontSize,
    fontWeight: '700',
    color: COLORS.brand.espresso
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: SPACING.sm
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: COLORS.dark.border.subtle
  },
  dividerText: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: COLORS.dark.text.muted,
    marginHorizontal: SPACING.sm,
    textTransform: 'uppercase'
  },
  socialRow: {
    flexDirection: 'row',
    gap: SPACING.md
  },
  socialBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.dark.bg.tertiary,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.dark.border.default,
    gap: SPACING.xs
  },
  socialBtnText: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    fontWeight: '600',
    color: COLORS.dark.text.primary
  },
  devAutoFillBtn: {
    alignSelf: 'center',
    marginTop: SPACING.sm,
    padding: SPACING.xs
  },
  devAutoFillText: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: COLORS.dark.text.muted,
    textDecorationLine: 'underline'
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginBottom: SPACING.md,
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    backgroundColor: 'rgba(200, 169, 110, 0.1)',
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 110, 0.25)',
    gap: 6
  },
  backButtonText: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.brand.gold,
    fontWeight: '600'
  }
});