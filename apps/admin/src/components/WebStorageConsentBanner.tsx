import React, { useEffect, useState } from 'react';
import {
  COMPLIANCE_DEFAULT_DOCUMENTS,
  COMPLIANCE_STORAGE_CONSENT_KEY,
  COMPLIANCE_STORAGE_CONSENT_VERSION,
  COOKIE_STORAGE_INVENTORY,
  hasValidCookieConsent,
  type LegalDocType
} from '@quickcut/shared';

interface WebStorageConsentBannerProps {
  portalName: string;
  openDocSignal?: LegalDocType | null;
  onClearDocSignal?: () => void;
}

export function WebStorageConsentBanner({
  portalName,
  openDocSignal,
  onClearDocSignal
}: WebStorageConsentBannerProps) {
  const [visible, setVisible] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [optionalDiagnostics, setOptionalDiagnostics] = useState(false);
  const [activeDoc, setActiveDoc] = useState<LegalDocType | null>(null);

  useEffect(() => {
    try {
      const existing = hasValidCookieConsent(localStorage.getItem(COMPLIANCE_STORAGE_CONSENT_KEY));
      if (!existing) {
        setVisible(true);
      } else {
        setOptionalDiagnostics(existing.optionalDiagnostics);
      }
    } catch {
      setVisible(true);
    }
  }, []);

  useEffect(() => {
    if (openDocSignal) {
      setActiveDoc(openDocSignal);
    }
  }, [openDocSignal]);

  const saveConsent = (diagnosticsEnabled: boolean) => {
    const payload = {
      version: COMPLIANCE_STORAGE_CONSENT_VERSION,
      necessary: true as const,
      optionalDiagnostics: diagnosticsEnabled,
      decidedAt: new Date().toISOString()
    };
    try {
      localStorage.setItem(COMPLIANCE_STORAGE_CONSENT_KEY, JSON.stringify(payload));
    } catch {
      // Storage blocked in private browsing
    }
    setOptionalDiagnostics(diagnosticsEnabled);
    setVisible(false);
    setManageOpen(false);
  };

  const doc = activeDoc
    ? (COMPLIANCE_DEFAULT_DOCUMENTS.find(d => d.docType === activeDoc) ?? null)
    : null;

  return (
    <>
      {visible && (
        <aside
          role="region"
          aria-label="Web storage and privacy preferences"
          style={{
            position: 'fixed',
            bottom: 16,
            left: 16,
            right: 16,
            maxWidth: 760,
            margin: '0 auto',
            zIndex: 1100,
            backgroundColor: '#3B2118',
            color: '#FAF7F2',
            border: '1px solid #E4BA68',
            borderRadius: 14,
            padding: '16px 20px',
            boxShadow: '0 16px 36px rgba(28, 23, 19, 0.35)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12
          }}
        >
          <div style={{ flex: '1 1 300px', minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: '#E4BA68', marginBottom: 4 }}>
              Storage & Privacy Preferences ({portalName})
            </div>
            <p style={{ fontSize: 12.5, lineHeight: 1.45, color: '#F3ECE2', margin: 0 }}>
              This web console uses <strong>zero advertising cookies</strong>. Only strictly
              necessary localStorage keeps you signed in and remembers your preferences.
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              onClick={() => saveConsent(false)}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                backgroundColor: '#E4BA68',
                color: '#21130D',
                fontSize: 12.5,
                fontWeight: 700
              }}
            >
              Necessary Only
            </button>
            <button
              type="button"
              onClick={() => setManageOpen(true)}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                backgroundColor: 'transparent',
                color: '#FAF7F2',
                border: '1px solid rgba(228, 186, 104, 0.55)',
                fontSize: 12.5,
                fontWeight: 600
              }}
            >
              Manage
            </button>
          </div>
        </aside>
      )}

      {manageOpen && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-storage-prefs-title"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(28, 23, 19, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            zIndex: 1300
          }}
        >
          <div
            className="modal-content"
            style={{
              width: '100%',
              maxWidth: 520,
              maxHeight: '85vh',
              overflowY: 'auto',
              backgroundColor: 'var(--bg-card)',
              color: 'var(--text-primary)',
              borderRadius: 14,
              border: '1px solid var(--border-color)',
              padding: 24
            }}
          >
            <h2 id="admin-storage-prefs-title" style={{ fontSize: 18, marginBottom: 6 }}>
              Web Storage & Cookie Preferences
            </h2>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16 }}>
              Version {COMPLIANCE_STORAGE_CONSENT_VERSION}. No third-party ad or tracking cookies
              are set by Trimmly.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
              {COOKIE_STORAGE_INVENTORY.map(entry => (
                <div
                  key={entry.key}
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    backgroundColor: 'var(--bg-page)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: 12.5
                  }}
                >
                  <div style={{ fontWeight: 700, marginBottom: 2 }}>{entry.key}</div>
                  <div style={{ color: 'var(--text-secondary)' }}>{entry.purposeEn}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                    {entry.technology} • {entry.retention}
                  </div>
                </div>
              ))}

              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  padding: 12,
                  borderRadius: 8,
                  border: '1px solid var(--border-color)',
                  fontSize: 13,
                  cursor: 'pointer'
                }}
              >
                <input
                  type="checkbox"
                  checked={optionalDiagnostics}
                  onChange={e => setOptionalDiagnostics(e.target.checked)}
                  style={{ marginTop: 2 }}
                />
                <span>
                  <strong>Optional reliability diagnostics</strong> (default OFF) — redacted error
                  counters without personal data.
                </span>
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => saveConsent(false)}
                style={{
                  padding: '9px 14px',
                  borderRadius: 8,
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-primary)',
                  fontSize: 13,
                  fontWeight: 600
                }}
              >
                Necessary Only
              </button>
              <button
                type="button"
                onClick={() => saveConsent(optionalDiagnostics)}
                style={{
                  padding: '9px 16px',
                  borderRadius: 8,
                  backgroundColor: '#3B2118',
                  color: '#FFFFFF',
                  fontSize: 13,
                  fontWeight: 700
                }}
              >
                Save Preferences
              </button>
            </div>
          </div>
        </div>
      )}

      {doc && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-legal-doc-title"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(28, 23, 19, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            zIndex: 1300
          }}
        >
          <div
            className="modal-content"
            style={{
              width: '100%',
              maxWidth: 640,
              maxHeight: '85vh',
              overflowY: 'auto',
              backgroundColor: 'var(--bg-card)',
              color: 'var(--text-primary)',
              borderRadius: 14,
              border: '1px solid var(--border-color)',
              padding: 24
            }}
          >
            <div
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                backgroundColor: '#FEF3C7',
                color: '#92400E',
                fontSize: 12,
                fontWeight: 600,
                marginBottom: 12
              }}
            >
              DRAFT TEMPLATE — Pending qualified Indian legal review and Super Admin publication.
            </div>
            <h2 id="admin-legal-doc-title" style={{ fontSize: 19, marginBottom: 6 }}>
              {doc.titleEn}
            </h2>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16 }}>
              {doc.summaryEn}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 18 }}>
              {doc.sections.map(s => (
                <div
                  key={s.headingEn}
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    backgroundColor: 'var(--bg-page)',
                    border: '1px solid var(--border-subtle)'
                  }}
                >
                  <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 4 }}>
                    {s.headingEn}
                  </div>
                  <p
                    style={{
                      fontSize: 13,
                      lineHeight: 1.5,
                      color: 'var(--text-secondary)',
                      margin: 0
                    }}
                  >
                    {s.bodyEn}
                  </p>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                onClick={() => {
                  setActiveDoc(null);
                  onClearDocSignal?.();
                }}
                style={{
                  padding: '9px 16px',
                  borderRadius: 8,
                  backgroundColor: '#3B2118',
                  color: '#FFFFFF',
                  fontSize: 13,
                  fontWeight: 700
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
