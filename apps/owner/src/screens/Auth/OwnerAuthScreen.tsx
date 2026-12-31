import { ownerGoogle } from '../../services/googleOwner';
import React, { useRef, useState } from 'react';
import {
  mapSupabaseAuthError,
  translate,
  validateConfirmPassword,
  validateEmail,
  validateFullName,
  validateMobileNumber,
  validateOwnerAccountStep,
  validatePassword,
  validateTermsAccepted
} from '@quickcut/shared';
import { THEME } from '../../theme';
import { signInOwnerWithPassword, signUpOwnerAccount } from '../../services/ownerWebAuthService';
import { ForgotPasswordModal } from './ForgotPasswordModal';
import { OwnerAuthFormFields, OwnerWebAuthField } from './OwnerAuthFormFields';
import { IconAlertCircle, IconCheckCircle } from '../../components/Icons';

interface OwnerAuthScreenProps {
  onAuthSuccess: () => void;
}

export function OwnerAuthScreen({ onAuthSuccess }: OwnerAuthScreenProps) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<OwnerWebAuthField, string>>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(
    new URLSearchParams(window.location.search).get('google') === 'failed'
      ? 'Google sign-in did not complete. Use the Google email linked to an active salon owner account.'
      : null
  );
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false);

  const submitLockRef = useRef(false);
  const fullNameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmPasswordRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const termsRef = useRef<HTMLInputElement>(null);

  const fieldRefs = {
    fullName: fullNameRef,
    email: emailRef,
    password: passwordRef,
    confirmPassword: confirmPasswordRef,
    phone: phoneRef,
    terms: termsRef
  };

  const focusField = (field: OwnerWebAuthField | null) => {
    if (!field) return;
    const el = fieldRefs[field]?.current;
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus();
    }
  };

  const updateSingleError = (field: OwnerWebAuthField, errMsg: string | null) => {
    setFieldErrors(prev => {
      if (!prev[field] && !errMsg) return prev;
      const next = { ...prev };
      if (errMsg) next[field] = errMsg;
      else delete next[field];
      return next;
    });
  };

  const executeOwnerSignIn = async (cleanEmail: string, rawPassword: string) => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setErrorMessage(null);
    setSuccessMessage(null);
    setLoading(true);
    try {
      const signedIn = await signInOwnerWithPassword(cleanEmail, rawPassword);
      if (signedIn) {
        onAuthSuccess();
      }
    } catch (err: unknown) {
      setErrorMessage(mapSupabaseAuthError(err, { context: 'signin' }));
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || loading) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    setHasAttemptedSubmit(true);

    if (!isSignUp) {
      // Password managers can fill an input without firing React's change handler.
      const loginEmail = (emailRef.current?.value ?? email).trim();
      const loginPassword = passwordRef.current?.value ?? password;
      const nextErrors: Partial<Record<OwnerWebAuthField, string>> = {};
      const emailErr = validateEmail(loginEmail);
      if (emailErr) nextErrors.email = emailErr;
      if (!loginPassword) nextErrors.password = translate('validation.password_required', 'en');
      setFieldErrors(nextErrors);
      if (Object.keys(nextErrors).length > 0) {
        focusField(nextErrors.email ? 'email' : 'password');
        return;
      }
      await executeOwnerSignIn(loginEmail, loginPassword);
      return;
    }

    const validation = validateOwnerAccountStep({
      fullName,
      phone,
      email,
      password,
      confirmPassword,
      termsAccepted,
      requireTerms: true,
      requirePhone: false
    });
    setFieldErrors(validation.errors as Partial<Record<OwnerWebAuthField, string>>);
    if (!validation.valid) {
      focusField((validation.firstErrorField as OwnerWebAuthField) ?? null);
      return;
    }

    submitLockRef.current = true;
    setLoading(true);
    try {
      const result = await signUpOwnerAccount({
        email: email.trim(),
        password,
        fullName: fullName.trim(),
        phone: phone.trim() || null
      });

      if (result.alreadyExists) {
        setErrorMessage(
          'Unable to complete registration. If you already have an account, try signing in or resetting your password.'
        );
        return;
      }

      if (result.needsEmailConfirmation) {
        setIsSignUp(false);
        setFieldErrors({});
        setHasAttemptedSubmit(false);
        setSuccessMessage(
          'Account created! Please check your email inbox to confirm your address before signing in.'
        );
        return;
      }

      if (result.signedIn) {
        setSuccessMessage('Account created successfully! Opening dashboard...');
        setTimeout(() => {
          onAuthSuccess();
        }, 500);
      }
    } catch (err: unknown) {
      setErrorMessage(mapSupabaseAuthError(err, { context: 'signup' }));
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  };

  const stagingFile = useRef<HTMLInputElement>(null);
  const canImportOwner =
    import.meta.env.DEV &&
    !isSignUp &&
    ['localhost', '127.0.0.1'].includes(window.location.hostname) &&
    import.meta.env.VITE_SUPABASE_URL === 'https://xqkpasezsdcjezwojpbc.supabase.co';

  const fillStagingOwner = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!canImportOwner || !file || loading) return;
    const stagingEmail = 'owner.primary@staging.trimly.test';
    try {
      if (file.size > 2_000_000) throw new Error();
      const data = JSON.parse(await file.text());
      if (data?.stagingProjectRef !== 'xqkpasezsdcjezwojpbc' || !Array.isArray(data.accounts))
        throw new Error();
      const owner = data.accounts.find(
        (a: { role?: string; email?: string }) => a?.role === 'owner' && a.email === stagingEmail
      );
      if (typeof owner?.password !== 'string' || !owner.password || !input.isConnected)
        throw new Error();
      setShowPassword(false);
      setEmail(stagingEmail);
      setPassword(owner.password);
    } catch {
      setSuccessMessage(null);
      setErrorMessage(
        'Could not find the primary staging owner in this file. Check the file or enter your details manually.'
      );
      return;
    }
    setFieldErrors({});
    setErrorMessage(null);
    setSuccessMessage(null);
    setHasAttemptedSubmit(false);
    focusField('password');
  };

  return (
    <div
      className="portal-auth"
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
              width: 58,
              height: 58,
              borderRadius: THEME.radii.lg,
              background: '#381B15',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 14
            }}
          >
            <img
              src="/trimly-logo-transparent.png"
              alt="Trimmly Owner"
              style={{ width: 42, height: 42, objectFit: 'contain' }}
            />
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
            Trimmly Owner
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
          className="auth-panel"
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
                setFieldErrors({});
                setHasAttemptedSubmit(false);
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
                setFieldErrors({});
                setHasAttemptedSubmit(false);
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

          {!isSignUp && (
            <button
              type="button"
              disabled={loading}
              onClick={async () => {
                if (submitLockRef.current) return;
                submitLockRef.current = true;
                setLoading(true);
                setErrorMessage(null);
                try {
                  await ownerGoogle().start();
                } catch {
                  submitLockRef.current = false;
                  setLoading(false);
                  setErrorMessage(
                    'Could not start Google sign-in. Try again or use your password.'
                  );
                }
              }}
              style={{
                width: '100%',
                background: THEME.colors.card,
                border: '1px solid ' + THEME.colors.brandGold,
                borderRadius: THEME.radii.full,
                padding: '13px',
                fontWeight: 700,
                color: THEME.colors.textPrimary,
                cursor: loading ? 'wait' : 'pointer',
                marginBottom: 16
              }}
            >
              Continue with Google
            </button>
          )}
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
            onChangeFullName={val => {
              setFullName(val);
              if (hasAttemptedSubmit || fieldErrors.fullName) {
                updateSingleError('fullName', validateFullName(val));
              }
            }}
            email={email}
            onChangeEmail={val => {
              setEmail(val);
              if (hasAttemptedSubmit || fieldErrors.email) {
                updateSingleError('email', validateEmail(val));
              }
            }}
            password={password}
            onChangePassword={val => {
              setPassword(val);
              if (hasAttemptedSubmit || fieldErrors.password) {
                updateSingleError(
                  'password',
                  isSignUp
                    ? validatePassword(val)
                    : !val
                      ? translate('validation.password_required', 'en')
                      : null
                );
              }
              if (isSignUp && (hasAttemptedSubmit || fieldErrors.confirmPassword)) {
                updateSingleError('confirmPassword', validateConfirmPassword(val, confirmPassword));
              }
            }}
            confirmPassword={confirmPassword}
            onChangeConfirmPassword={val => {
              setConfirmPassword(val);
              if (hasAttemptedSubmit || fieldErrors.confirmPassword) {
                updateSingleError('confirmPassword', validateConfirmPassword(password, val));
              }
            }}
            showPassword={showPassword}
            onToggleShowPassword={() => setShowPassword(!showPassword)}
            phone={phone}
            onChangePhone={val => {
              setPhone(val);
              if (hasAttemptedSubmit || fieldErrors.phone) {
                updateSingleError('phone', validateMobileNumber(val, { required: false }));
              }
            }}
            termsAccepted={termsAccepted}
            onToggleTerms={checked => {
              setTermsAccepted(checked);
              if (hasAttemptedSubmit || fieldErrors.terms) {
                updateSingleError('terms', validateTermsAccepted(checked, true));
              }
            }}
            fieldErrors={fieldErrors}
            fieldRefs={fieldRefs}
            loading={loading}
            onOpenForgotPassword={() => setForgotPasswordOpen(true)}
            onSubmit={handleAuth}
          />
        </div>

        {canImportOwner && (
          <div style={{ marginTop: 24, textAlign: 'center' }}>
            <p style={{ fontSize: 12, color: THEME.colors.textMuted, marginBottom: 8 }}>
              Choose staging-test-credentials.local.json from your project folder to fill both
              fields locally. The file stays on this device.
            </p>
            <input
              hidden
              type="file"
              accept=".json"
              ref={stagingFile}
              onChange={fillStagingOwner}
            />
            <button
              type="button"
              onClick={() => stagingFile.current?.click()}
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
              Fill staging email and password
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
