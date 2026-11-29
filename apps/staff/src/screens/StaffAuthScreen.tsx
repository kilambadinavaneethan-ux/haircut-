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
  StatusBar
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getSupabaseClient } from '@quickcut/shared';

declare const __DEV__: boolean | undefined;

interface StaffAuthScreenProps {
  onLoginSuccess: () => void;
  onBack?: () => void;
}

export function StaffAuthScreen({ onLoginSuccess, onBack }: StaffAuthScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const supabase = getSupabaseClient();

  const handleLogin = async () => {
    setErrorMessage(null);

    if (!email.trim() || !password.trim()) {
      setErrorMessage('Please enter both email and password.');
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password: password
      });

      if (error) throw error;
      if (data.user) {
        onLoginSuccess();
      }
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

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar barStyle="light-content" />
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
            <Ionicons name="arrow-back" size={18} color="#C8A96E" />
            <Text style={styles.backButtonText}>Back to All Apps</Text>
          </TouchableOpacity>
        )}

        {/* Brand Area */}
        <View style={styles.brandArea}>
          <View style={styles.iconCircle}>
            <Ionicons name="cut" size={32} color="#C8A96E" />
          </View>
          <Text style={styles.brandTitle}>QuickCut</Text>
          <View style={styles.brandDivider} />
          <Text style={styles.brandSubtitle}>Staff Station</Text>
          <Text style={styles.brandDescription}>
            Manage today&apos;s queue, walk-ins, and chair stations
          </Text>
        </View>

        {/* Auth Card */}
        <View style={styles.card}>
          <Text style={styles.cardHeading}>Sign In to Station</Text>
          <Text style={styles.cardSubtext}>
            Enter your barber or stylist credentials
          </Text>

          {/* Inline Alert Error */}
          {errorMessage && (
            <View style={styles.alertBox}>
              <Ionicons
                name="alert-circle-outline"
                size={20}
                color="#EF4444"
                style={styles.alertIcon}
              />
              <Text style={styles.alertText}>{errorMessage}</Text>
            </View>
          )}

          {/* Email Input */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>STAFF EMAIL</Text>
            <View style={styles.inputContainer}>
              <Ionicons
                name="mail-outline"
                size={20}
                color="#A0A0A0"
                style={styles.inputIcon}
              />
              <TextInput
                style={styles.input}
                placeholder="staff@quickcut.com"
                placeholderTextColor="#6B7280"
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  if (errorMessage) setErrorMessage(null);
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
          </View>

          {/* Password Input */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>PASSWORD</Text>
            <View style={styles.inputContainer}>
              <Ionicons
                name="lock-closed-outline"
                size={20}
                color="#A0A0A0"
                style={styles.inputIcon}
              />
              <TextInput
                style={styles.input}
                placeholder="••••••••"
                placeholderTextColor="#6B7280"
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
                  if (errorMessage) setErrorMessage(null);
                }}
                secureTextEntry={!showPassword}
              />
              <TouchableOpacity
                onPress={() => setShowPassword(!showPassword)}
                style={styles.eyeBtn}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color="#A0A0A0"
                />
              </TouchableOpacity>
            </View>
          </View>

          {/* Submit Button */}
          <TouchableOpacity
            style={[styles.loginBtn, loading && styles.loginBtnDisabled]}
            onPress={handleLogin}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color="#0F0F0F" size="small" />
            ) : (
              <View style={styles.loginBtnInner}>
                <Text style={styles.loginBtnText}>Open Station Queue</Text>
                <Ionicons name="arrow-forward" size={18} color="#0F0F0F" />
              </View>
            )}
          </TouchableOpacity>

          {/* Dev helper toggle for local testing */}
          {__DEV__ && (
            <TouchableOpacity
              onPress={() => {
                setEmail('staff.sam@quickcut.com');
                setPassword('Password123!');
                if (errorMessage) setErrorMessage(null);
              }}
              style={styles.devAutoFillBtn}
            >
              <Text style={styles.devAutoFillText}>Fill Dev Test Credentials</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Footer info */}
        <View style={styles.footer}>
          <Ionicons name="shield-checkmark-outline" size={14} color="#6B7280" />
          <Text style={styles.footerText}>Secure Staff Access Only</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F0F0F'
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 48,
    paddingBottom: 32,
    justifyContent: 'center',
    minHeight: '100%'
  },
  brandArea: {
    alignItems: 'center',
    marginBottom: 32
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: '#1A1A1A',
    borderWidth: 1,
    borderColor: '#C8A96E',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    shadowColor: '#C8A96E',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 3
  },
  brandTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: '#F5F5F5',
    letterSpacing: 0.5
  },
  brandDivider: {
    width: 32,
    height: 2,
    backgroundColor: '#C8A96E',
    marginVertical: 8,
    borderRadius: 1
  },
  brandSubtitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#C8A96E',
    letterSpacing: 1.5,
    textTransform: 'uppercase'
  },
  brandDescription: {
    fontSize: 13,
    color: '#A0A0A0',
    marginTop: 6,
    textAlign: 'center'
  },
  card: {
    backgroundColor: '#1A1A1A',
    borderRadius: 14,
    padding: 24,
    borderWidth: 1,
    borderColor: '#242424',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4
  },
  cardHeading: {
    fontSize: 20,
    fontWeight: '700',
    color: '#F5F5F5'
  },
  cardSubtext: {
    fontSize: 13,
    color: '#A0A0A0',
    marginTop: 4,
    marginBottom: 20
  },
  alertBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 10,
    marginBottom: 16
  },
  alertIcon: {
    marginRight: 10
  },
  alertText: {
    flex: 1,
    color: '#EF4444',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500'
  },
  inputGroup: {
    marginBottom: 18
  },
  inputLabel: {
    color: '#A0A0A0',
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1,
    marginBottom: 8
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F0F0F',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#242424',
    paddingHorizontal: 14
  },
  inputIcon: {
    marginRight: 10
  },
  input: {
    flex: 1,
    color: '#F5F5F5',
    fontSize: 15,
    paddingVertical: 14
  },
  eyeBtn: {
    padding: 6
  },
  loginBtn: {
    backgroundColor: '#C8A96E',
    borderRadius: 10,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    shadowColor: '#C8A96E',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3
  },
  loginBtnDisabled: {
    opacity: 0.6
  },
  loginBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  loginBtnText: {
    color: '#0F0F0F',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.3
  },
  devAutoFillBtn: {
    alignSelf: 'center',
    marginTop: 14,
    padding: 4
  },
  devAutoFillText: {
    fontSize: 11,
    color: '#6B7280',
    textDecorationLine: 'underline'
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 28,
    gap: 6
  },
  footerText: {
    color: '#6B7280',
    fontSize: 12,
    fontWeight: '500'
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginBottom: 20,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(200, 169, 110, 0.1)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 110, 0.25)',
    gap: 6
  },
  backButtonText: {
    fontSize: 13,
    color: '#C8A96E',
    fontWeight: '600'
  }
});
