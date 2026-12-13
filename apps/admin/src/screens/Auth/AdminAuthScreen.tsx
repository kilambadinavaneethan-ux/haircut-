import React, { useState } from 'react';
import type { AdminProvisionScope, Profile } from '@quickcut/shared';
import type { User } from '@supabase/supabase-js';
import { signInWebAdmin, signUpWebAdmin } from '../../services/adminWebAuthService';
import { AdminAuthForm } from './AdminAuthForm';

interface AdminAuthScreenProps {
  onLoginSuccess: (user: User, profile: Profile) => void;
}

export function AdminAuthScreen({ onLoginSuccess }: AdminAuthScreenProps) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [adminScope, setAdminScope] = useState<AdminProvisionScope>('super_admin');
  const [authorizerEmail, setAuthorizerEmail] = useState('');
  const [authorizerPassword, setAuthorizerPassword] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setLoading(true);

    try {
      if (isSignUp) {
        const result = await signUpWebAdmin({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          phone: phone.trim() || null,
          scope: adminScope,
          authorizerEmail: authorizerEmail.trim(),
          authorizerPassword
        });

        if (result.user && result.profile) {
          onLoginSuccess(result.user, result.profile);
          return;
        }

        setIsSignUp(false);
        setSuccessMessage(
          result.pendingEmailConfirmation
            ? 'Admin account created! Confirm your email link, then sign in below.'
            : 'Administrator account created. Please sign in below.'
        );
      } else {
        const result = await signInWebAdmin(email, password);
        onLoginSuccess(result.user, result.profile);
      }
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Authentication error. Please re-enter your credentials.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleQuickTestLogin = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSignUp(false);
    setEmail('admin@quickcut.com');
    setPassword('Password123!');
    setTwoFactorCode('481920');
    setLoading(true);
    try {
      const result = await signInWebAdmin('admin@quickcut.com', 'Password123!');
      onLoginSuccess(result.user, result.profile);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Quick test sign-in failed. Verify admin@quickcut.com exists.'
      );
    } finally {
      setLoading(false);
    }
  };

  const fillDevAuthorizer = () => {
    setAuthorizerEmail('admin@quickcut.com');
    setAuthorizerPassword('Password123!');
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '32px 16px',
        background: 'var(--bg-sidebar)'
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 440,
          background: 'var(--bg-sidebar-hover)',
          borderRadius: 14,
          border: '1px solid var(--border-dark)',
          boxShadow: 'var(--shadow-modal)',
          padding: '36px 32px'
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 52,
              height: 52,
              borderRadius: 12,
              background: 'var(--bg-sidebar-chip)',
              border: '1px solid var(--accent-gold)',
              color: 'var(--accent-gold)',
              fontSize: 20,
              fontWeight: 800,
              letterSpacing: 1,
              marginBottom: 16
            }}
          >
            QC
          </div>
          <h1
            style={{
              fontSize: 22,
              fontWeight: 800,
              color: 'var(--text-inverse)',
              letterSpacing: '-0.02em'
            }}
          >
            QuickCut Admin
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-sidebar-muted)', marginTop: 4 }}>
            Platform Governance & Master Security Console
          </p>
        </div>

        <div
          style={{
            display: 'flex',
            background: 'var(--bg-sidebar)',
            borderRadius: 8,
            padding: 3,
            marginBottom: 22,
            border: '1px solid var(--border-sidebar)'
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
              padding: '8px 12px',
              borderRadius: 6,
              fontSize: 12.5,
              fontWeight: 700,
              background: !isSignUp ? 'var(--bg-sidebar-chip)' : 'transparent',
              color: !isSignUp ? 'var(--text-inverse)' : 'var(--text-sidebar-muted)',
              border: !isSignUp ? '1px solid var(--border-dark)' : '1px solid transparent'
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
              padding: '8px 12px',
              borderRadius: 6,
              fontSize: 12.5,
              fontWeight: 700,
              background: isSignUp ? 'var(--bg-sidebar-chip)' : 'transparent',
              color: isSignUp ? 'var(--text-inverse)' : 'var(--text-sidebar-muted)',
              border: isSignUp ? '1px solid var(--border-dark)' : '1px solid transparent'
            }}
          >
            Create Account
          </button>
        </div>

        {errorMessage && (
          <div
            style={{
              background: 'var(--accent-rose-bg)',
              border: '1px solid var(--accent-rose-border)',
              borderRadius: 8,
              padding: '12px 14px',
              color: 'var(--accent-rose-text)',
              fontSize: 13,
              lineHeight: 1.45,
              marginBottom: 18,
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10
            }}
          >
            <span style={{ color: 'var(--accent-rose)', fontWeight: 800, fontSize: 14 }}>•</span>
            <div>{errorMessage}</div>
          </div>
        )}

        {successMessage && (
          <div
            style={{
              background: 'var(--accent-green-bg)',
              border: '1px solid var(--accent-green-border)',
              borderRadius: 8,
              padding: '12px 14px',
              color: 'var(--accent-green-text)',
              fontSize: 13,
              lineHeight: 1.45,
              marginBottom: 18,
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10
            }}
          >
            <span style={{ color: 'var(--accent-green)', fontWeight: 800, fontSize: 14 }}>✓</span>
            <div>{successMessage}</div>
          </div>
        )}

        <AdminAuthForm
          isSignUp={isSignUp}
          fullName={fullName}
          onChangeFullName={setFullName}
          phone={phone}
          onChangePhone={setPhone}
          email={email}
          onChangeEmail={setEmail}
          password={password}
          onChangePassword={setPassword}
          adminScope={adminScope}
          onChangeAdminScope={setAdminScope}
          authorizerEmail={authorizerEmail}
          onChangeAuthorizerEmail={setAuthorizerEmail}
          authorizerPassword={authorizerPassword}
          onChangeAuthorizerPassword={setAuthorizerPassword}
          onFillDevAuthorizer={fillDevAuthorizer}
          twoFactorCode={twoFactorCode}
          onChangeTwoFactorCode={setTwoFactorCode}
          loading={loading}
          onSubmit={handleAuth}
        />

        {import.meta.env.DEV ? (
          <div
            style={{
              marginTop: 22,
              paddingTop: 18,
              borderTop: '1px solid var(--border-sidebar)',
              textAlign: 'center'
            }}
          >
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleQuickTestLogin()}
              style={{
                background: 'transparent',
                border: '1px solid var(--border-dark)',
                color: 'var(--accent-gold)',
                padding: '8px 16px',
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 700
              }}
            >
              Quick Test Login (admin@quickcut.com)
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
