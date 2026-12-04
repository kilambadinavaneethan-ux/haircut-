import React from 'react';
import { THEME } from '../../theme';
import {
  IconEye,
  IconEyeOff,
  IconLock,
  IconMail,
  IconPhone,
  IconUser
} from '../../components/Icons';

interface OwnerAuthFormFieldsProps {
  isSignUp: boolean;
  fullName: string;
  onChangeFullName: (value: string) => void;
  email: string;
  onChangeEmail: (value: string) => void;
  password: string;
  onChangePassword: (value: string) => void;
  showPassword: boolean;
  onToggleShowPassword: () => void;
  phone: string;
  onChangePhone: (value: string) => void;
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
  showPassword,
  onToggleShowPassword,
  phone,
  onChangePhone,
  loading,
  onOpenForgotPassword,
  onSubmit
}: OwnerAuthFormFieldsProps) {
  return (
    <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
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
              onChange={e => onChangeFullName(e.target.value)}
              style={{ width: '100%', paddingLeft: 38, boxSizing: 'border-box' }}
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
            onChange={e => onChangeEmail(e.target.value)}
            style={{ width: '100%', paddingLeft: 38, boxSizing: 'border-box' }}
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
          <label style={{ fontSize: 12, fontWeight: 600, color: THEME.colors.textPrimary }}>
            Password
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
            type={showPassword ? 'text' : 'password'}
            placeholder="••••••••"
            value={password}
            onChange={e => onChangePassword(e.target.value)}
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
              onChange={e => onChangePhone(e.target.value)}
              style={{ width: '100%', paddingLeft: 38, boxSizing: 'border-box' }}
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
          boxShadow: THEME.shadows.goldGlow,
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
  );
}
