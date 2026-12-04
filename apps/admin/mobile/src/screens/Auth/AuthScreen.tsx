import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Card, ErrorBanner, Input, Screen, useTheme } from '@quickcut/ui';

export interface AuthScreenProps {
  loggingIn: boolean;
  authError: string | null;
  onClearError: () => void;
  onBack?: () => void;
  onSignIn: (email: string, password: string) => Promise<void>;
}

export function AuthScreen({
  loggingIn,
  authError,
  onClearError,
  onBack,
  onSignIn
}: AuthScreenProps) {
  const theme = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const handleFillDevAdmin = () => {
    if (!__DEV__) return;
    setEmail('admin@quickcut.com');
    setPassword('Password123!');
    onClearError();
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
              Platform Operations & Commission Console
            </AppText>
          </View>

          <Card padding={20} style={{ borderRadius: theme.radius.xl }}>
            <AppText variant="heading" weight="800" color="primary">
              Administrator Sign In
            </AppText>
            <AppText variant="caption" color="secondary" style={styles.cardInfo}>
              Sign in with a verified administrator account. Access is enforced server-side.
            </AppText>

            {authError ? <ErrorBanner message={authError} style={styles.errorBox} /> : null}

            <Input
              label="Admin Email"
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
              label="Password"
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

            <Button
              label="Access Admin Station"
              variant="primary"
              size="lg"
              fullWidth
              loading={loggingIn}
              onPress={() => void onSignIn(email, password)}
            />

            {__DEV__ ? (
              <Button
                label="Autofill Dev Admin Credentials"
                icon="flash-outline"
                variant="outline"
                size="md"
                fullWidth
                disabled={loggingIn}
                onPress={handleFillDevAdmin}
                style={styles.devBtn}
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
  cardInfo: {
    marginTop: 4,
    marginBottom: 16
  },
  errorBox: {
    marginBottom: 14
  },
  devBtn: {
    marginTop: 12
  }
});
