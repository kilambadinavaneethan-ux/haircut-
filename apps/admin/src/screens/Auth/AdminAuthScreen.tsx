import React, { useRef, useState } from 'react';
import {
  type AdminProvisionScope,
  getAdminProvisionScopeLabel,
  isValidAdminProvisionScope,
  mapSupabaseAuthError,
  normalizeIndianMobile,
  type Profile,
  translate,
  validateAdminAuthSignUp,
  validateConfirmPassword,
  validateEmail,
  validateFullName,
  validateMobileNumber,
  validatePassword
} from '@quickcut/shared';
import type { User } from '@supabase/supabase-js';
import { signInWebAdmin, signUpWebAdmin } from '../../services/adminWebAuthService';
import { AdminAuthForm, type AdminWebAuthField } from './AdminAuthForm';

interface AdminAuthScreenProps {
  onLoginSuccess: (user: User, profile: Profile) => void;
}

export function AdminAuthScreen({ onLoginSuccess }: AdminAuthScreenProps) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [adminScope, setAdminScope] = useState<AdminProvisionScope | null>(null);
  const [authorizerEmail, setAuthorizerEmail] = useState('');
  const [authorizerPassword, setAuthorizerPassword] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<AdminWebAuthField, string>>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const submitLockRef = useRef(false);
  const fullNameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmPasswordRef = useRef<HTMLInputElement>(null);
  const authorizerEmailRef = useRef<HTMLInputElement>(null);
  const authorizerPasswordRef = useRef<HTMLInputElement>(null);

  const fieldRefs: Partial<Record<AdminWebAuthField, React.RefObject<HTMLInputElement | null>>> = {
    fullName: fullNameRef,
    phone: phoneRef,
    email: emailRef,
    password: passwordRef,
    confirmPassword: confirmPasswordRef,
    authorizerEmail: authorizerEmailRef,
    authorizerPassword: authorizerPasswordRef
  };

  const focusField = (field: AdminWebAuthField | null) => {
    if (!field) return;
    const el = fieldRefs[field]?.current;
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus();
    }
  };

  const updateError = (field: AdminWebAuthField, msg: string | null) => {
    setFieldErrors(prev => {
      if (!prev[field] && !msg) return prev;
      const next = { ...prev };
      if (msg) next[field] = msg;
      else delete next[field];
      return next;
    });
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || loading) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    setHasAttemptedSubmit(true);

    if (!isSignUp) {
      const nextErrors: Partial<Record<AdminWebAuthField, string>> = {};
      const emailErr = validateEmail(email);
      if (emailErr) nextErrors.email = emailErr;
      if (!password) nextErrors.password = translate('validation.password_required', 'en');
      setFieldErrors(nextErrors);
      if (Object.keys(nextErrors).length > 0) {
        focusField(nextErrors.email ? 'email' : 'password');
        return;
      }
    } else {
      const validation = validateAdminAuthSignUp({
        fullName,
        phone,
        email,
        password,
        confirmPassword,
        scope: adminScope,
        authorizerEmail,
        authorizerPassword
      });
      setFieldErrors(validation.errors as Partial<Record<AdminWebAuthField, string>>);
      if (!validation.valid || !isValidAdminProvisionScope(adminScope)) {
        focusField((validation.firstErrorField as AdminWebAuthField) ?? null);
        return;
      }
    }

    submitLockRef.current = true;
    setLoading(true);
    try {
      if (isSignUp) {
        const normalizedPhone = phone.trim() ? normalizeIndianMobile(phone) : null;
        const result = await signUpWebAdmin({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          phone: normalizedPhone,
          scope: adminScope,
          authorizerEmail: authorizerEmail.trim(),
          authorizerPassword
        });

        const scopeLabel = getAdminProvisionScopeLabel(result.assignedScope);

        if (result.user && result.profile) {
          onLoginSuccess(result.user, result.profile);
          return;
        }

        setIsSignUp(false);
        setFieldErrors({});
        setHasAttemptedSubmit(false);
        setSuccessMessage(
          result.pendingEmailConfirmation
            ? `${scopeLabel} account created successfully! Confirm your email link, then sign in below.`
            : `${scopeLabel} account created successfully. Please sign in below.`
        );
      } else {
        const result = await signInWebAdmin(email, password);
        onLoginSuccess(result.user, result.profile);
      }
    } catch (err: unknown) {
      setErrorMessage(mapSupabaseAuthError(err, { context: isSignUp ? 'signup' : 'signin' }));
    } finally {
      submitLockRef.current = false;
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
            <img
              src="/trimly-logo-transparent.png"
              alt="Trimly Admin"
              style={{ width: 38, height: 38, objectFit: 'contain' }}
            />
          </div>
          <h1
            style={{
              fontSize: 22,
              fontWeight: 800,
              color: 'var(--text-inverse)',
              letterSpacing: '-0.02em'
            }}
          >
            <img
              src="/trimly-logo-transparent.png"
              alt="Trimly Admin"
              style={{ width: 38, height: 38, objectFit: 'contain' }}
            />rimly Admin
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
              setFieldErrors({});
              setHasAttemptedSubmit(false);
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
              setFieldErrors({});
              setHasAttemptedSubmit(false);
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
          onChangeFullName={val => {
            setFullName(val);
            if (hasAttemptedSubmit || fieldErrors.fullName) {
              updateError('fullName', validateFullName(val));
            }
          }}
          phone={phone}
          onChangePhone={val => {
            setPhone(val);
            if (hasAttemptedSubmit || fieldErrors.phone) {
              updateError('phone', validateMobileNumber(val, { required: false }));
            }
          }}
          email={email}
          onChangeEmail={val => {
            setEmail(val);
            if (hasAttemptedSubmit || fieldErrors.email) {
              updateError('email', validateEmail(val));
            }
          }}
          password={password}
          onChangePassword={val => {
            setPassword(val);
            if (hasAttemptedSubmit || fieldErrors.password) {
              updateError(
                'password',
                isSignUp
                  ? validatePassword(val)
                  : !val
                    ? translate('validation.password_required', 'en')
                    : null
              );
            }
            if (isSignUp && (hasAttemptedSubmit || fieldErrors.confirmPassword)) {
              updateError('confirmPassword', validateConfirmPassword(val, confirmPassword));
            }
          }}
          confirmPassword={confirmPassword}
          onChangeConfirmPassword={val => {
            setConfirmPassword(val);
            if (hasAttemptedSubmit || fieldErrors.confirmPassword) {
              updateError('confirmPassword', validateConfirmPassword(password, val));
            }
          }}
          adminScope={adminScope}
          onChangeAdminScope={scope => {
            setAdminScope(scope);
            updateError('scope', scope ? null : 'Please select an administrator role.');
          }}
          authorizerEmail={authorizerEmail}
          onChangeAuthorizerEmail={val => {
            setAuthorizerEmail(val);
            if (hasAttemptedSubmit || fieldErrors.authorizerEmail) {
              updateError('authorizerEmail', validateEmail(val));
            }
          }}
          authorizerPassword={authorizerPassword}
          onChangeAuthorizerPassword={val => {
            setAuthorizerPassword(val);
            if (hasAttemptedSubmit || fieldErrors.authorizerPassword) {
              updateError(
                'authorizerPassword',
                !val ? translate('validation.password_required', 'en') : null
              );
            }
          }}
          onFillDevAuthorizer={() => {
            fillDevAuthorizer();
            updateError('authorizerEmail', null);
            updateError('authorizerPassword', null);
          }}
          twoFactorCode={twoFactorCode}
          onChangeTwoFactorCode={setTwoFactorCode}
          fieldErrors={fieldErrors}
          fieldRefs={fieldRefs}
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
