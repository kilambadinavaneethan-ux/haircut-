import React, { useCallback, useEffect, useState } from 'react';
import {
  StaffJoinCodeItem,
  createStaffJoinCode,
  listStaffJoinCodes,
  revokeStaffJoinCode
} from '../../services/ownerWebStaffService';
import { StaffJoinCodeList } from './StaffJoinCodeList';
import { IconAlertCircle, IconClose, IconLock, IconRefresh } from '../../components/Icons';

interface StaffJoinCodesProps {
  shopId: string;
}

const VALIDITY_OPTIONS: { label: string; minutes: number }[] = [
  { label: '1 hour', minutes: 60 },
  { label: '24 hours', minutes: 1440 },
  { label: '7 days', minutes: 10080 }
];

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
            backgroundColor: 'var(--bg-card)',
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

      <form
        className="stack-grid"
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
            onChange={e => setLabel(e.target.value)}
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
            onChange={e => setValidMinutes(Number(e.target.value))}
            style={{ width: '100%', boxSizing: 'border-box' }}
          >
            {VALIDITY_OPTIONS.map(opt => (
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

      <StaffJoinCodeList
        generatedCode={generatedCode}
        copied={copied}
        onCopyCode={handleCopyCode}
        loading={loading}
        codes={codes}
        revokingId={revokingId}
        onRevoke={handleRevoke}
      />
    </div>
  );
}
