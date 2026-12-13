import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Card, ErrorBanner, Input, Screen, useTheme } from '@quickcut/ui';
import { signInStaffWithPassword } from '../../services/authService';

declare const __DEV__: boolean | undefined;

interface StaffAuthScreenProps {
  onLoginSuccess: () => void | Promise<void>;
  onBack?: () => void;
}

export function StaffAuthScreen({ onLoginSuccess, onBack }: StaffAuthScreenProps) {
  const theme = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const executeLogin = async (targetEmail: string, targetPassword: string) => {
    setErrorMessage(null);

    if (!targetEmail.trim() || !targetPassword.trim()) {
      setErrorMessage('Please enter both email and password.');
      return;
    }

    setLoading(true);
    try {
      await signInStaffWithPassword(targetEmail, targetPassword);
      await onLoginSuccess();
    } catch (err: unknown) {
      let message = err instanceof Error ? err.message : 'Login failed';
      if (message.includes('Database error querying schema')) {
        message =
          'Database error querying schema: auth.users has NULL token columns from raw SQL seeding. Run "supabase/fix_auth_schema.sql" in your Supabase SQL Editor to patch it in 1 second.';
      }
      setErrorMessage(message);
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async () => {
    await executeLogin(email, password);
  };

  const handleQuickTestLogin = () => {
    const devEmail = 'staff.sam@quickcut.com';
    const devPassword = 'Password123!';
    setEmail(devEmail);
    setPassword(devPassword);
    void executeLogin(devEmail, devPassword);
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

      <View style={styles.brandArea}>
        <View
          style={[
            styles.iconCircle,
            {
              backgroundColor: theme.colors.ink,
              borderColor: theme.colors.accent
            },
            theme.shadows.md
          ]}
        >
          <Ionicons name="cut" size={30} color={theme.colors.accent} />
        </View>
        <AppText variant="title" weight="800">
          QuickCut
        </AppText>
        <View style={[styles.brandDivider, { backgroundColor: theme.colors.accent }]} />
        <AppText variant="subheading" color="accent" weight="700">
          Staff Station
        </AppText>
        <AppText variant="caption" color="secondary" align="center">
          Manage today&apos;s queue, walk-ins, and chair stations
        </AppText>
      </View>

      <Card style={styles.card}>
        <AppText variant="heading" weight="800">
          Sign In to Station
        </AppText>
        <AppText variant="caption" color="secondary" style={styles.cardSubtext}>
          Enter your barber or stylist credentials
        </AppText>

        {errorMessage ? (
          <View style={styles.alertWrap}>
            <ErrorBanner message={errorMessage} />
          </View>
        ) : null}

        <View style={styles.fieldsGap}>
          <Input
            label="Staff Email"
            placeholder="staff@quickcut.com"
            value={email}
            onChangeText={text => {
              setEmail(text);
              if (errorMessage) setErrorMessage(null);
            }}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            leftIcon="mail-outline"
          />

          <Input
            label="Password"
            placeholder="Enter password"
            value={password}
            onChangeText={text => {
              setPassword(text);
              if (errorMessage) setErrorMessage(null);
            }}
            secureTextEntry
            autoCapitalize="none"
            leftIcon="lock-closed-outline"
          />

          <Button
            label="Open Station Queue"
            variant="primary"
            size="lg"
            iconRight="arrow-forward"
            loading={loading}
            fullWidth
            onPress={handleLogin}
          />

          {__DEV__ ? (
            <Button
              label="Quick Test Login (staff.sam)"
              variant="outline"
              size="sm"
              icon="flash-outline"
              disabled={loading}
              onPress={handleQuickTestLogin}
            />
          ) : null}
        </View>
      </Card>

      <View style={styles.footer}>
        <Ionicons name="shield-checkmark-outline" size={14} color={theme.colors.textMuted} />
        <AppText variant="caption" color="muted">
          Secure Staff Access Only
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  backRow: {
    alignSelf: 'flex-start',
    marginBottom: 8
  },
  brandArea: {
    alignItems: 'center',
    marginBottom: 22,
    gap: 5
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8
  },
  brandDivider: {
    width: 36,
    height: 2,
    borderRadius: 1,
    marginVertical: 2
  },
  card: {
    padding: 18
  },
  cardSubtext: {
    marginTop: 2,
    marginBottom: 14
  },
  alertWrap: {
    marginBottom: 14
  },
  fieldsGap: {
    gap: 12
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 20
  }
});
