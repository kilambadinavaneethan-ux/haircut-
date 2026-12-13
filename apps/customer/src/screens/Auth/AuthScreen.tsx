import React, { useState } from 'react';
import { Alert, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ReferralValidationResult } from '@quickcut/shared';
import { AppText, Button, Card, Screen, useTheme } from '@quickcut/ui';
import {
  sendPasswordResetEmail,
  SessionUser,
  signInWithEmail,
  signUpCustomerAccount,
  validateCustomerReferral
} from '../../services/authService';
import { AuthFormCard, AuthMode } from './AuthFormCard';

interface AuthScreenProps {
  onAuthSuccess: (user?: SessionUser) => void;
  onBack?: () => void;
}

export function AuthScreen({ onAuthSuccess, onBack }: AuthScreenProps) {
  const theme = useTheme();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [referralValidation, setReferralValidation] = useState<ReferralValidationResult | null>(
    null
  );
  const [validatingReferral, setValidatingReferral] = useState(false);
  const [loading, setLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<{
    text: string;
    type: 'error' | 'success';
  } | null>(null);

  const isSignUp = mode === 'signup';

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

  const formatAuthError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : 'Authentication failed';
    if (raw.includes('Invalid login credentials')) {
      return 'Invalid email or password. Please verify and try again.';
    }
    if (raw.includes('User already registered')) {
      setMode('signin');
      return 'An account with this email already exists. Please sign in.';
    }
    return raw;
  };

  const executeSignIn = async (targetEmail: string, targetPassword: string) => {
    setToastMessage(null);
    setLoading(true);
    try {
      const user = await signInWithEmail(targetEmail, targetPassword);
      onAuthSuccess(user);
    } catch (err: unknown) {
      setToastMessage({ text: formatAuthError(err), type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleAuth = async () => {
    setToastMessage(null);

    if (!email.trim() || !password.trim()) {
      setToastMessage({ text: 'Please enter both email and password.', type: 'error' });
      return;
    }
    if (isSignUp && !fullName.trim()) {
      setToastMessage({ text: 'Please enter your full name.', type: 'error' });
      return;
    }
    if (password.length < 6) {
      setToastMessage({ text: 'Password must be at least 6 characters long.', type: 'error' });
      return;
    }

    if (!isSignUp) {
      await executeSignIn(email, password);
      return;
    }

    setLoading(true);
    try {
      const result = await signUpCustomerAccount({
        email,
        password,
        fullName,
        phone,
        referralCode: referralValidation?.valid ? referralValidation.referral_code : null
      });

      if (result.user) {
        onAuthSuccess(result.user);
        return;
      }
      if (result.alreadyExists) {
        setMode('signin');
        setToastMessage({
          text: 'An account with this email already exists. Please sign in.',
          type: 'error'
        });
        return;
      }
      if (result.needsManualSignIn) {
        setMode('signin');
        setToastMessage({
          text: 'Account created! You can now sign in with your credentials.',
          type: 'success'
        });
      }
    } catch (err: unknown) {
      setToastMessage({ text: formatAuthError(err), type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleQuickTestLogin = () => {
    const devEmail = 'customer.rahul@quickcut.com';
    const devPassword = 'Password123!';
    setMode('signin');
    setEmail(devEmail);
    setPassword(devPassword);
    void executeSignIn(devEmail, devPassword);
  };

  const handleForgotPassword = () => {
    if (!email.trim()) {
      setToastMessage({
        text: 'Enter your email above to receive password reset instructions.',
        type: 'error'
      });
      return;
    }

    Alert.alert('Reset Password', `Send password reset link to ${email.trim()}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Send Link',
        onPress: async () => {
          try {
            await sendPasswordResetEmail(email);
            setToastMessage({
              text: 'Password reset email sent! Check your inbox.',
              type: 'success'
            });
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : 'Failed to send reset email';
            setToastMessage({ text: msg, type: 'error' });
          }
        }
      }
    ]);
  };

  return (
    <Screen scroll paddingHorizontal={theme.spacing.xl} paddingTop={theme.spacing.lg}>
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
            <AppText variant="title" color="accent" weight="800">
              QC
            </AppText>
          </View>
        </View>
        <AppText variant="title" weight="800">
          QuickCut
        </AppText>
        <AppText variant="caption" color="secondary">
          Barbershop Queue Platform
        </AppText>
      </View>

      {toastMessage ? (
        <TouchableOpacity activeOpacity={0.9} onPress={() => setToastMessage(null)}>
          <Card
            style={[
              styles.toastCard,
              {
                backgroundColor:
                  toastMessage.type === 'error'
                    ? theme.colors.status.danger.bg
                    : theme.colors.status.success.bg,
                borderColor:
                  toastMessage.type === 'error'
                    ? theme.colors.status.danger.border
                    : theme.colors.status.success.border
              }
            ]}
          >
            <Ionicons
              name={toastMessage.type === 'error' ? 'alert-circle' : 'checkmark-circle'}
              size={18}
              color={
                toastMessage.type === 'error'
                  ? theme.colors.status.danger.text
                  : theme.colors.status.success.text
              }
            />
            <AppText
              variant="caption"
              color={toastMessage.type === 'error' ? 'danger' : 'success'}
              weight="600"
              style={styles.toastText}
            >
              {toastMessage.text}
            </AppText>
            <Ionicons name="close" size={16} color={theme.colors.textMuted} />
          </Card>
        </TouchableOpacity>
      ) : null}

      <AuthFormCard
        mode={mode}
        onChangeMode={nextMode => {
          setMode(nextMode);
          setToastMessage(null);
        }}
        fullName={fullName}
        onChangeFullName={setFullName}
        email={email}
        onChangeEmail={setEmail}
        password={password}
        onChangePassword={setPassword}
        phone={phone}
        onChangePhone={setPhone}
        referralCode={referralCode}
        onChangeReferralCode={handleReferralCodeChange}
        validatingReferral={validatingReferral}
        referralValidation={referralValidation}
        loading={loading}
        onSubmit={handleAuth}
        onForgotPassword={handleForgotPassword}
        onFillDevCredentials={handleQuickTestLogin}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  backRow: {
    alignSelf: 'flex-start',
    marginBottom: 8
  },
  brandContainer: {
    alignItems: 'center',
    marginBottom: 20,
    gap: 4
  },
  logoCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8
  },
  logoInnerBorder: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  toastCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
    padding: 12
  },
  toastText: {
    flex: 1
  }
});
