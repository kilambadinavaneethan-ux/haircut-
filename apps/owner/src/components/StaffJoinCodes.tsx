import React, { useCallback, useEffect, useState } from 'react';
import {
  StaffJoinCodeItem,
  createStaffJoinCode,
  listStaffJoinCodes,
  revokeStaffJoinCode
} from '@quickcut/shared';
import {
  IconAlertCircle,
  IconCheck,
  IconCheckCircle,
  IconClock,
  IconClose,
  IconLock,
  IconRefresh
} from './Icons';

interface StaffJoinCodesProps {
  shopId: string;
}

const VALIDITY_OPTIONS: { label: string; minutes: number }[] = [
  { label: '1 hour', minutes: 60 },
  { label: '24 hours', minutes: 1440 },
  { label: '7 days', minutes: 10080 }
];

function formatDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short'
  });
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

export function StaffJoinCodes({ shopId }: StaffJoinCodesProps) {
  const [label, setLabel] = useState('');
  const [validMinutes, setValidMinutes] = useState<number>(1440);
  const [codes, setCodes] = useState<StaffJoinCodeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [generatedCode, setGeneratedCode] = useState<{
    code: string;
    expiresAt: string;
    label: string | null;
  } | null>(null);

  const loadCodes = useCallback(async () => {
    if (!shopId) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await listStaffJoinCodes(shopId);
    if (!res.success) {
      setErrorMsg(res.message || 'Could not load shop switch codes.');
    } else {
      setCodes(res.codes);
    }
    setLoading(false);
  }, [shopId]);

  useEffect(() => {
    setGeneratedCode(null);
    setCopied(false);
    setErrorMsg(null);
    loadCodes();
  }, [loadCodes]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setErrorMsg(null);
    setCopied(false);

    const res = await createStaffJoinCode({
      shopId,
      validMinutes,
      label: label.trim() || null,
      staffRole: 'barber'
    });

    if (!res.success || !res.code || !res.expires_at) {
      setErrorMsg(res.message || 'Could not generate shop switch code.');
      setGenerating(false);
      return;
    }

    setGeneratedCode({
      code: res.code,
      expiresAt: res.expires_at,
      label: res.label ?? null
    });
    setLabel('');
    setGenerating(false);
    await loadCodes();
  };

  const handleRevoke = async (codeId: string) => {
    setRevokingId(codeId);
    setErrorMsg(null);
    const res = await revokeStaffJoinCode(codeId);
    if (!res.success) {
      setErrorMsg(res.message || 'Could not revoke this code.');
    } else {
      await loadCodes();
    }
    setRevokingId(null);
  };

  const handleCopyCode = async () => {
    if (!generatedCode) return;
    try {
      await navigator.clipboard.writeText(generatedCode.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setErrorMsg('Clipboard access was blocked. Please copy the code manually.');
    }
  };

  return (
    <div
      style={{
        backgroundColor: 'var(--bg-card)',
        border: '1px solid var(--border-color)',
        borderRadius: '16px',
        padding: '24px',
        boxShadow: 'var(--shadow-card)'
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: 16,
          flexWrap: 'wrap',
          gap: 12
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconLock size={20} color="var(--brand-espresso)" />
            <h3 style={{ fontSize: 17, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
              Shop switch codes
            </h3>
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '4px 0 0 0' }}>
            Generate a one-time code so an existing staff barber can switch to this shop.
          </p>
        </div>

        <button
          type="button"
          onClick={loadCodes}
          disabled={loading}
          style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid var(--border-color)',
            color: 'var(--text-secondary)',
            padding: '7px 12px',
            borderRadius: '8px',
            fontSize: 12,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 6
          }}
        >
          <IconRefresh size={14} />
          <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
        </button>
      </div>

      {/* Friendly Error Banner */}
      {errorMsg && (
        <div
          style={{
            backgroundColor: 'var(--status-error-bg)',
            border: '1px solid var(--status-error-border)',
            color: 'var(--status-error)',
            padding: '10px 14px',
            borderRadius: '8px',
            fontSize: 13,
            fontWeight: 500,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 16,
            gap: 8
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconAlertCircle size={16} />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            style={{ background: 'none', color: 'inherit', padding: 2, display: 'flex' }}
          >
            <IconClose size={14} />
          </button>
        </div>
      )}

      {/* Generate Code Form */}
      <form
        onSubmit={handleGenerate}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr)) auto',
          gap: 12,
          alignItems: 'flex-end',
          marginBottom: 18
        }}
      >
        <div>
          <label
            style={{
              display: 'block',
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--text-primary)',
              marginBottom: 6
            }}
          >
            Label (optional)
          </label>
          <input
            type="text"
            placeholder="e.g. For Sam"
            value={label}
            maxLength={80}
            onChange={(e) => setLabel(e.target.value)}
            style={{ width: '100%', boxSizing: 'border-box' }}
          />
        </div>

        <div>
          <label
            style={{
              display: 'block',
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--text-primary)',
              marginBottom: 6
            }}
          >
            Valid for
          </label>
          <select
            value={validMinutes}
            onChange={(e) => setValidMinutes(Number(e.target.value))}
            style={{ width: '100%', boxSizing: 'border-box' }}
          >
            {VALIDITY_OPTIONS.map((opt) => (
              <option key={opt.minutes} value={opt.minutes}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          disabled={generating}
          style={{
            backgroundColor: 'var(--brand-gold)',
            color: 'var(--brand-espresso)',
            padding: '10px 18px',
            borderRadius: '8px',
            fontWeight: 700,
            fontSize: 13,
            height: 40,
            whiteSpace: 'nowrap'
          }}
        >
          {generating ? 'Generating...' : 'Generate code'}
        </button>
      </form>

      {/* One-Time Generated Code Reveal */}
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
                <p style={{ margin: '0 0 4px 0', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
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
              onClick={handleCopyCode}
              style={{
                backgroundColor: copied ? 'var(--status-success)' : 'var(--brand-espresso)',
                color: '#FFFFFF',
                padding: '9px 16px',
                borderRadius: '8px',
                fontSize: 13,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: 6
              }}
            >
              {copied ? <IconCheck size={15} color="#FFFFFF" /> : null}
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
            <IconCheckCircle size={15} color="var(--brand-espresso)" style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              Shown only once. Whoever enters this code becomes staff of your shop. Share it only with the barber. It
              works once and expires at {formatDateTime(generatedCode.expiresAt)}.
            </span>
          </div>
        </div>
      )}

      {/* Codes List */}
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
            backgroundColor: '#FAF9F6',
            borderRadius: '12px',
            border: '1px dashed var(--border-color)'
          }}
        >
          <IconClock size={24} color="var(--text-muted)" />
          <p style={{ margin: '8px 0 2px 0', fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
            No switch codes yet
          </p>
          <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)' }}>
            Generate a one-time code above when a barber needs to transfer to this shop.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {codes.map((item) => (
            <div
              key={item.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
                padding: '12px 16px',
                backgroundColor: '#FFFFFF',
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
                  <span>Created {formatDateTime(item.created_at)}</span>
                  <span>•</span>
                  <span>
                    {item.status === 'used' && item.used_at
                      ? `Used ${formatDateTime(item.used_at)}`
                      : `Expires ${formatDateTime(item.expires_at)}`}
                  </span>
                </div>
              </div>

              {item.status === 'active' && (
                <button
                  type="button"
                  disabled={revokingId === item.id}
                  onClick={() => handleRevoke(item.id)}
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
    </div>
  );
}
