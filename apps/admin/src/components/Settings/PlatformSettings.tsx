import React, { useState } from 'react';
import { logAdminAction } from '../../utils/adminAudit';

interface PlatformSettingsProps {
  adminId: string;
}

export function PlatformSettings({ adminId }: PlatformSettingsProps) {
  // General Section
  const [brandName, setBrandName] = useState(() => {
    return localStorage.getItem('qc_setting_brand_name') || 'QuickCut';
  });
  const [supportEmail, setSupportEmail] = useState(() => {
    return localStorage.getItem('qc_setting_support_email') || 'support@quickcut.com';
  });
  const [platformDomain, setPlatformDomain] = useState(() => {
    return localStorage.getItem('qc_setting_domain') || 'https://quickcut.platform';
  });

  // Queue Section
  const [maxQueueSize, setMaxQueueSize] = useState<number>(() => {
    const val = localStorage.getItem('qc_setting_max_queue');
    return val ? parseInt(val, 10) : 30;
  });
  const [autoCloseHours, setAutoCloseHours] = useState(() => {
    return localStorage.getItem('qc_setting_autoclose') || '21:30';
  });
  const [anomalyThresholdSeconds, setAnomalyThresholdSeconds] = useState<number>(() => {
    const val = localStorage.getItem('qc_setting_anomaly_thresh');
    return val ? parseInt(val, 10) : 60;
  });

  // System Section
  const [maintenanceMode, setMaintenanceMode] = useState<boolean>(() => {
    return localStorage.getItem('qc_setting_maintenance') === 'true';
  });

  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedSuccess(false);
    setErrorMessage(null);

    try {
      const payload = {
        general: {
          brand_name: brandName.trim(),
          support_email: supportEmail.trim(),
          platform_domain: platformDomain.trim()
        },
        queue: {
          max_queue_size: maxQueueSize,
          auto_close_hours: autoCloseHours,
          anomaly_threshold_seconds: anomalyThresholdSeconds
        },
        system: {
          maintenance_mode: maintenanceMode
        },
        updated_at: new Date().toISOString()
      };

      // Store in localStorage
      localStorage.setItem('qc_setting_brand_name', brandName.trim());
      localStorage.setItem('qc_setting_support_email', supportEmail.trim());
      localStorage.setItem('qc_setting_domain', platformDomain.trim());
      localStorage.setItem('qc_setting_max_queue', maxQueueSize.toString());
      localStorage.setItem('qc_setting_autoclose', autoCloseHours);
      localStorage.setItem('qc_setting_anomaly_thresh', anomalyThresholdSeconds.toString());
      localStorage.setItem('qc_setting_maintenance', maintenanceMode ? 'true' : 'false');
      localStorage.setItem('quickcut_platform_settings', JSON.stringify(payload));

      // Audit log entry
      await logAdminAction(
        adminId,
        'PLATFORM_SETTINGS_UPDATED',
        'platform_settings',
        'global',
        payload
      );

      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 5000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to persist platform configuration.';
      setErrorMessage(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ fontSize: 20, fontWeight: 800, color: 'var(--text-primary)' }}>
          Platform Settings & Policies
        </h2>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
          Configure platform brand identity, queue automation limits, security rules, and global
          maintenance status.
        </p>
      </div>

      {/* Success Banner */}
      {savedSuccess && (
        <div className="inline-alert inline-alert-success" style={{ marginBottom: 20 }}>
          <span style={{ fontWeight: 800 }}>✓</span>
          <div style={{ flex: 1 }}>
            Global platform configuration updated and synchronized with audit trail.
          </div>
          <button
            onClick={() => setSavedSuccess(false)}
            style={{ background: 'transparent', color: 'inherit', fontSize: 13, fontWeight: 700 }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Error Banner */}
      {errorMessage && (
        <div className="inline-alert inline-alert-danger" style={{ marginBottom: 20 }}>
          <span style={{ fontWeight: 800 }}>•</span>
          <div style={{ flex: 1 }}>{errorMessage}</div>
          <button
            onClick={() => setErrorMessage(null)}
            style={{ background: 'transparent', color: 'inherit', fontSize: 13, fontWeight: 700 }}
          >
            ✕
          </button>
        </div>
      )}

      <form
        onSubmit={handleSave}
        style={{ maxWidth: 840, display: 'flex', flexDirection: 'column', gap: 20 }}
      >
        {/* Section 1: General Platform Branding */}
        <div className="admin-card">
          <div
            style={{
              borderBottom: '1px solid var(--border-color)',
              paddingBottom: 14,
              marginBottom: 18
            }}
          >
            <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)' }}>
              1. General Brand & Communication
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
              Master branding identifiers displayed to partner shops, customer booking apps, and
              email alerts.
            </p>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: 16
            }}
          >
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 11.5,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: 'var(--text-secondary)',
                  marginBottom: 6
                }}
              >
                Platform Brand Name
              </label>
              <input
                type="text"
                required
                value={brandName}
                onChange={e => setBrandName(e.target.value)}
                style={{ width: '100%' }}
              />
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 11.5,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: 'var(--text-secondary)',
                  marginBottom: 6
                }}
              >
                Official Support Email
              </label>
              <input
                type="email"
                required
                value={supportEmail}
                onChange={e => setSupportEmail(e.target.value)}
                style={{ width: '100%' }}
              />
            </div>

            <div style={{ gridColumn: '1 / -1' }}>
              <label
                style={{
                  display: 'block',
                  fontSize: 11.5,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: 'var(--text-secondary)',
                  marginBottom: 6
                }}
              >
                Production Platform URL
              </label>
              <input
                type="url"
                required
                value={platformDomain}
                onChange={e => setPlatformDomain(e.target.value)}
                style={{ width: '100%' }}
              />
            </div>
          </div>
        </div>

        {/* Section 2: Queue Rules & Anomaly Limits */}
        <div className="admin-card">
          <div
            style={{
              borderBottom: '1px solid var(--border-color)',
              paddingBottom: 14,
              marginBottom: 18
            }}
          >
            <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)' }}>
              2. Queue Thresholds & Operating Hours
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
              Operational safety constraints governing salon capacity and fraud detection
              heuristics.
            </p>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: 16
            }}
          >
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 11.5,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: 'var(--text-secondary)',
                  marginBottom: 6
                }}
              >
                Max Queue Size per Shop
              </label>
              <input
                type="number"
                min="5"
                max="100"
                required
                value={maxQueueSize}
                onChange={e => setMaxQueueSize(parseInt(e.target.value, 10) || 30)}
                style={{ width: '100%' }}
              />
              <p style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                Maximum concurrent clients in waiting list.
              </p>
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 11.5,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: 'var(--text-secondary)',
                  marginBottom: 6
                }}
              >
                Daily Auto-Close Hours
              </label>
              <input
                type="time"
                required
                value={autoCloseHours}
                onChange={e => setAutoCloseHours(e.target.value)}
                style={{ width: '100%' }}
              />
              <p style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                Time at which all empty queues automatically freeze.
              </p>
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 11.5,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: 'var(--text-secondary)',
                  marginBottom: 6
                }}
              >
                Anomaly Trigger Limit (Seconds)
              </label>
              <input
                type="number"
                min="10"
                max="600"
                required
                value={anomalyThresholdSeconds}
                onChange={e => setAnomalyThresholdSeconds(parseInt(e.target.value, 10) || 60)}
                style={{ width: '100%' }}
              />
              <p style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                Services completed under this duration flag watchdog alerts.
              </p>
            </div>
          </div>
        </div>

        {/* Section 3: System Status & Maintenance Mode */}
        <div className="admin-card">
          <div
            style={{
              borderBottom: '1px solid var(--border-color)',
              paddingBottom: 14,
              marginBottom: 18
            }}
          >
            <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)' }}>
              3. System Maintenance Mode
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
              Display global maintenance advisories and temporarily block new queue entries during
              upgrades.
            </p>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '12px 16px',
              background: 'var(--bg-subtle)',
              borderRadius: 8,
              border: '1px solid var(--border-color)'
            }}
          >
            <div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: 14 }}>
                Global Maintenance Status
              </div>
              <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                Current State:{' '}
                {maintenanceMode ? (
                  <span style={{ color: 'var(--accent-rose)', fontWeight: 700 }}>
                    ACTIVE (Public access restricted)
                  </span>
                ) : (
                  <span style={{ color: 'var(--accent-green)', fontWeight: 700 }}>
                    NORMAL (All services online)
                  </span>
                )}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setMaintenanceMode(!maintenanceMode)}
              style={{
                background: maintenanceMode ? 'var(--accent-rose)' : 'var(--bg-card)',
                border: maintenanceMode
                  ? '1px solid var(--accent-rose)'
                  : '1px solid var(--border-color)',
                color: maintenanceMode ? 'var(--text-inverse)' : 'var(--text-primary)',
                padding: '8px 18px',
                borderRadius: 20,
                fontSize: 12,
                fontWeight: 700,
                boxShadow: 'var(--shadow-sm)'
              }}
            >
              {maintenanceMode ? 'DISABLE MAINTENANCE' : 'ENABLE MAINTENANCE'}
            </button>
          </div>
        </div>

        {/* Save Controls */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
          <button
            type="submit"
            disabled={saving}
            style={{
              background: 'var(--accent-gold)',
              color: 'var(--text-inverse)',
              padding: '12px 28px',
              borderRadius: 8,
              fontWeight: 700,
              fontSize: 14,
              boxShadow: 'var(--shadow-gold-glow)'
            }}
          >
            {saving ? 'Saving Changes...' : 'Save & Publish Platform Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default PlatformSettings;
