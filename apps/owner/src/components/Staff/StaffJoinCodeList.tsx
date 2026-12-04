import React from 'react';
import { StaffJoinCodeItem } from '../../services/ownerWebStaffService';
import { formatSwitchCodeDateTime } from '../../utils/ownerStats';
import { IconCheck, IconCheckCircle, IconClock } from '../../components/Icons';

interface GeneratedSwitchCode {
  code: string;
  expiresAt: string;
  label: string | null;
}

interface StaffJoinCodeListProps {
  generatedCode: GeneratedSwitchCode | null;
  copied: boolean;
  onCopyCode: () => void;
  loading: boolean;
  codes: StaffJoinCodeItem[];
  revokingId: string | null;
  onRevoke: (codeId: string) => void;
}

function getStatusBadgeStyle(status: StaffJoinCodeItem['status']): React.CSSProperties {
  switch (status) {
    case 'active':
      return {
        backgroundColor: 'var(--status-success-bg)',
        color: 'var(--status-success)',
        border: '1px solid var(--status-success-border)'
      };
    case 'used':
      return {
        backgroundColor: 'var(--status-info-bg)',
        color: 'var(--status-info)',
        border: '1px solid var(--status-info-border)'
      };
    case 'expired':
      return {
        backgroundColor: 'var(--status-warning-bg)',
        color: 'var(--status-warning)',
        border: '1px solid var(--status-warning-border)'
      };
    case 'revoked':
      return {
        backgroundColor: 'var(--status-error-bg)',
        color: 'var(--status-error)',
        border: '1px solid var(--status-error-border)'
      };
  }
}

function getStatusLabel(item: StaffJoinCodeItem): string {
  switch (item.status) {
    case 'active':
      return 'Active';
    case 'used':
      return `Used by ${item.used_by_name || 'staff'}`;
    case 'expired':
      return 'Expired';
    case 'revoked':
      return 'Revoked';
  }
}

export function StaffJoinCodeList({
  generatedCode,
  copied,
  onCopyCode,
  loading,
  codes,
  revokingId,
  onRevoke
}: StaffJoinCodeListProps) {
  return (
    <>
      {generatedCode && (
        <div
          style={{
            backgroundColor: 'var(--brand-gold-light)',
            border: '1px solid var(--brand-gold-border)',
            borderRadius: '12px',
            padding: '16px 18px',
            marginBottom: 20
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12
            }}
          >
            <div>
              {generatedCode.label && (
                <p
                  style={{
                    margin: '0 0 4px 0',
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--text-secondary)'
                  }}
                >
                  {generatedCode.label}
                </p>
              )}
              <div
                style={{
                  fontSize: 28,
                  fontWeight: 800,
                  letterSpacing: '0.12em',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                  color: 'var(--brand-espresso)'
                }}
              >
                {generatedCode.code}
              </div>
            </div>

            <button
              type="button"
              onClick={onCopyCode}
              style={{
                backgroundColor: copied ? 'var(--status-success)' : 'var(--brand-espresso)',
                color: 'var(--text-inverse)',
                padding: '9px 16px',
                borderRadius: '8px',
                fontSize: 13,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: 6
              }}
            >
              {copied ? <IconCheck size={15} color="var(--text-inverse)" /> : null}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
              marginTop: 12,
              paddingTop: 10,
              borderTop: '1px solid var(--brand-gold-border)',
              fontSize: 12,
              color: 'var(--brand-espresso)',
              lineHeight: 1.45
            }}
          >
            <IconCheckCircle
              size={15}
              color="var(--brand-espresso)"
              style={{ flexShrink: 0, marginTop: 1 }}
            />
            <span>
              Shown only once. Whoever enters this code becomes staff of your shop. Share it only
              with the barber. It works once and expires at{' '}
              {formatSwitchCodeDateTime(generatedCode.expiresAt)}.
            </span>
          </div>
        </div>
      )}

      {loading && codes.length === 0 ? (
        <div
          style={{
            padding: '24px 16px',
            textAlign: 'center',
            color: 'var(--text-secondary)',
            fontSize: 13
          }}
        >
          Loading shop switch codes...
        </div>
      ) : codes.length === 0 ? (
        <div
          style={{
            textAlign: 'center',
            padding: '28px 16px',
            backgroundColor: 'var(--bg-page)',
            borderRadius: '12px',
            border: '1px dashed var(--border-color)'
          }}
        >
          <IconClock size={24} color="var(--text-muted)" />
          <p
            style={{
              margin: '8px 0 2px 0',
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--text-primary)'
            }}
          >
            No switch codes yet
          </p>
          <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)' }}>
            Generate a one-time code above when a barber needs to transfer to this shop.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {codes.map(item => (
            <div
              key={item.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
                padding: '12px 16px',
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                borderRadius: '12px'
              }}
            >
              <div style={{ minWidth: 200 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                    {item.label || 'Unlabeled switch code'}
                  </span>
                  <span
                    style={{
                      ...getStatusBadgeStyle(item.status),
                      display: 'inline-flex',
                      alignItems: 'center',
                      padding: '2px 9px',
                      borderRadius: '9999px',
                      fontSize: 11,
                      fontWeight: 600
                    }}
                  >
                    {getStatusLabel(item)}
                  </span>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    flexWrap: 'wrap',
                    marginTop: 4,
                    fontSize: 12,
                    color: 'var(--text-muted)'
                  }}
                >
                  <span>Created {formatSwitchCodeDateTime(item.created_at)}</span>
                  <span>•</span>
                  <span>
                    {item.status === 'used' && item.used_at
                      ? `Used ${formatSwitchCodeDateTime(item.used_at)}`
                      : `Expires ${formatSwitchCodeDateTime(item.expires_at)}`}
                  </span>
                </div>
              </div>

              {item.status === 'active' && (
                <button
                  type="button"
                  disabled={revokingId === item.id}
                  onClick={() => onRevoke(item.id)}
                  style={{
                    backgroundColor: 'var(--status-error-bg)',
                    border: '1px solid var(--status-error-border)',
                    color: 'var(--status-error)',
                    padding: '6px 12px',
                    borderRadius: '8px',
                    fontSize: 12,
                    fontWeight: 600
                  }}
                >
                  {revokingId === item.id ? 'Revoking...' : 'Revoke'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
