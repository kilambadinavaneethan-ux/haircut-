import React, { RefObject } from 'react';
import {
  LayoutChangeEvent,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { TrimlyButtonLoader } from '../../components/loading';
import {
  CustomerGender,
  ReferralValidationResult,
  translate,
  UI_ERROR_COLORS
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  FieldError,
  FocusableInputHandle,
  FormErrorBanner,
  FormInput,
  PasswordInput,
  PasswordRequirements,
  SegmentedControl,
  SubmitButton,
  usePreferences,
  useTheme,
  ValidationSummary
} from '@quickcut/ui';
import { GenderSelector } from '../../components/GenderSelector';

declare const __DEV__: boolean | undefined;

export type AuthMode = 'signin' | 'signup';
export type CustomerAuthField =
  'fullName' | 'gender' | 'email' | 'password' | 'confirmPassword' | 'phone' | 'terms';

interface AuthFormCardProps {
  mode: AuthMode;
  onChangeMode: (mode: AuthMode) => void;
  fullName: string;
  onChangeFullName: (val: string) => void;
  gender: CustomerGender | null;
  onChangeGender: (val: CustomerGender | null) => void;
  email: string;
  onChangeEmail: (val: string) => void;
  password: string;
  onChangePassword: (val: string) => void;
  confirmPassword: string;
  onChangeConfirmPassword: (val: string) => void;
  phone: string;
  onChangePhone: (val: string) => void;
  referralCode: string;
  onChangeReferralCode: (val: string) => void;
  termsAccepted: boolean;
  onToggleTerms: () => void;
  /** Separate optional marketing consent — MUST default to false (never preselected). */
  marketingConsentAccepted?: boolean;
  onToggleMarketingConsent?: () => void;
  validatingReferral: boolean;
  referralValidation: ReferralValidationResult | null;
  fieldErrors: Partial<Record<CustomerAuthField, string>>;
  formBanner?: { text: string; type: 'error' | 'success' } | null;
  onDismissBanner?: () => void;
  fieldRefs: Partial<Record<CustomerAuthField, RefObject<FocusableInputHandle | null>>>;
  onFieldLayout: (field: CustomerAuthField, event: LayoutChangeEvent) => void;
  loading: boolean;
  onSubmit: () => void;
  onGoogleSignIn?: () => void;
  onForgotPassword: () => void;
  onFillDevCredentials: () => void;
}

const AUTH_MODE_OPTIONS = [
  { key: 'signin' as const, label: 'Sign In' },
  { key: 'signup' as const, label: 'Register' }
];

export function AuthFormCard({
  mode,
  onChangeMode,
  fullName,
  onChangeFullName,
  gender,
  onChangeGender,
  email,
  onChangeEmail,
  password,
  onChangePassword,
  confirmPassword,
  onChangeConfirmPassword,
  phone,
  onChangePhone,
  referralCode,
  onChangeReferralCode,
  termsAccepted,
  onToggleTerms,
  marketingConsentAccepted = false,
  onToggleMarketingConsent,
  validatingReferral,
  referralValidation,
  fieldErrors,
  formBanner,
  onDismissBanner,
  fieldRefs,
  onFieldLayout,
  loading,
  onSubmit,
  onGoogleSignIn,
  onForgotPassword,
  onFillDevCredentials
}: AuthFormCardProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const lang = 'en' as const;
  const isDark = display.mode === 'dark';
  const isSignUp = mode === 'signup';

  const errorCount = Object.values(fieldErrors).filter(Boolean).length;
  const referralHelper = validatingReferral
    ? 'Validating referral code...'
    : referralValidation?.valid
      ? `Applied: ${referralValidation.referrer_name || referralValidation.referral_code}`
      : undefined;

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
    <Card style={styles.card}>
      <SegmentedControl
        options={AUTH_MODE_OPTIONS}
        value={mode}
        onChange={onChangeMode}
        style={styles.switcher}
      />

      {formBanner ? (
        formBanner.type === 'error' ? (
          <View style={styles.bannerWrap}>
            <FormErrorBanner
              message={formBanner.text}
              onRetry={onDismissBanner}
              retryLabel="Dismiss"
            />
          </View>
        ) : (
          <TouchableOpacity activeOpacity={0.9} onPress={onDismissBanner}>
            <Card
              style={[
                styles.successBanner,
                {
                  backgroundColor: theme.colors.status.success.bg,
                  borderColor: theme.colors.status.success.border
                }
              ]}
            >
              <Ionicons
                name="checkmark-circle"
                size={18}
                color={theme.colors.status.success.text}
              />
              <AppText variant="caption" color="success" weight="600" style={styles.successText}>
                {formBanner.text}
              </AppText>
              <Ionicons name="close" size={16} color={theme.colors.textMuted} />
            </Card>
          </TouchableOpacity>
        )
      ) : null}

      <View style={styles.formGap}>
        {isSignUp ? (
          <>
            <FormInput
              ref={fieldRefs.fullName}
              onWrapperLayout={e => onFieldLayout('fullName', e)}
              label="Full Name *"
              placeholder="Your full name"
              value={fullName}
              onChangeText={onChangeFullName}
              errorText={fieldErrors.fullName}
              autoCapitalize="words"
              leftIcon="person-outline"
              returnKeyType="next"
            />
            <GenderSelector
              value={gender}
              onChange={onChangeGender}
              errorText={fieldErrors.gender}
              onWrapperLayout={e => onFieldLayout('gender', e)}
            />
          </>
        ) : null}

        <FormInput
          ref={fieldRefs.email}
          onWrapperLayout={e => onFieldLayout('email', e)}
          label={isSignUp ? 'Email Address *' : 'Email Address'}
          placeholder="you@example.com"
          value={email}
          onChangeText={onChangeEmail}
          errorText={fieldErrors.email}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          leftIcon="mail-outline"
          returnKeyType="next"
        />

        {isSignUp ? (
          <FormInput
            ref={fieldRefs.phone}
            onWrapperLayout={e => onFieldLayout('phone', e)}
            label="Phone Number (Optional)"
            placeholder="+91 98765 43210"
            value={phone}
            onChangeText={onChangePhone}
            errorText={fieldErrors.phone}
            keyboardType="phone-pad"
            leftIcon="call-outline"
            returnKeyType="next"
          />
        ) : null}

        <PasswordInput
          ref={fieldRefs.password}
          onWrapperLayout={e => onFieldLayout('password', e)}
          label={isSignUp ? 'Password *' : 'Password'}
          placeholder="Enter password"
          value={password}
          onChangeText={onChangePassword}
          errorText={fieldErrors.password}
          helperText={isSignUp ? translate('validation.password_policy', lang) : undefined}
          returnKeyType={isSignUp ? 'next' : 'done'}
        />

        {isSignUp ? (
          <>
            <PasswordRequirements password={password} />

            <PasswordInput
              ref={fieldRefs.confirmPassword}
              onWrapperLayout={e => onFieldLayout('confirmPassword', e)}
              label="Confirm Password *"
              placeholder="Re-enter password"
              value={confirmPassword}
              onChangeText={onChangeConfirmPassword}
              errorText={fieldErrors.confirmPassword}
              returnKeyType="next"
            />

            <View>
              <FormInput
                label="Referral Code (Optional)"
                placeholder="QC1234"
                value={referralCode}
                onChangeText={onChangeReferralCode}
                autoCapitalize="characters"
                leftIcon="gift-outline"
                helperText={referralHelper}
              />
              {validatingReferral || referralValidation?.valid ? (
                <View style={styles.referralBadgeOverlay}>
                  {validatingReferral ? (
                    <TrimlyButtonLoader size={18} color={theme.colors.accent} />
                  ) : (
                    <Ionicons
                      name="checkmark-circle"
                      size={18}
                      color={theme.colors.status.success.text}
                    />
                  )}
                </View>
              ) : null}
            </View>

            <View onLayout={e => onFieldLayout('terms', e)}>
              <TouchableOpacity
                onPress={onToggleTerms}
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
                  I accept the Trimmly Terms and Conditions & Privacy Policy. *
                </AppText>
              </TouchableOpacity>
              <FieldError message={fieldErrors.terms} />
            </View>

            {onToggleMarketingConsent ? (
              <TouchableOpacity
                onPress={onToggleMarketingConsent}
                activeOpacity={0.8}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: marketingConsentAccepted }}
                style={[
                  styles.termsRow,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.borderSubtle,
                    borderRadius: theme.radius.md
                  }
                ]}
              >
                <Ionicons
                  name={marketingConsentAccepted ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={marketingConsentAccepted ? theme.colors.ink : theme.colors.textMuted}
                />
                <AppText variant="micro" color="secondary" style={styles.termsText}>
                  Optional: Send me offers and updates from Trimmly (you can withdraw anytime).
                </AppText>
              </TouchableOpacity>
            ) : null}
          </>
        ) : (
          <TouchableOpacity onPress={onForgotPassword} style={styles.forgotBtn} activeOpacity={0.7}>
            <AppText variant="caption" color="accent" weight="600">
              Forgot Password?
            </AppText>
          </TouchableOpacity>
        )}

        <ValidationSummary errorCount={errorCount} />

        <SubmitButton
          label={isSignUp ? 'Create Account' : 'Sign In'}
          loadingLabel={isSignUp ? 'Creating Account...' : 'Signing In...'}
          variant="primary"
          size="lg"
          fullWidth
          loading={loading}
          onPress={onSubmit}
        />

        {onGoogleSignIn ? (
          <Button
            label="Continue with Google"
            variant="outline"
            size="lg"
            icon="logo-google"
            fullWidth
            disabled={loading}
            onPress={onGoogleSignIn}
          />
        ) : null}

        <AppText variant="caption" color="muted" align="center">
          Secured with Supabase Authentication
        </AppText>

        {__DEV__ ? (
          <Button
            label="Quick Test Login (customer.rahul)"
            variant="outline"
            size="sm"
            icon="flash-outline"
            onPress={onFillDevCredentials}
            disabled={loading}
            style={styles.devBtn}
          />
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    padding: 16
  },
  switcher: {
    marginBottom: 12
  },
  bannerWrap: {
    marginBottom: 10
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
    padding: 12
  },
  successText: {
    flex: 1
  },
  formGap: {
    gap: 4
  },
  forgotBtn: {
    alignSelf: 'flex-end',
    paddingVertical: 4,
    minHeight: 32,
    justifyContent: 'center'
  },
  referralBadgeOverlay: {
    position: 'absolute',
    right: 12,
    top: 38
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
  },
  devBtn: {
    alignSelf: 'center',
    marginTop: 2
  }
});
