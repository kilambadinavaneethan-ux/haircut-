import React, { RefObject } from 'react';
import {
  ADMIN_PROVISION_SCOPES,
  ADMIN_ROLE_META,
  type AdminProvisionScope,
  translate
} from '@quickcut/shared';
import {
  getWebInputErrorStyle,
  WebFieldError,
  WebValidationSummary
} from '../../components/WebValidationUI';

export type AdminWebAuthField =
  | 'scope'
  | 'fullName'
  | 'phone'
  | 'email'
  | 'password'
  | 'confirmPassword'
  | 'authorizerEmail'
  | 'authorizerPassword';

interface AdminAuthFormProps {
  isSignUp: boolean;
  fullName: string;
  onChangeFullName: (value: string) => void;
  phone: string;
  onChangePhone: (value: string) => void;
  email: string;
  onChangeEmail: (value: string) => void;
  password: string;
  onChangePassword: (value: string) => void;
  confirmPassword: string;
  onChangeConfirmPassword: (value: string) => void;
  adminScope: AdminProvisionScope | null;
  onChangeAdminScope: (scope: AdminProvisionScope | null) => void;
  authorizerEmail: string;
  onChangeAuthorizerEmail: (value: string) => void;
  authorizerPassword: string;
  onChangeAuthorizerPassword: (value: string) => void;
  onFillDevAuthorizer?: () => void;
  twoFactorCode: string;
  onChangeTwoFactorCode: (value: string) => void;
  fieldErrors: Partial<Record<AdminWebAuthField, string>>;
  fieldRefs: Partial<Record<AdminWebAuthField, RefObject<HTMLInputElement | null>>>;
  loading: boolean;
  onSubmit: (e: React.FormEvent) => void;
}

const darkFieldStyle: React.CSSProperties = {
  width: '100%',
  background: 'var(--bg-sidebar)',
  border: '1px solid var(--border-dark)',
  color: 'var(--text-inverse)'
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 11,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '0.06em',
  color: 'var(--text-sidebar)',
  marginBottom: 6
};

