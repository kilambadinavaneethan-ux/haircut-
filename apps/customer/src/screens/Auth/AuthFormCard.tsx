import React from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ReferralValidationResult } from '@quickcut/shared';
import { AppText, Button, Card, Input, SegmentedControl, useTheme } from '@quickcut/ui';

declare const __DEV__: boolean | undefined;

export type AuthMode = 'signin' | 'signup';

interface AuthFormCardProps {
  mode: AuthMode;
  onChangeMode: (mode: AuthMode) => void;
  fullName: string;
  onChangeFullName: (val: string) => void;
  email: string;
  onChangeEmail: (val: string) => void;
  password: string;
  onChangePassword: (val: string) => void;
  phone: string;
  onChangePhone: (val: string) => void;
  referralCode: string;
  onChangeReferralCode: (val: string) => void;
  validatingReferral: boolean;
  referralValidation: ReferralValidationResult | null;
  loading: boolean;
  onSubmit: () => void;
  onForgotPassword: () => void;
  onSocialLogin: (provider: 'Apple' | 'Google') => void;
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
  email,
  onChangeEmail,
  password,
  onChangePassword,
  phone,
  onChangePhone,
  referralCode,
  onChangeReferralCode,
  validatingReferral,
  referralValidation,
  loading,
  onSubmit,
  onForgotPassword,
  onSocialLogin,
  onFillDevCredentials
}: AuthFormCardProps) {
  const theme = useTheme();
  const isSignUp = mode === 'signup';

  const referralHelper = validatingReferral
    ? 'Validating referral code...'
    : referralValidation?.valid
      ? `Applied: ${referralValidation.referrer_name || referralValidation.referral_code}`
      : undefined;

  return (
    <Card style={styles.card}>
      <SegmentedControl
        options={AUTH_MODE_OPTIONS}
        value={mode}
        onChange={onChangeMode}
        style={styles.switcher}
      />

      <View style={styles.formGap}>
        {isSignUp ? (
          <Input
            label="Full Name"
            placeholder="Your full name"
            value={fullName}
            onChangeText={onChangeFullName}
            autoCapitalize="words"
            leftIcon="person-outline"
          />
        ) : null}

        <Input
          label="Email Address"
          placeholder="you@example.com"
          value={email}
          onChangeText={onChangeEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          leftIcon="mail-outline"
        />

        <Input
          label="Password"
          placeholder="Enter password"
          value={password}
          onChangeText={onChangePassword}
          secureTextEntry
          autoCapitalize="none"
          leftIcon="lock-closed-outline"
        />

        {isSignUp ? (
          <>
            <Input
              label="Phone Number (Optional)"
              placeholder="+91 98765 43210"
              value={phone}
              onChangeText={onChangePhone}
              keyboardType="phone-pad"
              leftIcon="call-outline"
            />

            <View>
              <Input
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
                    <ActivityIndicator size="small" color={theme.colors.accent} />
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
          </>
        ) : (
          <TouchableOpacity onPress={onForgotPassword} style={styles.forgotBtn} activeOpacity={0.7}>
            <AppText variant="caption" color="accent" weight="600">
              Forgot Password?
            </AppText>
          </TouchableOpacity>
        )}

        <Button
          label={isSignUp ? 'Create Account' : 'Sign In'}
          variant="primary"
          size="lg"
          fullWidth
          loading={loading}
          onPress={onSubmit}
        />

        <View style={styles.dividerRow}>
          <View style={[styles.dividerLine, { backgroundColor: theme.colors.border }]} />
          <AppText variant="caption" color="muted">
            or continue with
          </AppText>
          <View style={[styles.dividerLine, { backgroundColor: theme.colors.border }]} />
        </View>

        <View style={styles.socialRow}>
          <Button
            label="Apple"
            variant="outline"
            icon="logo-apple"
            onPress={() => onSocialLogin('Apple')}
            style={styles.socialBtn}
          />
          <Button
            label="Google"
            variant="outline"
            icon="logo-google"
            onPress={() => onSocialLogin('Google')}
            style={styles.socialBtn}
          />
        </View>

        {__DEV__ ? (
          <Button
            label="Fill Dev Test Credentials"
            variant="ghost"
            size="sm"
            onPress={onFillDevCredentials}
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
    padding: 18
  },
  switcher: {
    marginBottom: 16
  },
  formGap: {
    gap: 12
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
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 4
  },
  dividerLine: {
    flex: 1,
    height: 1
  },
  socialRow: {
    flexDirection: 'row',
    gap: 10
  },
  socialBtn: {
    flex: 1
  },
  devBtn: {
    alignSelf: 'center',
    marginTop: 2
  }
});
