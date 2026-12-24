import React, { RefObject } from 'react';
import { type Profile, translate, UI_ERROR_COLORS } from '@quickcut/shared';
import { getWebInputErrorStyle, WebFieldError, WebValidationSummary } from '../WebValidationUI';

export type AdminWebProvisionField =
  'role' | 'fullName' | 'email' | 'phone' | 'password' | 'confirmPassword';

interface EditRoleModalProps {
  target: Profile;
  selectedRole: Profile['role'];
  loading: boolean;
  onSelectRole: (role: Profile['role']) => void;
  onClose: () => void;
  onConfirm: () => void;
}

const ROLE_OPTIONS: Array<{ role: Profile['role']; description: string }> = [
  { role: 'customer', description: 'Join queues & view tickets' },
  { role: 'staff', description: 'Check in & serve customers' },
  { role: 'owner', description: 'Manage shops & staff rosters' },
  { role: 'admin', description: 'Full platform governance' }
];

export function EditRoleModal({
  target,
  selectedRole,
  loading,
  onSelectRole,
  onClose,
  onConfirm
}: EditRoleModalProps) {
  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: 460 }}>
        <h3 style={{ fontSize: 18, marginBottom: 8 }}>Assign Platform Role</h3>
        <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 18 }}>
          Select the updated authorization tier for <strong>{target.full_name}</strong>.
        </p>

        <div
          className="stack-grid"
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 10,
            marginBottom: 24
          }}
        >
          {ROLE_OPTIONS.map(opt => {
            const active = selectedRole === opt.role;
            return (
              <button
                key={opt.role}
                type="button"
                onClick={() => onSelectRole(opt.role)}
                style={{
                  padding: '12px 14px',
                  borderRadius: 8,
                  textAlign: 'left',
                  background: active ? 'var(--accent-gold-light)' : 'var(--bg-card)',
                  border: `1.5px solid ${active ? 'var(--accent-gold)' : 'var(--border-color)'}`,
                  color: 'var(--text-primary)'
                }}
              >
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: 13.5,
                    textTransform: 'capitalize',
                    marginBottom: 2
                  }}
                >
                  {opt.role}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{opt.description}</div>
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            style={{
              padding: '9px 16px',
              borderRadius: 8,
              background: 'var(--bg-subtle)',
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--text-secondary)'
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            style={{
              padding: '9px 18px',
              borderRadius: 8,
              background: 'var(--accent-gold)',
              color: 'var(--text-inverse)',
              fontSize: 13,
              fontWeight: 700
            }}
          >
            {loading ? 'Updating...' : 'Save Role'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface ProvisionAccountModalProps {
  role: Profile['role'];
  name: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
  loading: boolean;
  fieldErrors: Partial<Record<AdminWebProvisionField, string>>;
  serverError?: string | null;
  fieldRefs: Partial<Record<AdminWebProvisionField, RefObject<HTMLInputElement | null>>>;
  onRoleChange: (role: Profile['role']) => void;
  onNameChange: (val: string) => void;
  onEmailChange: (val: string) => void;
  onPhoneChange: (val: string) => void;
  onPasswordChange: (val: string) => void;
  onConfirmPasswordChange: (val: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

const PROVISION_ROLES: Profile['role'][] = ['staff', 'owner', 'admin', 'customer'];

export function ProvisionAccountModal({
  role,
  name,
  email,
  phone,
  password,
  confirmPassword,
  loading,
  fieldErrors,
  serverError,
  fieldRefs,
  onRoleChange,
  onNameChange,
  onEmailChange,
  onPhoneChange,
  onPasswordChange,
  onConfirmPasswordChange,
  onClose,
  onSubmit
}: ProvisionAccountModalProps) {
  const errorCount = Object.values(fieldErrors).filter(Boolean).length;

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: 480 }}>
        <h3 style={{ fontSize: 18, marginBottom: 6 }}>Provision New Platform Account</h3>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 18 }}>
          Create an authenticated user record with an assigned role directly in Supabase.
        </p>

        {serverError ? (
          <div
            role="alert"
            style={{
              backgroundColor: UI_ERROR_COLORS.background,
              border: `1px solid ${UI_ERROR_COLORS.border}`,
              color: UI_ERROR_COLORS.text,
              padding: '10px 12px',
              borderRadius: 8,
              fontSize: 12.5,
              fontWeight: 600,
              marginBottom: 14
            }}
          >
            {serverError}
          </div>
        ) : null}

        <form
          noValidate
          onSubmit={onSubmit}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <div>
            <label
              style={{
                display: 'block',
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--text-secondary)',
                marginBottom: 6
              }}
            >
              Account Role
            </label>
            <div
              className="stack-grid"
              style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}
            >
              {PROVISION_ROLES.map(item => {
                const active = role === item;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => onRoleChange(item)}
                    style={{
                      padding: '8px 0',
                      borderRadius: 6,
                      fontSize: 12.5,
                      fontWeight: 700,
                      textTransform: 'capitalize',
                      background: active ? 'var(--accent-gold-light)' : 'var(--bg-subtle)',
                      border: `1px solid ${active ? 'var(--accent-gold)' : 'var(--border-color)'}`,
                      color: active ? 'var(--accent-gold-text)' : 'var(--text-secondary)'
                    }}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              style={{
                display: 'block',
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--text-secondary)',
                marginBottom: 4
              }}
            >
              Full Name *
            </label>
            <input
              ref={fieldRefs.fullName}
              type="text"
              placeholder="e.g. Jordan Rivera"
              value={name}
              onChange={e => onNameChange(e.target.value)}
              style={{
                width: '100%',
                ...getWebInputErrorStyle(Boolean(fieldErrors.fullName))
              }}
            />
            <WebFieldError message={fieldErrors.fullName} />
          </div>

          <div>
            <label
              style={{
                display: 'block',
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--text-secondary)',
                marginBottom: 4
              }}
            >
              Email Address *
            </label>
            <input
              ref={fieldRefs.email}
              type="email"
              placeholder="jordan@quickcut.com"
              value={email}
              onChange={e => onEmailChange(e.target.value)}
              style={{
                width: '100%',
                ...getWebInputErrorStyle(Boolean(fieldErrors.email))
              }}
            />
            <WebFieldError message={fieldErrors.email} />
          </div>

          <div>
            <label
              style={{
                display: 'block',
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--text-secondary)',
                marginBottom: 4
              }}
            >
              Phone (optional)
            </label>
            <input
              ref={fieldRefs.phone}
              type="tel"
              placeholder="+91 98765 43210"
              value={phone}
              onChange={e => onPhoneChange(e.target.value)}
              style={{
                width: '100%',
                ...getWebInputErrorStyle(Boolean(fieldErrors.phone))
              }}
            />
            <WebFieldError message={fieldErrors.phone} />
          </div>

          <div
            className="stack-grid"
            style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}
          >
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--text-secondary)',
                  marginBottom: 4
                }}
              >
                Temporary Password *
              </label>
              <input
                ref={fieldRefs.password}
                type="password"
                placeholder="Min 6 characters"
                value={password}
                onChange={e => onPasswordChange(e.target.value)}
                style={{
                  width: '100%',
                  ...getWebInputErrorStyle(Boolean(fieldErrors.password))
                }}
              />
              {!fieldErrors.password ? (
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                  {translate('validation.password_policy', 'en')}
                </div>
              ) : null}
              <WebFieldError message={fieldErrors.password} />
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--text-secondary)',
                  marginBottom: 4
                }}
              >
                Confirm Password *
              </label>
              <input
                ref={fieldRefs.confirmPassword}
                type="password"
                placeholder="Re-enter password"
                value={confirmPassword}
                onChange={e => onConfirmPasswordChange(e.target.value)}
                style={{
                  width: '100%',
                  ...getWebInputErrorStyle(Boolean(fieldErrors.confirmPassword))
                }}
              />
              <WebFieldError message={fieldErrors.confirmPassword} />
            </div>
          </div>

          <WebValidationSummary errorCount={errorCount} />

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              style={{
                padding: '9px 16px',
                borderRadius: 8,
                background: 'var(--bg-subtle)',
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--text-secondary)'
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              style={{
                padding: '9px 18px',
                borderRadius: 8,
                background: 'var(--accent-gold)',
                color: 'var(--text-inverse)',
                fontSize: 13,
                fontWeight: 700
              }}
            >
              {loading ? 'Creating Account...' : 'Create Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