export function AdminAuthForm({
  isSignUp,
  fullName,
  onChangeFullName,
  phone,
  onChangePhone,
  email,
  onChangeEmail,
  password,
  onChangePassword,
  confirmPassword,
  onChangeConfirmPassword,
  adminScope,
  onChangeAdminScope,
  authorizerEmail,
  onChangeAuthorizerEmail,
  authorizerPassword,
  onChangeAuthorizerPassword,
  onFillDevAuthorizer,
  twoFactorCode,
  onChangeTwoFactorCode,
  fieldErrors,
  fieldRefs,
  loading,
  onSubmit
}: AdminAuthFormProps) {
  const errorCount = Object.values(fieldErrors).filter(Boolean).length;

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      {isSignUp && (
        <>
          <div>
            <label style={labelStyle}>Full Legal Name *</label>
            <input
              ref={fieldRefs.fullName}
              type="text"
              placeholder="e.g. Elena Rostova"
              value={fullName}
              onChange={e => onChangeFullName(e.target.value)}
              disabled={loading}
              style={{
                ...darkFieldStyle,
                ...getWebInputErrorStyle(Boolean(fieldErrors.fullName), true)
              }}
            />
            <WebFieldError message={fieldErrors.fullName} />
          </div>

          <div>
            <label style={labelStyle}>Contact Phone (Optional)</label>
            <input
              ref={fieldRefs.phone}
              type="tel"
              placeholder="+91 98000 12345"
              value={phone}
              onChange={e => onChangePhone(e.target.value)}
              disabled={loading}
              style={{
                ...darkFieldStyle,
                ...getWebInputErrorStyle(Boolean(fieldErrors.phone), true)
              }}
            />
            <WebFieldError message={fieldErrors.phone} />
          </div>

          <div>
            <label style={labelStyle}>Administrator Role *</label>
            <select
              value={adminScope ?? ''}
              onChange={e =>
                onChangeAdminScope((e.target.value || null) as AdminProvisionScope | null)
              }
              disabled={loading}
              style={{
                ...darkFieldStyle,
                ...getWebInputErrorStyle(Boolean(fieldErrors.scope), true)
              }}
            >
              <option value="">Select Role</option>
              {ADMIN_PROVISION_SCOPES.map(s => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
            <WebFieldError message={fieldErrors.scope} />
            {adminScope ? (
              <div
                style={{
                  marginTop: 8,
                  padding: '8px 10px',
                  borderRadius: 6,
                  background: 'var(--bg-sidebar)',
                  border: '1px solid var(--border-dark)',
                  fontSize: 11,
                  lineHeight: 1.45,
                  color: 'var(--text-sidebar)'
                }}
              >
                <div style={{ fontWeight: 700, color: 'var(--accent-gold)', marginBottom: 2 }}>
                  Selected Role: {ADMIN_ROLE_META[adminScope].label}
                </div>
                <div>
                  <strong>Allowed:</strong> {ADMIN_ROLE_META[adminScope].canAccess.join(', ')}
                </div>
                <div style={{ color: 'var(--text-sidebar-muted)' }}>
                  <strong>Restricted:</strong> {ADMIN_ROLE_META[adminScope].cannotAccess.join(', ')}
                </div>
              </div>
            ) : null}
          </div>
        </>
      )}

      <div>
        <label style={labelStyle}>{isSignUp ? 'New Admin Email *' : 'Admin Email *'}</label>
        <input
          ref={fieldRefs.email}
          type="email"
          placeholder="admin@quickcut.com"
          value={email}
          onChange={e => onChangeEmail(e.target.value)}
          disabled={loading}
          style={{
            ...darkFieldStyle,
            ...getWebInputErrorStyle(Boolean(fieldErrors.email), true)
          }}
        />
        <WebFieldError message={fieldErrors.email} />
      </div>

      <div>
        <label style={labelStyle}>{isSignUp ? 'New Password *' : 'Password *'}</label>
        <input
          ref={fieldRefs.password}
          type="password"
          placeholder="••••••••••••"
          value={password}
          onChange={e => onChangePassword(e.target.value)}
          disabled={loading}
          style={{
            ...darkFieldStyle,
            ...getWebInputErrorStyle(Boolean(fieldErrors.password), true)
          }}
        />
        {isSignUp && !fieldErrors.password ? (
          <div style={{ fontSize: 11, color: 'var(--text-sidebar-muted)', marginTop: 4 }}>
            {translate('validation.password_policy', 'en')}
          </div>
        ) : null}
        <WebFieldError message={fieldErrors.password} />
      </div>

      {isSignUp ? (
        <div>
          <label style={labelStyle}>Confirm Password *</label>
          <input
            ref={fieldRefs.confirmPassword}
            type="password"
            placeholder="Re-enter password"
            value={confirmPassword}
            onChange={e => onChangeConfirmPassword(e.target.value)}
            disabled={loading}
            style={{
              ...darkFieldStyle,
              ...getWebInputErrorStyle(Boolean(fieldErrors.confirmPassword), true)
            }}
          />
          <WebFieldError message={fieldErrors.confirmPassword} />
        </div>
      ) : null}

      {!isSignUp ? (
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
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: 'var(--text-sidebar)'
              }}
            >
              Two-Factor Code (2FA)
            </label>
            <span style={{ fontSize: 10, color: 'var(--accent-gold)', fontWeight: 600 }}>
              Enterprise TOTP
            </span>
          </div>
          <input
            type="text"
            maxLength={6}
            placeholder="000 000 (Optional for dev)"
            value={twoFactorCode}
            onChange={e => onChangeTwoFactorCode(e.target.value)}
            disabled={loading}
            style={{
              ...darkFieldStyle,
              letterSpacing: 2
            }}
          />
          <p style={{ fontSize: 11, color: 'var(--text-sidebar-muted)', marginTop: 4 }}>
            Hardware security key or authenticator app code.
          </p>
        </div>
      ) : (
        <div
          style={{
            padding: 12,
            borderRadius: 8,
            background: 'var(--bg-sidebar)',
            border: '1px solid var(--border-sidebar)',
            display: 'grid',
            gap: 10
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap'
            }}
          >
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-gold)' }}>
              AUTHORIZING SUPER ADMIN
            </span>
            {import.meta.env.DEV && onFillDevAuthorizer ? (
              <button
                type="button"
                onClick={onFillDevAuthorizer}
                style={{
                  background: 'transparent',
                  border: '1px solid var(--border-dark)',
                  color: 'var(--accent-gold)',
                  padding: '3px 8px',
                  borderRadius: 6,
                  fontSize: 11,
                  fontWeight: 600
                }}
              >
                Use Seed Authorizer
              </button>
            ) : null}
          </div>
          <div>
            <label style={labelStyle}>Authorizing Admin Email *</label>
            <input
              ref={fieldRefs.authorizerEmail}
              type="email"
              placeholder="admin@quickcut.com"
              value={authorizerEmail}
              onChange={e => onChangeAuthorizerEmail(e.target.value)}
              disabled={loading}
              style={{
                ...darkFieldStyle,
                ...getWebInputErrorStyle(Boolean(fieldErrors.authorizerEmail), true)
              }}
            />
            <WebFieldError message={fieldErrors.authorizerEmail} />
          </div>
          <div>
            <label style={labelStyle}>Authorizing Admin Password *</label>
            <input
              ref={fieldRefs.authorizerPassword}
              type="password"
              placeholder="••••••••••••"
              value={authorizerPassword}
              onChange={e => onChangeAuthorizerPassword(e.target.value)}
              disabled={loading}
              style={{
                ...darkFieldStyle,
                ...getWebInputErrorStyle(Boolean(fieldErrors.authorizerPassword), true)
              }}
            />
            <WebFieldError message={fieldErrors.authorizerPassword} />
          </div>
        </div>
      )}

      <WebValidationSummary errorCount={errorCount} dark />

      <button
        type="submit"
        disabled={loading}
        style={{
          background: 'var(--accent-gold)',
          color: 'var(--bg-sidebar)',
          padding: '12px',
          borderRadius: 8,
          fontWeight: 700,
          fontSize: 13.5,
          marginTop: 6,
          boxShadow: 'var(--shadow-gold-glow)'
        }}
      >
        {loading
          ? isSignUp
            ? 'Creating Account...'
            : 'Verifying Credentials...'
          : isSignUp
            ? 'Create Admin Account'
            : 'Authenticate as Admin'}
      </button>
    </form>
  );
}
