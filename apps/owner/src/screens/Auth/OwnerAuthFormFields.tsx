import React, { RefObject } from 'react';
import { translate, UI_ERROR_COLORS } from '@quickcut/shared';
import { THEME } from '../../theme';
import {
  getWebInputErrorStyle,
  WebFieldError,
  WebValidationSummary
} from '../../components/WebValidationUI';
import {
  IconEye,
  IconEyeOff,
  IconLock,
  IconMail,
  IconPhone,
  IconUser
} from '../../components/Icons';

export type OwnerWebAuthField =
  'fullName' | 'email' | 'password' | 'confirmPassword' | 'phone' | 'terms';

interface OwnerAuthFormFieldsProps {
  isSignUp: boolean;
  fullName: string;
  onChangeFullName: (value: string) => void;
  email: string;
  onChangeEmail: (value: string) => void;
  password: string;
  onChangePassword: (value: string) => void;
  confirmPassword: string;
  onChangeConfirmPassword: (value: string) => void;
  showPassword: boolean;
  onToggleShowPassword: () => void;
  phone: string;
  onChangePhone: (value: string) => void;
  termsAccepted: boolean;
  onToggleTerms: (checked: boolean) => void;
  fieldErrors: Partial<Record<OwnerWebAuthField, string>>;
  fieldRefs: Partial<Record<OwnerWebAuthField, RefObject<HTMLInputElement | null>>>;
  loading: boolean;
  onOpenForgotPassword: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function OwnerAuthFormFields({
  isSignUp,
  fullName,
  onChangeFullName,
  email,
  onChangeEmail,
  password,
  onChangePassword,
  confirmPassword,
  onChangeConfirmPassword,
  showPassword,
  onToggleShowPassword,
  phone,
  onChangePhone,
  termsAccepted,
  onToggleTerms,
  fieldErrors,
  fieldRefs,
  loading,
  onOpenForgotPassword,
  onSubmit
}: OwnerAuthFormFieldsProps) {
  const errorCount = Object.values(fieldErrors).filter(Boolean).length;

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
    >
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
            Full Name *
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
              ref={fieldRefs.fullName}
              type="text"
              placeholder="e.g. Alex Miller"
              value={fullName}
              onChange={e => onChangeFullName(e.target.value)}
              style={{
                width: '100%',
                paddingLeft: 38,
                boxSizing: 'border-box',
                ...getWebInputErrorStyle(Boolean(fieldErrors.fullName))
              }}
            />
          </div>
          <WebFieldError message={fieldErrors.fullName} />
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
          Email Address *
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
            ref={fieldRefs.email}
            name="email"
            autoComplete={isSignUp ? 'email' : 'username'}
            type="email"
            placeholder="owner@example.com"
            value={email}
            onChange={e => onChangeEmail(e.target.value)}
            style={{
              width: '100%',
              paddingLeft: 38,
              boxSizing: 'border-box',
              ...getWebInputErrorStyle(Boolean(fieldErrors.email))
            }}
          />
        </div>
        <WebFieldError message={fieldErrors.email} />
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
          <label style={{ fontSize: 12, fontWeight: 600, color: THEME.colors.textPrimary }}>
            Password *
          </label>
          {!isSignUp && (
            <button
              type="button"
              onClick={onOpenForgotPassword}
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
            ref={fieldRefs.password}
            type={showPassword ? 'text' : 'password'}
            name="password"
            autoComplete={isSignUp ? 'new-password' : 'current-password'}
            placeholder={isSignUp ? 'Create a password' : 'Enter your password'}
            value={password}
            onChange={e => onChangePassword(e.target.value)}
            style={{
              width: '100%',
              paddingLeft: 38,
              paddingRight: 40,
              boxSizing: 'border-box',
              ...getWebInputErrorStyle(Boolean(fieldErrors.password))
            }}
          />
          <button
            type="button"
            onClick={onToggleShowPassword}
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
        {isSignUp && !fieldErrors.password && (
          <div style={{ fontSize: 11.5, color: THEME.colors.textMuted, marginTop: 4 }}>
            {translate('validation.password_policy', 'en')}
          </div>
        )}
        <WebFieldError message={fieldErrors.password} />
      </div>

      {isSignUp && (
        <>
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
              Confirm Password *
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
                <IconLock size={16} />
              </span>
              <input
                ref={fieldRefs.confirmPassword}
                autoComplete="new-password"
                type={showPassword ? 'text' : 'password'}
                placeholder="Re-enter password"
                value={confirmPassword}
                onChange={e => onChangeConfirmPassword(e.target.value)}
                style={{
                  width: '100%',
                  paddingLeft: 38,
                  boxSizing: 'border-box',
                  ...getWebInputErrorStyle(Boolean(fieldErrors.confirmPassword))
                }}
              />
            </div>
            <WebFieldError message={fieldErrors.confirmPassword} />
          </div>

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
                ref={fieldRefs.phone}
                type="tel"
                placeholder="+91 98765 43210"
                value={phone}
                onChange={e => onChangePhone(e.target.value)}
                style={{
                  width: '100%',
                  paddingLeft: 38,
                  boxSizing: 'border-box',
                  ...getWebInputErrorStyle(Boolean(fieldErrors.phone))
                }}
              />
            </div>
            <WebFieldError message={fieldErrors.phone} />
          </div>

          <div>
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                padding: '10px 12px',
                borderRadius: THEME.radii.md,
                border: `1px solid ${fieldErrors.terms ? UI_ERROR_COLORS.border : THEME.colors.border}`,
                backgroundColor: fieldErrors.terms
                  ? UI_ERROR_COLORS.background
                  : THEME.colors.bgSubtle,
                cursor: 'pointer',
                fontSize: 12.5,
                lineHeight: 1.4
              }}
            >
              <input
                ref={fieldRefs.terms}
                type="checkbox"
                checked={termsAccepted}
                onChange={e => onToggleTerms(e.target.checked)}
                style={{ marginTop: 2 }}
              />
              <span>I accept the Trimmly Owner Terms and Conditions & Privacy Policy.</span>
            </label>
            <WebFieldError message={fieldErrors.terms} />
          </div>
        </>
      )}

      <WebValidationSummary errorCount={errorCount} />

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
          boxShadow: THEME.shadows.goldGlow,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          gap: 8
        }}
      >
        {loading ? (
          <span>{isSignUp ? 'Creating Account...' : 'Signing In...'}</span>
        ) : isSignUp ? (
          <span>Create Account</span>
        ) : (
          <span>Sign In to Dashboard</span>
        )}
      </button>
    </form>
  );
}
