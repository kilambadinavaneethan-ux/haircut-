import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ADMIN_PROVISION_SCOPES, type AdminProvisionScope } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  FilterChips,
  Input,
  Screen,
  SegmentedControl,
  useTheme
} from '@quickcut/ui';

declare const __DEV__: boolean | undefined;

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
  }) => Promise<boolean>;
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
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [adminScope, setAdminScope] = useState<AdminProvisionScope>('super_admin');
  const [authorizerEmail, setAuthorizerEmail] = useState('');
  const [authorizerPassword, setAuthorizerPassword] = useState('');

  const isSignUp = mode === 'signup';

  const handleSubmit = async () => {
    if (isSignUp) {
      const signedIn = await onSignUp({
        fullName,
        email,
        password,
        phone,
        scope: adminScope,
        authorizerEmail,
        authorizerPassword
      });
      if (!signedIn) {
        setMode('signin');
      }
    } else {
      await onSignIn(email, password);
    }
  };

  const handleQuickTestLogin = () => {
    setMode('signin');
    setEmail('admin@quickcut.com');
    setPassword('Password123!');
    onClearError();
    void onSignIn('admin@quickcut.com', 'Password123!');
  };

  return (
    <Screen paddingHorizontal={0} paddingTop={0} edges={['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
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
                  backgroundColor: theme.colors.ink,
                  borderColor: theme.colors.accent
                },
                theme.shadows.md
              ]}
            >
              <Ionicons name="shield-checkmark-outline" size={30} color={theme.colors.accent} />
            </View>
            <AppText variant="title" weight="800" color="primary">
              QuickCut Admin
            </AppText>
            <AppText variant="caption" color="secondary" style={styles.subtitle}>
              Platform Operations & Payments Console
            </AppText>
          </View>

          <Card padding={20} style={{ borderRadius: theme.radius.xl, gap: 12 }}>
            <SegmentedControl
              options={AUTH_MODES}
              value={mode}
              onChange={next => {
                setMode(next);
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

            {authError ? <ErrorBanner message={authError} style={styles.errorBox} /> : null}
            {authSuccess ? (
              <Card muted>
                <AppText variant="caption" color="success" weight="700">
                  {authSuccess}
                </AppText>
              </Card>
            ) : null}

            {isSignUp ? (
              <>
                <Input
                  label="Full Name"
                  leftIcon="person-outline"
                  placeholder="Elena Rostova"
                  value={fullName}
                  onChangeText={text => {
                    setFullName(text);
                    if (authError) onClearError();
                  }}
                  autoCapitalize="words"
                  editable={!loggingIn}
                />
                <Input
                  label="Phone Number (Optional)"
                  leftIcon="call-outline"
                  placeholder="+91 98000 12345"
                  value={phone}
                  onChangeText={setPhone}
                  keyboardType="phone-pad"
                  editable={!loggingIn}
                />
                <AppText variant="caption" weight="700" color="secondary">
                  Administrative Role Scope
                </AppText>
                <FilterChips
                  scrollable
                  options={ADMIN_PROVISION_SCOPES.map(s => ({ key: s.key, label: s.label }))}
                  value={adminScope}
                  onChange={val => setAdminScope(val as AdminProvisionScope)}
                />
              </>
            ) : null}

            <Input
              label={isSignUp ? 'New Admin Email' : 'Admin Email'}
              leftIcon="mail-outline"
              placeholder="admin@quickcut.com"
              value={email}
              onChangeText={text => {
                setEmail(text);
                if (authError) onClearError();
              }}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!loggingIn}
            />

            <Input
              label={isSignUp ? 'New Password (min 6 chars)' : 'Password'}
              leftIcon="lock-closed-outline"
              placeholder="••••••••••••"
              value={password}
              onChangeText={text => {
                setPassword(text);
                if (authError) onClearError();
              }}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              editable={!loggingIn}
            />

            {isSignUp ? (
              <Card muted style={{ gap: 10 }}>
                <AppText variant="micro" color="accent" weight="800">
                  AUTHORIZING SUPER ADMIN
                </AppText>
                <Input
                  label="Authorizing Admin Email"
                  leftIcon="shield-outline"
                  placeholder="admin@quickcut.com"
                  value={authorizerEmail}
                  onChangeText={setAuthorizerEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!loggingIn}
                />
                <Input
                  label="Authorizing Admin Password"
                  leftIcon="key-outline"
                  placeholder="••••••••••••"
                  value={authorizerPassword}
                  onChangeText={setAuthorizerPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  editable={!loggingIn}
                />
                {__DEV__ ? (
                  <Button
                    label="Fill Seed Authorizer (admin@quickcut.com)"
                    variant="ghost"
                    size="sm"
                    disabled={loggingIn}
                    onPress={() => {
                      setAuthorizerEmail('admin@quickcut.com');
                      setAuthorizerPassword('Password123!');
                    }}
                  />
                ) : null}
              </Card>
            ) : null}

            <Button
              label={isSignUp ? 'Create Admin Account' : 'Access Admin Station'}
              variant="primary"
              size="lg"
              fullWidth
              loading={loggingIn}
              onPress={() => void handleSubmit()}
            />

            {__DEV__ && !isSignUp ? (
              <Button
                label="Quick Test Login (admin@quickcut.com)"
                variant="outline"
                size="sm"
                icon="flash-outline"
                disabled={loggingIn}
                onPress={handleQuickTestLogin}
              />
            ) : null}
          </Card>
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
