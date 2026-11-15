import React, { useState } from 'react';
import { getSupabaseClient } from '@quickcut/shared';
import { THEME } from '../theme';
import {
  IconMail,
  IconLock,
  IconUser,
  IconPhone,
  IconEye,
  IconEyeOff,
  IconAlertCircle,
  IconCheckCircle,
  IconClose
} from '../components/Icons';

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

  // Status & feedback
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Forgot password modal
  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [resetMessage, setResetMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const supabase = getSupabaseClient();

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

    setLoading(true);
    try {
      if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password: cleanPassword,
          options: {
            data: {
              full_name: fullName.trim(),
              phone: phone.trim() || null,
              role: 'owner'
            }
          }
        });

        if (error) throw error;
        if (data.user) {
          setSuccessMessage('Account created successfully! Signing in...');
          setTimeout(() => {
            onAuthSuccess();
          }, 600);
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: cleanPassword
        });

        if (error) throw error;
        if (data.user) {
          onAuthSuccess();
        }
      }
    } catch (err: unknown) {
      let msg = err instanceof Error ? err.message : 'Authentication failed';
      if (msg.includes('Database error querying schema')) {
        msg = 'Database schema error: auth.users has NULL token columns. Please execute supabase/fix_auth_schema.sql in your Supabase SQL Editor.';
      }
      setErrorMessage(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetMessage(null);
    if (!resetEmail.trim()) {
      setResetMessage({ type: 'error', text: 'Please enter your registered email address.' });
      return;
    }

    setResetLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(resetEmail.trim(), {
        redirectTo: window.location.origin
      });
      if (error) throw error;
      setResetMessage({
        type: 'success',
        text: 'A password reset link has been dispatched to your email address.'
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to send reset email';
      setResetMessage({ type: 'error', text: msg });
    } finally {
      setResetLoading(false);
    }
  };

  const fillSeedOwner = () => {
    setEmail('owner.alex@quickcut.com');
    setPassword('Password123!');
    setIsSignUp(false);
    setErrorMessage(null);
    setSuccessMessage(null);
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
        {/* Brand Header */}
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <div
            style={{
              width: 54,
              height: 54,
              borderRadius: THEME.radii.lg,
              background: `linear-gradient(135deg, ${THEME.colors.brandGold} 0%, #B89758 100%)`,
              color: THEME.colors.brandEspresso,
              fontSize: 22,
              fontWeight: 900,
              letterSpacing: '-0.03em',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 14,
              boxShadow: '0 8px 16px -4px rgba(200, 169, 110, 0.35)'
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

        {/* Auth Card */}
        <div
          style={{
            backgroundColor: THEME.colors.card,
            border: `1px solid ${THEME.colors.border}`,
            borderRadius: THEME.radii.xl,
            padding: '32px',
            boxShadow: THEME.shadows.card
          }}
        >
          {/* Sign In / Sign Up Segmented Control */}
          <div
            style={{
              display: 'flex',
              backgroundColor: '#F4F2EE',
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
                backgroundColor: !isSignUp ? '#FFFFFF' : 'transparent',
                color: !isSignUp ? THEME.colors.brandEspresso : THEME.colors.textSecondary,
                boxShadow: !isSignUp ? '0 1px 3px rgba(0,0,0,0.06)' : 'none',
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
                backgroundColor: isSignUp ? '#FFFFFF' : 'transparent',
                color: isSignUp ? THEME.colors.brandEspresso : THEME.colors.textSecondary,
                boxShadow: isSignUp ? '0 1px 3px rgba(0,0,0,0.06)' : 'none',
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
            <p
              style={{
                fontSize: 13,
                color: THEME.colors.textSecondary,
                margin: 0
              }}
            >
              {isSignUp
                ? 'Register to manage your barbershop, live queues, and staff.'
                : 'Sign in to access your dashboard, barbers, and queue flow.'}
            </p>
          </div>

          {/* Styled Alerts */}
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
              <IconAlertCircle size={18} color={THEME.colors.status.error} style={{ flexShrink: 0, marginTop: 1 }} />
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
              <IconCheckCircle size={18} color={THEME.colors.status.success} style={{ flexShrink: 0 }} />
              <div>{successMessage}</div>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleAuth} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {isSignUp && (
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 12,
                    fontWeight: 600,
                    color: THEME.colors.textPrimary,
                    marginBottom: 6
                  }}
                >
                  Full Name
                </label>
                <div style={{ position: 'relative' }}>
                  <span
                    style={{
                      position: 'absolute',
                      left: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: THEME.colors.textMuted,
                      display: 'flex',
                      alignItems: 'center',
                      pointerEvents: 'none'
                    }}
                  >
                    <IconUser size={16} />
                  </span>
                  <input
                    type="text"
                    placeholder="e.g. Alex Miller"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    style={{
                      width: '100%',
                      paddingLeft: 38,
                      boxSizing: 'border-box'
                    }}
                    required
                  />
                </div>
              </div>
            )}

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 12,
                  fontWeight: 600,
                  color: THEME.colors.textPrimary,
                  marginBottom: 6
                }}
              >
                Email Address
              </label>
              <div style={{ position: 'relative' }}>
                <span
                  style={{
                    position: 'absolute',
                    left: 12,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: THEME.colors.textMuted,
                    display: 'flex',
                    alignItems: 'center',
                    pointerEvents: 'none'
                  }}
                >
                  <IconMail size={16} />
                </span>
                <input
                  type="email"
                  placeholder="owner@quickcut.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  style={{
                    width: '100%',
                    paddingLeft: 38,
                    boxSizing: 'border-box'
                  }}
                  required
                />
              </div>
            </div>

            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 6
                }}
              >
                <label
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: THEME.colors.textPrimary
                  }}
                >
                  Password
                </label>
                {!isSignUp && (
                  <button
                    type="button"
                    onClick={() => {
                      setForgotPasswordOpen(true);
                      setResetEmail(email || '');
                      setResetMessage(null);
                    }}
                    style={{
                      background: 'none',
                      padding: 0,
                      fontSize: 12,
                      fontWeight: 600,
                      color: THEME.colors.brandGoldHover,
                      textDecoration: 'none'
                    }}
                  >
                    Forgot Password?
                  </button>
                )}
              </div>
              <div style={{ position: 'relative' }}>
                <span
                  style={{
                    position: 'absolute',
                    left: 12,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: THEME.colors.textMuted,
                    display: 'flex',
                    alignItems: 'center',
                    pointerEvents: 'none'
                  }}
                >
                  <IconLock size={16} />
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  style={{
                    width: '100%',
                    paddingLeft: 38,
                    paddingRight: 40,
                    boxSizing: 'border-box'
                  }}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  style={{
                    position: 'absolute',
                    right: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    color: THEME.colors.textMuted,
                    display: 'flex',
                    alignItems: 'center',
                    padding: 4
                  }}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <IconEyeOff size={16} /> : <IconEye size={16} />}
                </button>
              </div>
            </div>

            {isSignUp && (
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 12,
                    fontWeight: 600,
                    color: THEME.colors.textPrimary,
                    marginBottom: 6
                  }}
                >
                  Phone Number (Optional)
                </label>
                <div style={{ position: 'relative' }}>
                  <span
                    style={{
                      position: 'absolute',
                      left: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: THEME.colors.textMuted,
                      display: 'flex',
                      alignItems: 'center',
                      pointerEvents: 'none'
                    }}
                  >
                    <IconPhone size={16} />
                  </span>
                  <input
                    type="tel"
                    placeholder="+91 98765 43210"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    style={{
                      width: '100%',
                      paddingLeft: 38,
                      boxSizing: 'border-box'
                    }}
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              style={{
                backgroundColor: THEME.colors.brandGold,
                color: THEME.colors.brandEspresso,
                padding: '12px 18px',
                borderRadius: THEME.radii.md,
                fontWeight: 700,
                fontSize: 14,
                marginTop: 6,
                boxShadow: '0 2px 4px rgba(200, 169, 110, 0.25)',
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                gap: 8
              }}
            >
              {loading ? (
                <span>Authenticating...</span>
              ) : isSignUp ? (
                <span>Register & Open Dashboard</span>
              ) : (
                <span>Sign In to Dashboard</span>
              )}
            </button>
          </form>
        </div>

        {/* Development Seed Account Pill */}
        {import.meta.env.DEV && (
          <div style={{ marginTop: 24, textAlign: 'center' }}>
            <p
              style={{
                fontSize: 12,
                color: THEME.colors.textMuted,
                marginBottom: 8
              }}
            >
              Development Quick-Fill:
            </p>
            <button
              type="button"
              onClick={fillSeedOwner}
              style={{
                backgroundColor: '#FFFFFF',
                border: `1px solid ${THEME.colors.border}`,
                color: THEME.colors.textSecondary,
                padding: '7px 14px',
                borderRadius: THEME.radii.full,
                fontSize: 12,
                fontWeight: 600,
                boxShadow: THEME.shadows.card
              }}
            >
              Alex Miller (Crown & Blade Owner)
            </button>
          </div>
        )}
      </div>

      {/* Forgot Password Modal */}
      {forgotPasswordOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: 440 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 16
              }}
            >
              <h3 style={{ fontSize: 18, fontWeight: 700, margin: 0, color: THEME.colors.textPrimary }}>
                Reset Your Password
              </h3>
              <button
                type="button"
                onClick={() => setForgotPasswordOpen(false)}
                style={{
                  background: 'none',
                  color: THEME.colors.textMuted,
                  padding: 4,
                  display: 'flex'
                }}
              >
                <IconClose size={18} />
              </button>
            </div>

            <p style={{ fontSize: 13, color: THEME.colors.textSecondary, margin: '0 0 16px 0', lineHeight: 1.5 }}>
              Enter your registered owner email address and we will send you a password reset link.
            </p>

            {resetMessage && (
              <div
                style={{
                  backgroundColor:
                    resetMessage.type === 'success'
                      ? THEME.colors.status.successBg
                      : THEME.colors.status.errorBg,
                  border: `1px solid ${
                    resetMessage.type === 'success'
                      ? THEME.colors.status.successBorder
                      : THEME.colors.status.errorBorder
                  }`,
                  color:
                    resetMessage.type === 'success'
                      ? THEME.colors.status.success
                      : THEME.colors.status.error,
                  padding: '10px 14px',
                  borderRadius: THEME.radii.md,
                  fontSize: 13,
                  marginBottom: 16,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8
                }}
              >
                {resetMessage.type === 'success' ? <IconCheckCircle size={16} /> : <IconAlertCircle size={16} />}
                <span>{resetMessage.text}</span>
              </div>
            )}

            <form onSubmit={handleForgotPassword}>
              <div style={{ marginBottom: 18 }}>
                <label
                  style={{
                    display: 'block',
                    fontSize: 12,
                    fontWeight: 600,
                    color: THEME.colors.textPrimary,
                    marginBottom: 6
                  }}
                >
                  Email Address
                </label>
                <input
                  type="email"
                  placeholder="owner@quickcut.com"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  style={{ width: '100%', boxSizing: 'border-box' }}
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setForgotPasswordOpen(false)}
                  style={{
                    backgroundColor: '#FFFFFF',
                    border: `1px solid ${THEME.colors.border}`,
                    color: THEME.colors.textSecondary,
                    padding: '8px 16px',
                    borderRadius: THEME.radii.md,
                    fontSize: 13,
                    fontWeight: 600
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resetLoading}
                  style={{
                    backgroundColor: THEME.colors.brandGold,
                    color: THEME.colors.brandEspresso,
                    padding: '8px 18px',
                    borderRadius: THEME.radii.md,
                    fontSize: 13,
                    fontWeight: 700
                  }}
                >
                  {resetLoading ? 'Sending...' : 'Send Reset Link'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
