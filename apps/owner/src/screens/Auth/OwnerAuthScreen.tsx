import React, { useState } from 'react';
import { THEME } from '../../theme';
import { signInOwnerWithPassword, signUpOwnerAccount } from '../../services/ownerWebAuthService';
import { ForgotPasswordModal } from './ForgotPasswordModal';
import { OwnerAuthFormFields } from './OwnerAuthFormFields';
import { IconAlertCircle, IconCheckCircle } from '../../components/Icons';

interface OwnerAuthScreenProps {
  onAuthSuccess: () => void;
}

export function OwnerAuthScreen({ onAuthSuccess }: OwnerAuthScreenProps) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false);

  const formatOwnerAuthError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : 'Authentication failed';
    if (raw.includes('Database error querying schema')) {
      return 'Database schema error: auth.users has NULL token columns. Please execute supabase/fix_auth_schema.sql in your Supabase SQL Editor.';
    }
    return raw;
  };

  const executeOwnerSignIn = async (cleanEmail: string, cleanPassword: string) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setLoading(true);
    try {
      const signedIn = await signInOwnerWithPassword(cleanEmail, cleanPassword);
      if (signedIn) {
        onAuthSuccess();
      }
    } catch (err: unknown) {
      setErrorMessage(formatOwnerAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const cleanEmail = email.trim();
    const cleanPassword = password.trim();

    if (!cleanEmail || !cleanPassword) {
      setErrorMessage('Please provide both your email address and password.');
      return;
    }

    if (isSignUp && !fullName.trim()) {
      setErrorMessage('Please provide your full legal name or shop owner name.');
      return;
    }

    if (!isSignUp) {
      await executeOwnerSignIn(cleanEmail, cleanPassword);
      return;
    }

    setLoading(true);
    try {
      const created = await signUpOwnerAccount({
        email: cleanEmail,
        password: cleanPassword,
        fullName: fullName.trim(),
        phone: phone.trim() || null
      });

      if (created) {
        setSuccessMessage('Account created successfully! Signing in...');
        setTimeout(() => {
          onAuthSuccess();
        }, 600);
      }
    } catch (err: unknown) {
      setErrorMessage(formatOwnerAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleQuickTestLogin = () => {
    const devEmail = 'owner.alex@quickcut.com';
    const devPassword = 'Password123!';
    setEmail(devEmail);
    setPassword(devPassword);
    setIsSignUp(false);
    void executeOwnerSignIn(devEmail, devPassword);
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '32px 16px',
        backgroundColor: THEME.colors.bg,
        fontFamily: THEME.fonts.sans
      }}
    >
      <div style={{ width: '100%', maxWidth: '440px' }}>
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <div
            style={{
              width: 54,
              height: 54,
              borderRadius: THEME.radii.lg,
              background: `linear-gradient(135deg, ${THEME.colors.brandGold} 0%, ${THEME.colors.brandGoldHover} 100%)`,
              color: THEME.colors.brandEspresso,
              fontSize: 22,
              fontWeight: 900,
              letterSpacing: '-0.03em',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 14,
              boxShadow: THEME.shadows.goldGlow
            }}
          >
            QC
          </div>
          <h1
            style={{
              fontSize: 26,
              fontWeight: 800,
              color: THEME.colors.brandEspresso,
              letterSpacing: '-0.02em',
              margin: 0
            }}
          >
            QuickCut Owner
          </h1>
          <p
            style={{
              fontSize: 14,
              color: THEME.colors.textSecondary,
              marginTop: 6,
              marginBlockEnd: 0
            }}
          >
            Barbershop & Live Queue Management Portal
          </p>
        </div>

        <div
          style={{
            backgroundColor: THEME.colors.card,
            border: `1px solid ${THEME.colors.border}`,
            borderRadius: THEME.radii.xl,
            padding: '32px',
            boxShadow: THEME.shadows.card
          }}
        >
          <div
            style={{
              display: 'flex',
              backgroundColor: THEME.colors.bgSubtle,
              padding: 4,
              borderRadius: THEME.radii.md,
              marginBottom: 24
            }}
          >
            <button
              type="button"
              onClick={() => {
                setIsSignUp(false);
                setErrorMessage(null);
                setSuccessMessage(null);
              }}
              style={{
                flex: 1,
                padding: '9px 12px',
                borderRadius: THEME.radii.sm,
                fontSize: 13,
                fontWeight: 700,
                backgroundColor: !isSignUp ? THEME.colors.card : 'transparent',
                color: !isSignUp ? THEME.colors.brandEspresso : THEME.colors.textSecondary,
                boxShadow: !isSignUp ? THEME.shadows.subtle : 'none',
                transition: 'all 0.15s ease'
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setIsSignUp(true);
                setErrorMessage(null);
                setSuccessMessage(null);
              }}
              style={{
                flex: 1,
                padding: '9px 12px',
                borderRadius: THEME.radii.sm,
                fontSize: 13,
                fontWeight: 700,
                backgroundColor: isSignUp ? THEME.colors.card : 'transparent',
                color: isSignUp ? THEME.colors.brandEspresso : THEME.colors.textSecondary,
                boxShadow: isSignUp ? THEME.shadows.subtle : 'none',
                transition: 'all 0.15s ease'
              }}
            >
              Register Shop
            </button>
          </div>

          <div style={{ marginBottom: 20 }}>
            <h2
              style={{
                fontSize: 18,
                fontWeight: 700,
                color: THEME.colors.textPrimary,
                margin: '0 0 4px 0'
              }}
            >
              {isSignUp ? 'Create your owner account' : 'Welcome back'}
            </h2>
            <p style={{ fontSize: 13, color: THEME.colors.textSecondary, margin: 0 }}>
              {isSignUp
                ? 'Register to manage your barbershop, live queues, and staff.'
                : 'Sign in to access your dashboard, barbers, and queue flow.'}
            </p>
          </div>

          {errorMessage && (
            <div
              style={{
                backgroundColor: THEME.colors.status.errorBg,
                border: `1px solid ${THEME.colors.status.errorBorder}`,
                color: THEME.colors.status.error,
                padding: '12px 14px',
                borderRadius: THEME.radii.md,
                fontSize: 13,
                marginBottom: 18,
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                lineHeight: 1.4
              }}
            >
              <IconAlertCircle
                size={18}
                color={THEME.colors.status.error}
                style={{ flexShrink: 0, marginTop: 1 }}
              />
              <div>{errorMessage}</div>
            </div>
          )}

          {successMessage && (
            <div
              style={{
                backgroundColor: THEME.colors.status.successBg,
                border: `1px solid ${THEME.colors.status.successBorder}`,
                color: THEME.colors.status.success,
                padding: '12px 14px',
                borderRadius: THEME.radii.md,
                fontSize: 13,
                marginBottom: 18,
                display: 'flex',
                alignItems: 'center',
                gap: 10
              }}
            >
              <IconCheckCircle
                size={18}
                color={THEME.colors.status.success}
                style={{ flexShrink: 0 }}
              />
              <div>{successMessage}</div>
            </div>
          )}

          <OwnerAuthFormFields
            isSignUp={isSignUp}
            fullName={fullName}
            onChangeFullName={setFullName}
            email={email}
            onChangeEmail={setEmail}
            password={password}
            onChangePassword={setPassword}
            showPassword={showPassword}
            onToggleShowPassword={() => setShowPassword(!showPassword)}
            phone={phone}
            onChangePhone={setPhone}
            loading={loading}
            onOpenForgotPassword={() => setForgotPasswordOpen(true)}
            onSubmit={handleAuth}
          />
        </div>

        {import.meta.env.DEV && (
          <div style={{ marginTop: 24, textAlign: 'center' }}>
            <p style={{ fontSize: 12, color: THEME.colors.textMuted, marginBottom: 8 }}>
              Development Quick Login (1-Tap):
            </p>
            <button
              type="button"
              onClick={handleQuickTestLogin}
              disabled={loading}
              style={{
                backgroundColor: THEME.colors.card,
                border: `1px solid ${THEME.colors.brandGold}`,
                color: THEME.colors.brandEspresso,
                padding: '8px 16px',
                borderRadius: THEME.radii.full,
                fontSize: 12,
                fontWeight: 700,
                cursor: loading ? 'not-allowed' : 'pointer',
                opacity: loading ? 0.65 : 1,
                boxShadow: THEME.shadows.card
              }}
            >
              Quick Test Login (owner.alex@quickcut.com)
            </button>
          </div>
        )}
      </div>

      <ForgotPasswordModal
        visible={forgotPasswordOpen}
        initialEmail={email}
        onClose={() => setForgotPasswordOpen(false)}
      />
    </div>
  );
}
