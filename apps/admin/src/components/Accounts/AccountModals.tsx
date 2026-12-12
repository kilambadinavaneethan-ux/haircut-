import React from 'react';
import type { Profile } from '@quickcut/shared';

interface SuspendAccountModalProps {
  target: Profile;
  isSuspended: boolean;
  reason: string;
  loading: boolean;
  onReasonChange: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}

export function SuspendAccountModal({
  target,
  isSuspended,
  reason,
  loading,
  onReasonChange,
  onClose,
  onConfirm
}: SuspendAccountModalProps) {
  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: 460 }}>
        <h3 style={{ fontSize: 18, marginBottom: 8 }}>
          {isSuspended ? 'Restore Account Access' : 'Suspend Platform Account'}
        </h3>
        <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 16 }}>
          {isSuspended
            ? `Reinstate access for "${target.full_name}" (${target.role})?`
            : `Revoke active platform access for "${target.full_name}" (${target.role})?`}
        </p>

        <div style={{ marginBottom: 20 }}>
          <label
            style={{
              display: 'block',
              fontSize: 12,
              fontWeight: 700,
              color: 'var(--text-secondary)',
              marginBottom: 6
            }}
          >
            Audit Reason / Internal Justification
          </label>
          <textarea
            rows={3}
            placeholder="Enter justification recorded in audit_logs..."
            value={reason}
            onChange={e => onReasonChange(e.target.value)}
            style={{ width: '100%', resize: 'vertical' }}
          />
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
              background: isSuspended ? 'var(--accent-green)' : 'var(--accent-rose)',
              color: 'var(--text-inverse)',
              fontSize: 13,
              fontWeight: 700
            }}
          >
            {loading ? 'Processing...' : isSuspended ? 'Restore Access' : 'Confirm Suspension'}
          </button>
        </div>
      </div>
    </div>
  );
}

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
  loading: boolean;
  onRoleChange: (role: Profile['role']) => void;
  onNameChange: (val: string) => void;
  onEmailChange: (val: string) => void;
  onPhoneChange: (val: string) => void;
  onPasswordChange: (val: string) => void;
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
  loading,
  onRoleChange,
  onNameChange,
  onEmailChange,
  onPhoneChange,
  onPasswordChange,
  onClose,
  onSubmit
}: ProvisionAccountModalProps) {
  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: 480 }}>
        <h3 style={{ fontSize: 18, marginBottom: 6 }}>Provision New Platform Account</h3>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 18 }}>
          Create an authenticated user record with an assigned role directly in Supabase.
        </p>

        <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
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
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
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
              type="text"
              required
              placeholder="e.g. Jordan Rivera"
              value={name}
              onChange={e => onNameChange(e.target.value)}
              style={{ width: '100%' }}
            />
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
              type="email"
              required
              placeholder="jordan@quickcut.com"
              value={email}
              onChange={e => onEmailChange(e.target.value)}
              style={{ width: '100%' }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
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
                type="tel"
                placeholder="+1 (555) 234-5678"
                value={phone}
                onChange={e => onPhoneChange(e.target.value)}
                style={{ width: '100%' }}
              />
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
                Temporary Password *
              </label>
              <input
                type="text"
                required
                minLength={6}
                value={password}
                onChange={e => onPasswordChange(e.target.value)}
                style={{ width: '100%' }}
              />
            </div>
          </div>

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
              {loading ? 'Provisioning...' : 'Provision Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface DeleteAccountModalProps {
  target: Profile;
  loading: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function DeleteAccountModal({
  target,
  loading,
  onClose,
  onConfirm
}: DeleteAccountModalProps) {
  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: 460 }}>
        <h3 style={{ fontSize: 18, marginBottom: 8 }}>Delete User Account</h3>
        <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 20 }}>
          Permanently delete <strong>{target.full_name || 'Unnamed Account'}</strong> (
          {target.role.toUpperCase()})? Their authentication account, active sessions, and profile
          will be permanently removed.
        </p>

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
              background: 'var(--accent-rose)',
              color: 'var(--text-inverse)',
              fontSize: 13,
              fontWeight: 700
            }}
          >
            {loading ? 'Deleting...' : 'Delete Account'}
          </button>
        </div>
      </div>
    </div>
  );
}
