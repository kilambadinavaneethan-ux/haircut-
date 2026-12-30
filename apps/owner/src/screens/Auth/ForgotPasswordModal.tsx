import React, { useState } from 'react';
import { THEME } from '../../theme';
import { sendOwnerPasswordReset } from '../../services/ownerWebAuthService';
import { IconAlertCircle, IconCheckCircle, IconClose } from '../../components/Icons';

interface ForgotPasswordModalProps {
  visible: boolean;
  initialEmail: string;
  onClose: () => void;
}

export function ForgotPasswordModal({ visible, initialEmail, onClose }: ForgotPasswordModalProps) {
  const [resetEmail, setResetEmail] = useState(initialEmail);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetMessage, setResetMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  React.useEffect(() => {
    if (visible) {
      setResetEmail(initialEmail);
      setResetMessage(null);
    }
  }, [visible, initialEmail]);

  if (!visible) return null;

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetMessage(null);
    if (!resetEmail.trim()) {
      setResetMessage({ type: 'error', text: 'Please enter your registered email address.' });
      return;
    }

    setResetLoading(true);
    try {
      await sendOwnerPasswordReset(resetEmail.trim(), window.location.origin + '/reset-password');
      setResetMessage({
        type: 'success',
        text: 'If an account exists, check your email for a reset link.'
      });
    } catch (err: unknown) {
      const msg = 'Unable to send a reset link right now. Try again later.';
      setResetMessage({ type: 'error', text: msg });
    } finally {
      setResetLoading(false);
    }
  };

  return (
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
            onClick={onClose}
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

        <p
          style={{
            fontSize: 13,
            color: THEME.colors.textSecondary,
            margin: '0 0 16px 0',
            lineHeight: 1.5
          }}
        >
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
            {resetMessage.type === 'success' ? (
              <IconCheckCircle size={16} />
            ) : (
              <IconAlertCircle size={16} />
            )}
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
              placeholder="owner@example.com"
              value={resetEmail}
              onChange={e => setResetEmail(e.target.value)}
              style={{ width: '100%', boxSizing: 'border-box' }}
              required
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                backgroundColor: THEME.colors.card,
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
  );
}
