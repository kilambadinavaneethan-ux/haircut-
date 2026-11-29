import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { adminTheme } from '../theme';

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
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const handleFillDevAdmin = () => {
    if (!__DEV__) return;
    setEmail('admin@quickcut.com');
    setPassword('Password123!');
    onClearError();
  };

  return (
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
          <TouchableOpacity
            style={styles.backBtn}
            onPress={onBack}
            activeOpacity={0.75}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="arrow-back" size={16} color={adminTheme.accent} />
            <Text style={styles.backBtnText}>Back to All Apps</Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.header}>
          <View style={styles.logoCircle}>
            <Ionicons
              name="shield-checkmark-outline"
              size={30}
              color={adminTheme.accent}
            />
          </View>
          <Text style={styles.title}>QuickCut Admin</Text>
          <Text style={styles.subtitle}>
            Platform Operations & Commission Console
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Administrator Sign In</Text>
          <Text style={styles.cardInfo}>
            Sign in with a verified administrator account. Access is enforced server-side.
          </Text>

          {authError ? (
            <View style={styles.errorBox}>
              <Ionicons
                name="alert-circle-outline"
                size={16}
                color={adminTheme.danger}
              />
              <Text style={styles.errorText}>{authError}</Text>
            </View>
          ) : null}

          <Text style={styles.label}>ADMIN EMAIL</Text>
          <TextInput
            style={styles.input}
            placeholder="admin@quickcut.com"
            placeholderTextColor={adminTheme.textMuted}
            value={email}
            onChangeText={(text) => {
              setEmail(text);
              if (authError) onClearError();
            }}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!loggingIn}
          />

          <Text style={styles.label}>PASSWORD</Text>
          <View style={styles.passwordRow}>
            <TextInput
              style={styles.passwordInput}
              placeholder="••••••••••••"
              placeholderTextColor={adminTheme.textMuted}
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                if (authError) onClearError();
              }}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!loggingIn}
            />
            <TouchableOpacity
              onPress={() => setShowPassword((prev) => !prev)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              disabled={loggingIn}
            >
              <Ionicons
                name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                size={18}
                color={adminTheme.textMuted}
              />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.submitBtn, loggingIn && styles.btnDisabled]}
            onPress={() => void onSignIn(email, password)}
            disabled={loggingIn}
            activeOpacity={0.85}
          >
            {loggingIn ? (
              <ActivityIndicator size="small" color={adminTheme.accentText} />
            ) : (
              <Text style={styles.submitBtnText}>Access Admin Station</Text>
            )}
          </TouchableOpacity>

          {__DEV__ ? (
            <TouchableOpacity
              style={styles.devBtn}
              onPress={handleFillDevAdmin}
              disabled={loggingIn}
              activeOpacity={0.85}
            >
              <Ionicons
                name="flash-outline"
                size={15}
                color={adminTheme.accent}
              />
              <Text style={styles.devBtnText}>
                Autofill Dev Admin Credentials
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: adminTheme.background
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 24
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.accentSoft,
    borderWidth: 1,
    borderColor: adminTheme.accentBorder,
    marginBottom: 18
  },
  backBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: adminTheme.accent
  },
  header: {
    alignItems: 'center',
    marginBottom: 20
  },
  logoCircle: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: adminTheme.surface,
    borderWidth: 2,
    borderColor: adminTheme.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10
  },
  title: {
    fontSize: 23,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  subtitle: {
    fontSize: 12,
    color: adminTheme.textSecondary,
    marginTop: 4
  },
  card: {
    backgroundColor: adminTheme.surface,
    borderRadius: adminTheme.radii.xl,
    borderWidth: 1,
    borderColor: adminTheme.border,
    padding: 20
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: adminTheme.textPrimary,
    marginBottom: 4
  },
  cardInfo: {
    fontSize: 12,
    color: adminTheme.textSecondary,
    lineHeight: 18,
    marginBottom: 16
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: adminTheme.radii.md,
    backgroundColor: adminTheme.dangerBg,
    borderWidth: 1,
    borderColor: adminTheme.dangerBorder,
    marginBottom: 14
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: adminTheme.danger
  },
  label: {
    fontSize: 10,
    fontWeight: '800',
    color: adminTheme.textMuted,
    letterSpacing: 0.6,
    marginBottom: 6
  },
  input: {
    backgroundColor: adminTheme.background,
    borderWidth: 1,
    borderColor: adminTheme.borderStrong,
    borderRadius: adminTheme.radii.md,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
    color: adminTheme.textPrimary,
    marginBottom: 14
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: adminTheme.background,
    borderWidth: 1,
    borderColor: adminTheme.borderStrong,
    borderRadius: adminTheme.radii.md,
    paddingHorizontal: 13,
    marginBottom: 14
  },
  passwordInput: {
    flex: 1,
    paddingVertical: 11,
    fontSize: 14,
    color: adminTheme.textPrimary
  },
  submitBtn: {
    backgroundColor: adminTheme.accent,
    borderRadius: adminTheme.radii.md,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4
  },
  btnDisabled: {
    opacity: 0.55
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: adminTheme.accentText
  },
  devBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    paddingVertical: 11,
    borderRadius: adminTheme.radii.md,
    backgroundColor: adminTheme.background,
    borderWidth: 1,
    borderColor: adminTheme.accentBorder
  },
  devBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: adminTheme.accent
  }
});
