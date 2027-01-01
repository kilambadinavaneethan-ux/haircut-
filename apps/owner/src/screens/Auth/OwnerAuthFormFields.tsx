import { EmailLinks } from '../../../../dashboard-shared/EmailLinks';
import React, { RefObject } from 'react';
import { THEME } from '../../theme';
import {
  getWebInputErrorStyle,
  WebFieldError,
  WebValidationSummary
} from '../../components/WebValidationUI';
import { IconEye, IconEyeOff, IconLock, IconMail } from '../../components/Icons';

export type OwnerWebAuthField = 'email' | 'password';

interface OwnerAuthFormFieldsProps {
  email: string;
  onChangeEmail: (value: string) => void;
  password: string;
  onChangePassword: (value: string) => void;
  showPassword: boolean;
  onToggleShowPassword: () => void;
  fieldErrors: Partial<Record<OwnerWebAuthField, string>>;
  fieldRefs: Partial<Record<OwnerWebAuthField, RefObject<HTMLInputElement | null>>>;
  loading: boolean;
  onOpenForgotPassword: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function OwnerAuthFormFields({
  email,
  onChangeEmail,
  password,
  onChangePassword,
  showPassword,
  onToggleShowPassword,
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
            autoComplete="username"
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
            autoComplete="current-password"
            placeholder="Enter your password"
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
        <WebFieldError message={fieldErrors.password} />
      </div>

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
        {loading ? <span>Signing In...</span> : <span>Sign In to Dashboard</span>}
      </button>
      <EmailLinks />
    </form>
  );
}
