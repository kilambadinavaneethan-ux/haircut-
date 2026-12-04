import React, { useMemo, useState } from 'react';
import type { Profile, QueueEntry, Shop } from '@quickcut/shared';
import { logAdminAction } from '../../utils/adminAudit';
import { detectQueueAnomalies, type FlaggedAnomaly } from '../../utils/anomalyDetector';
import { AnomalyAlertCard } from './AnomalyAlertCard';
import {
  ConfirmSuspendShopModal,
  DismissAnomalyModal,
  InvestigateAnomalyModal
} from './AnomalyModals';

interface AnomalyFraudWatchProps {
  adminId: string;
  shops: Shop[];
  queueEntries: QueueEntry[];
  profiles: Profile[];
  onQueueEntryUpdated: (updatedEntry: QueueEntry) => void;
  onSuspendShopRequest: (shopId: string) => void;
}

const SEVERITIES: Array<'ALL' | 'HIGH' | 'MEDIUM' | 'LOW'> = ['ALL', 'HIGH', 'MEDIUM', 'LOW'];

export function AnomalyFraudWatch({
  adminId,
  shops,
  queueEntries,
  profiles,
  onQueueEntryUpdated,
  onSuspendShopRequest
}: AnomalyFraudWatchProps) {
  void profiles;
  void onQueueEntryUpdated;

  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'HIGH' | 'MEDIUM' | 'LOW'>('ALL');
  const [selectedAnomaly, setSelectedAnomaly] = useState<FlaggedAnomaly | null>(null);
  const [dismissTarget, setDismissTarget] = useState<FlaggedAnomaly | null>(null);
  const [dismissReason, setDismissReason] = useState('');
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [confirmSuspendShopId, setConfirmSuspendShopId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const anomalies = useMemo(
    () => detectQueueAnomalies({ queueEntries, shops, dismissedIds }),
    [queueEntries, shops, dismissedIds]
  );

  const filteredAnomalies = useMemo(
    () =>
      severityFilter === 'ALL' ? anomalies : anomalies.filter(a => a.severity === severityFilter),
    [anomalies, severityFilter]
  );

  const highSeverityCount = anomalies.filter(a => a.severity === 'HIGH').length;
  const recentCount = anomalies.filter(
    a => new Date(a.timestamp).getTime() > Date.now() - 86400000 * 7
  ).length;

  const handleDismiss = async () => {
    if (!dismissTarget) return;
    setLoading(true);
    setFeedback(null);

    try {
      await logAdminAction(
        adminId,
        'FRAUD_FLAG_DISMISSED',
        'queue_entries',
        dismissTarget.entry.id,
        {
          anomaly_type: dismissTarget.patternType,
          shop_name: dismissTarget.shopName,
          reason: dismissReason || 'Reviewed and cleared by administrator'
        }
      );

      setDismissedIds(prev => [...prev, dismissTarget.id]);
      setFeedback(`Dismissed ${dismissTarget.patternType} alert for ${dismissTarget.shopName}.`);
      setDismissTarget(null);
      setDismissReason('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to log dismissal';
      setFeedback(`Error dismissing flag: ${msg}`);
    } finally {
      setLoading(false);
    }
  };

  const suspendTargetShop = confirmSuspendShopId
    ? shops.find(s => s.id === confirmSuspendShopId)
    : null;

  return (
    <div>
      {feedback && (
        <div className="inline-alert inline-alert-gold" style={{ marginBottom: 20 }}>
          <span>•</span>
          <div style={{ flex: 1 }}>{feedback}</div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            style={{ background: 'transparent', color: 'inherit', fontWeight: 700 }}
          >
            ✕
          </button>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16,
          marginBottom: 24
        }}
      >
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800 }}>Anomaly &amp; Fraud Watchdog</h1>
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 2 }}>
            Automated behavioral heuristic detection across live barber queues
          </p>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          {SEVERITIES.map(sev => {
            const active = severityFilter === sev;
            return (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                style={{
                  padding: '7px 14px',
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 700,
                  background: active ? 'var(--accent-gold-light)' : 'var(--bg-subtle)',
                  border: active ? '1px solid var(--accent-gold-border)' : '1px solid transparent',
                  color: active ? 'var(--accent-gold-text)' : 'var(--text-secondary)'
                }}
              >
                {sev}
              </button>
            );
          })}
        </div>
      </div>

      <div className="stats-grid" style={{ marginBottom: 24 }}>
        <div className="admin-card">
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
            Total Active Alerts
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, marginTop: 6 }}>{anomalies.length}</div>
        </div>
        <div className="admin-card">
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
            High Severity Risks
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, marginTop: 6, color: 'var(--accent-rose)' }}>
            {highSeverityCount}
          </div>
        </div>
        <div className="admin-card">
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
            Flagged This Week
          </div>
          <div
            style={{
              fontSize: 28,
              fontWeight: 800,
              marginTop: 6,
              color: 'var(--accent-gold-text)'
            }}
          >
            {recentCount}
          </div>
        </div>
      </div>

      {filteredAnomalies.length === 0 ? (
        <div
          className="admin-card"
          style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}
        >
          All behavioral watchdog heuristics look clean under this filter.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {filteredAnomalies.map(anomaly => (
            <AnomalyAlertCard
              key={anomaly.id}
              anomaly={anomaly}
              onInvestigate={setSelectedAnomaly}
              onDismiss={target => {
                setDismissTarget(target);
                setDismissReason('');
              }}
            />
          ))}
        </div>
      )}

      {selectedAnomaly && (
        <InvestigateAnomalyModal
          anomaly={selectedAnomaly}
          onClose={() => setSelectedAnomaly(null)}
          onRequestSuspendShop={shopId => {
            setSelectedAnomaly(null);
            setConfirmSuspendShopId(shopId);
          }}
        />
      )}

      {dismissTarget && (
        <DismissAnomalyModal
          anomaly={dismissTarget}
          reason={dismissReason}
          loading={loading}
          onReasonChange={setDismissReason}
          onClose={() => setDismissTarget(null)}
          onConfirm={() => void handleDismiss()}
        />
      )}

      {confirmSuspendShopId && (
        <ConfirmSuspendShopModal
          shopName={suspendTargetShop?.name || confirmSuspendShopId}
          onCancel={() => setConfirmSuspendShopId(null)}
          onConfirm={() => {
            const targetId = confirmSuspendShopId;
            setConfirmSuspendShopId(null);
            onSuspendShopRequest(targetId);
          }}
        />
      )}
    </div>
  );
}
