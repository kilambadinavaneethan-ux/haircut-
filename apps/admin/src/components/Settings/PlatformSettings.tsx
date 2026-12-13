import React, { useEffect, useState } from 'react';
import { usePlatformOps } from '../../../governance';
import { logAdminAction } from '../../utils/adminAudit';

interface PlatformSettingsProps {
  adminId: string;
}

export function PlatformSettings({ adminId }: PlatformSettingsProps) {
  const ops = usePlatformOps();

  // Server-backed operational controls
  const [feesEnabled, setFeesEnabled] = useState(false);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [minAppVersion, setMinAppVersion] = useState('1.0.0');
  const [settlementDueDays, setSettlementDueDays] = useState(7);
  const [recoveryDays, setRecoveryDays] = useState(30);

  // Browser-local UI preferences
  const [brandName, setBrandName] = useState(
    () => localStorage.getItem('qc_setting_brand_name') || 'QuickCut'
  );
  const [supportEmail, setSupportEmail] = useState(
    () => localStorage.getItem('qc_setting_support_email') || 'support@quickcut.com'
  );
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    if (ops.policy) {
      setFeesEnabled(ops.policy.fees_enabled ?? false);
      setMaintenanceMode(ops.policy.maintenance_mode ?? false);
      setMinAppVersion(ops.policy.min_app_version || '1.0.0');
      setSettlementDueDays(ops.policy.settlement_due_days ?? 7);
    }
    setRecoveryDays(ops.recoveryDays);
  }, [ops.policy, ops.recoveryDays]);

  const handleSaveServer = async (e: React.FormEvent) => {
    e.preventDefault();
    const onlinePaise = ops.policy?.configured_online_paise ?? ops.policy?.online_paise ?? 0;
    const walkinPaise = ops.policy?.configured_walkin_paise ?? ops.policy?.walkin_paise ?? 0;
    const frequency = ops.policy?.frequency || 'weekly';

    await ops.saveServerPolicy({
      onlinePaise,
      walkinPaise,
      frequency,
      feesEnabled,
      maintenanceMode,
      minAppVersion,
      settlementDueDays,
      recoveryDays
    });
  };

  const handleSaveLocal = async () => {
    localStorage.setItem('qc_setting_brand_name', brandName.trim());
    localStorage.setItem('qc_setting_support_email', supportEmail.trim());
    await logAdminAction(adminId, 'ADMIN_CONSOLE_PREFS_UPDATED', 'platform_settings', 'local', {
      brand_name: brandName.trim(),
      support_email: supportEmail.trim()
    });
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 4000);
  };

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <form
        onSubmit={e => void handleSaveServer(e)}
        className="admin-card"
        style={{ display: 'grid', gap: 16 }}
      >
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)' }}>
            Server Platform Policy & Account Recovery
          </h2>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
            Persisted in PostgreSQL `platform_settings` and `account_policy` with audit logging.
          </p>
        </div>

        {ops.notice && (
          <p role="status" style={{ fontWeight: 600, color: 'var(--accent-gold-text)' }}>
            {ops.notice}
          </p>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 14
          }}
        >
          <label>
            Minimum App Version
            <input
              type="text"
              required
              value={minAppVersion}
              onChange={e => setMinAppVersion(e.target.value)}
              style={{ width: '100%', marginTop: 4 }}
            />
          </label>
          <label>
            Settlement Due Window (Days)
            <input
              type="number"
              min={1}
              max={60}
              required
              value={settlementDueDays}
              onChange={e => setSettlementDueDays(Number(e.target.value) || 7)}
              style={{ width: '100%', marginTop: 4 }}
            />
          </label>
          <label>
            Account Deletion Recovery Window (Days)
            <input
              type="number"
              min={1}
              max={365}
              required
              value={recoveryDays}
              onChange={e => setRecoveryDays(Number(e.target.value) || 30)}
              style={{ width: '100%', marginTop: 4 }}
            />
          </label>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              checked={feesEnabled}
              onChange={e => setFeesEnabled(e.target.checked)}
            />
            <span>Convenience fees enabled globally</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              checked={maintenanceMode}
              onChange={e => setMaintenanceMode(e.target.checked)}
            />
            <span>Maintenance Mode (restrict public queue joins)</span>
          </label>
        </div>

        <div>
          <button
            type="submit"
            disabled={ops.busy}
            style={{
              background: 'var(--accent-gold)',
              color: 'var(--text-inverse)',
              padding: '10px 20px',
              borderRadius: 8,
              fontWeight: 700
            }}
          >
            {ops.busy ? 'Saving...' : 'Save Server Settings'}
          </button>
        </div>
      </form>

      <div className="admin-card" style={{ display: 'grid', gap: 12 }}>
        <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)' }}>
          Feature Flags
        </h3>
        {ops.flags.map(flag => (
          <div
            key={flag.key}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '10px 12px',
              borderRadius: 8,
              background: 'var(--bg-subtle)'
            }}
          >
            <div>
              <strong style={{ fontSize: 13 }}>{flag.key}</strong>
              {flag.description && (
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {flag.description}
                </div>
              )}
            </div>
            <button
              type="button"
              disabled={ops.busy}
              onClick={() => void ops.toggleFlag(flag.key, !flag.enabled)}
              style={{
                padding: '6px 14px',
                borderRadius: 16,
                fontWeight: 700,
                background: flag.enabled ? 'var(--accent-green)' : 'var(--bg-card)',
                color: flag.enabled ? 'var(--text-inverse)' : 'var(--text-primary)',
                border: '1px solid var(--border-color)'
              }}
            >
              {flag.enabled ? 'ENABLED' : 'DISABLED'}
            </button>
          </div>
        ))}
      </div>

      <div className="admin-card" style={{ display: 'grid', gap: 12 }}>
        <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)' }}>
          Browser Console Preferences
        </h3>
        {savedSuccess && (
          <p role="status" style={{ color: 'var(--accent-green)', fontWeight: 700 }}>
            Console preferences saved.
          </p>
        )}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 12
          }}
        >
          <label>
            Brand Name
            <input
              type="text"
              value={brandName}
              onChange={e => setBrandName(e.target.value)}
              style={{ width: '100%', marginTop: 4 }}
            />
          </label>
          <label>
            Support Email
            <input
              type="email"
              value={supportEmail}
              onChange={e => setSupportEmail(e.target.value)}
              style={{ width: '100%', marginTop: 4 }}
            />
          </label>
        </div>
        <div>
          <button type="button" onClick={() => void handleSaveLocal()}>
            Save Console Preferences
          </button>
        </div>
      </div>
    </div>
  );
}
