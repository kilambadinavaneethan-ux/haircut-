import { ownerGoogle } from '../../services/googleOwner';
import React, { useRef, useState } from 'react';
import { mapSupabaseAuthError, translate, validateEmail } from '@quickcut/shared';
import { THEME } from '../../theme';
import { signInOwnerWithPassword } from '../../services/ownerWebAuthService';
import { ForgotPasswordModal } from './ForgotPasswordModal';
import { OwnerAuthFormFields, OwnerWebAuthField } from './OwnerAuthFormFields';
import { IconAlertCircle } from '../../components/Icons';

interface OwnerAuthScreenProps {
  onAuthSuccess: () => void;
}

export function OwnerAuthScreen({ onAuthSuccess }: OwnerAuthScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<OwnerWebAuthField, string>>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(
    new URLSearchParams(window.location.search).get('google') === 'failed'
      ? 'Google sign-in did not complete. Use the Google email linked to an active salon owner account.'
      : null
  );
  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false);

  const submitLockRef = useRef(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const fieldRefs = {
    email: emailRef,
    password: passwordRef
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
    setHasAttemptedSubmit(true);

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
  };

  const stagingFile = useRef<HTMLInputElement>(null);
  const canImportOwner =
    import.meta.env.DEV &&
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
      setErrorMessage(
        'Could not find the primary staging owner in this file. Check the file or enter your details manually.'
      );
      return;
    }
    setFieldErrors({});
    setErrorMessage(null);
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
            {import.meta.env.VITE_SUPABASE_URL === 'https://xqkpasezsdcjezwojpbc.supabase.co'
              ? 'Staging · Use test accounts only'
              : 'Barbershop & Live Queue Management Portal'}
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
          <div style={{ marginBottom: 20 }}>
            <h2
              style={{
                fontSize: 18,
                fontWeight: 700,
                color: THEME.colors.textPrimary,
                margin: '0 0 4px 0'
              }}
            >
              Welcome back
            </h2>
            <p style={{ fontSize: 13, color: THEME.colors.textSecondary, margin: 0 }}>
              Sign in to access your dashboard, barbers, and queue flow.
            </p>
          </div>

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
                setErrorMessage('Could not start Google sign-in. Try again or use your password.');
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

          <OwnerAuthFormFields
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
                  !val ? translate('validation.password_required', 'en') : null
                );
              }
            }}
            showPassword={showPassword}
            onToggleShowPassword={() => setShowPassword(!showPassword)}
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
