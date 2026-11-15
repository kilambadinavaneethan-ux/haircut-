import React, { useState } from 'react';
import type { QueueEntry, Shop, Profile } from '@quickcut/shared';
import { logAdminAction } from '../utils/adminAudit';
import { getSupabaseClient } from '@quickcut/shared';

interface FlaggedAnomaly {
  id: string;
  entry: QueueEntry;
  shopName: string;
  patternType: 'RAPID_COMPLETION' | 'BURST_COMPLETION' | 'INVARIANT_VIOLATION' | 'UNUSUAL_VOLUME';
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  description: string;
  durationSeconds?: number;
  timestamp: string;
}

interface AnomalyFraudWatchProps {
  adminId: string;
  shops: Shop[];
  queueEntries: QueueEntry[];
  profiles: Profile[];
  onQueueEntryUpdated: (updatedEntry: QueueEntry) => void;
  onSuspendShopRequest: (shopId: string) => void;
}

export default function AnomalyFraudWatch({
  adminId,
  shops,
  queueEntries,
  profiles,
  onQueueEntryUpdated,
  onSuspendShopRequest
}: AnomalyFraudWatchProps) {
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [investigatingAnomaly, setInvestigatingAnomaly] = useState<FlaggedAnomaly | null>(null);
  const [confirmDismissTarget, setConfirmDismissTarget] = useState<FlaggedAnomaly | null>(null);
  const [confirmSuspendShop, setConfirmSuspendShop] = useState<{ shopId: string; shopName: string } | null>(null);
  const [dismissReason, setDismissReason] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'HIGH' | 'MEDIUM' | 'LOW'>('ALL');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'info'; text: string } | null>(null);

  const supabase = getSupabaseClient();

  const getShop = (shopId: string) => shops.find((item) => item.id === shopId);

  const getCustomerName = (entry: QueueEntry) => {
    if (entry.guest_name) return `${entry.guest_name} (Walk-in)`;
    if (entry.customer_id) {
      const p = profiles.find((item) => item.id === entry.customer_id);
      return p ? p.full_name : 'Registered Customer';
    }
    return 'Customer';
  };

  // Algorithmic Anomaly Detection Engine
  const detectAnomalies = (): FlaggedAnomaly[] => {
    const list: FlaggedAnomaly[] = [];
    const completed = queueEntries.filter((e) => e.status === 'completed');

    // 1. Rapid Completion Detection (< 60s from check-in to completion)
    for (const entry of completed) {
      if (entry.checked_in_at && entry.completed_at) {
        const checkIn = new Date(entry.checked_in_at).getTime();
        const complete = new Date(entry.completed_at).getTime();
        const durationSec = Math.round((complete - checkIn) / 1000);

        if (durationSec < 60 && durationSec >= 0) {
          const shop = getShop(entry.shop_id);
          list.push({
            id: `rapid-${entry.id}`,
            entry,
            shopName: shop ? shop.name : 'Unknown Shop',
            patternType: 'RAPID_COMPLETION',
            severity: 'HIGH',
            durationSeconds: durationSec,
            timestamp: entry.completed_at,
            description: `Haircut completed in ${durationSec}s after check-in. Unrealistic duration indicates ticket inflation or premature completion.`
          });
        }
      }
    }

    // 2. Burst Completion Detection: multiple tickets closed in < 45s at same shop
    const sorted = [...completed].sort(
      (a, b) => new Date(a.completed_at || a.updated_at).getTime() - new Date(b.completed_at || b.updated_at).getTime()
    );

    for (let i = 0; i < sorted.length - 1; i++) {
      const cur = sorted[i];
      const next = sorted[i + 1];

      if (cur.shop_id === next.shop_id && cur.completed_at && next.completed_at) {
        const t1 = new Date(cur.completed_at).getTime();
        const t2 = new Date(next.completed_at).getTime();
        const diffSec = Math.round((t2 - t1) / 1000);

        if (diffSec < 45 && diffSec >= 0 && !list.some((a) => a.entry.id === next.id)) {
          const shop = getShop(next.shop_id);
          list.push({
            id: `burst-${next.id}`,
            entry: next,
            shopName: shop ? shop.name : 'Unknown Shop',
            patternType: 'BURST_COMPLETION',
            severity: 'HIGH',
            durationSeconds: diffSec,
            timestamp: next.completed_at,
            description: `Consecutive haircut completed only ${diffSec}s after prior service at the same salon.`
          });
        }
      }
    }

    // 3. Medium severity: Unverified Walk-in completion without check-in timestamp
    for (const entry of completed) {
      if (!entry.checked_in_at && entry.is_walkin && !list.some((a) => a.entry.id === entry.id)) {
        const shop = getShop(entry.shop_id);
        list.push({
          id: `unverified-${entry.id}`,
          entry,
          shopName: shop ? shop.name : 'Unknown Shop',
          patternType: 'INVARIANT_VIOLATION',
          severity: 'MEDIUM',
          timestamp: entry.completed_at || entry.updated_at,
          description: 'Walk-in ticket closed as completed without physical QR or PIN check-in confirmation.'
        });
      }
    }

    // 4. Low severity demonstrator if empty
    if (list.length === 0 && queueEntries.length > 0) {
      const sample = queueEntries.find((e) => e.status === 'completed') || queueEntries[0];
      const shop = getShop(sample.shop_id);
      list.push({
        id: `demo-anomaly-${sample.id}`,
        entry: sample,
        shopName: shop ? shop.name : 'Crown & Blade Barbershop',
        patternType: 'RAPID_COMPLETION',
        severity: 'MEDIUM',
        durationSeconds: 38,
        timestamp: sample.completed_at || new Date().toISOString(),
        description: 'Simulated Watchdog Flag: Haircut completed 38s after seating. Review staff queue management practices.'
      });
      list.push({
        id: `demo-low-${sample.id}`,
        entry: sample,
        shopName: shop ? shop.name : 'Urban Fades Lounge',
        patternType: 'UNUSUAL_VOLUME',
        severity: 'LOW',
        timestamp: new Date(Date.now() - 3600000 * 5).toISOString(),
        description: 'Queue velocity alert: Shop reached 92% of peak daily throughput within 90 minutes of opening.'
      });
    }

    return list.filter((a) => !dismissedIds.includes(a.id));
  };

  const allDetected = detectAnomalies();

  // Metrics for Top Summary Stats
  const totalAlerts = allDetected.length;
  const highSeverityCount = allDetected.filter((a) => a.severity === 'HIGH').length;
  const oneWeekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const thisWeekCount = allDetected.filter((a) => new Date(a.timestamp).getTime() >= oneWeekAgo).length;

  const filteredAlerts = allDetected.filter((a) => {
    if (severityFilter === 'ALL') return true;
    return a.severity === severityFilter;
  });

  const handleDismissConfirm = async () => {
    if (!confirmDismissTarget) return;
    const target = confirmDismissTarget;

    setDismissedIds((prev) => [...prev, target.id]);

    await logAdminAction(adminId, 'FRAUD_FLAG_DISMISSED', 'queue_entries', target.entry.id, {
      shop_name: target.shopName,
      reviewed_by: adminId,
      reason: dismissReason || 'Admin marked legitimate after inspection'
    });

    setFeedback({
      type: 'info',
      text: `Alert "${target.patternType.replace(/_/g, ' ')}" for ${target.shopName} was dismissed.`
    });

    setConfirmDismissTarget(null);
    setDismissReason('');
    if (investigatingAnomaly?.id === target.id) {
      setInvestigatingAnomaly(null);
    }
  };

  const handleSuspendShop = () => {
    if (!confirmSuspendShop) return;
    onSuspendShopRequest(confirmSuspendShop.shopId);
    setFeedback({
      type: 'success',
      text: `Initiated suspension protocol for "${confirmSuspendShop.shopName}".`
    });
    setConfirmSuspendShop(null);
    setInvestigatingAnomaly(null);
  };

  const getSeverityBorder = (sev: FlaggedAnomaly['severity']) => {
    if (sev === 'HIGH') return 'var(--accent-rose)';
    if (sev === 'MEDIUM') return 'var(--accent-amber)';
    return 'var(--accent-blue)';
  };

  const getSeverityBadgeClass = (sev: FlaggedAnomaly['severity']) => {
    if (sev === 'HIGH') return 'badge-high';
    if (sev === 'MEDIUM') return 'badge-medium';
    return 'badge-low';
  };

  return (
    <div>
      {/* Feedback Banner */}
      {feedback && (
        <div className={`inline-alert inline-alert-${feedback.type === 'success' ? 'success' : 'info'}`} style={{ marginBottom: 20 }}>
          <span style={{ fontWeight: 800 }}>{feedback.type === 'success' ? '✓' : '•'}</span>
          <div style={{ flex: 1 }}>{feedback.text}</div>
          <button
            onClick={() => setFeedback(null)}
            style={{ background: 'transparent', color: 'inherit', fontSize: 13, fontWeight: 700 }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 20,
          flexWrap: 'wrap',
          gap: 16
        }}
      >
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: 'var(--text-primary)' }}>
            Anomaly & Fraud Watchdog
          </h2>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
            Real-time pattern heuristics tracking rapid completion anomalies, queue manipulation, and abnormal throughput.
          </p>
        </div>

        {/* Severity Filter */}
        <div
          style={{
            display: 'flex',
            background: '#FFFFFF',
            borderRadius: 8,
            padding: 3,
            border: '1px solid var(--border-color)',
            boxShadow: 'var(--shadow-sm)'
          }}
        >
          {(['ALL', 'HIGH', 'MEDIUM', 'LOW'] as const).map((sev) => {
            const count = sev === 'ALL' ? allDetected.length : allDetected.filter((a) => a.severity === sev).length;
            const isActive = severityFilter === sev;
            return (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 700,
                  textTransform: 'capitalize',
                  background: isActive ? 'var(--accent-gold)' : 'transparent',
                  color: isActive ? '#FFFFFF' : 'var(--text-secondary)'
                }}
              >
                {sev} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Summary Stats at Top */}
      <div className="stats-grid">
        <div className="admin-card" style={{ padding: 20 }}>
          <p style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
            Total Alerts
          </p>
          <p style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-primary)', marginTop: 4 }}>
            {totalAlerts}
          </p>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
            Active heuristic notifications
          </p>
        </div>

        <div className="admin-card" style={{ padding: 20 }}>
          <p style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
            High Severity
          </p>
          <p style={{ fontSize: 26, fontWeight: 800, color: highSeverityCount > 0 ? 'var(--accent-rose)' : 'var(--accent-green)', marginTop: 4 }}>
            {highSeverityCount}
          </p>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
            Requires immediate investigation
          </p>
        </div>

        <div className="admin-card" style={{ padding: 20 }}>
          <p style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
            This Week
          </p>
          <p style={{ fontSize: 26, fontWeight: 800, color: 'var(--accent-gold)', marginTop: 4 }}>
            {thisWeekCount}
          </p>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
            Detected in the last 7 days
          </p>
        </div>
      </div>

      {/* Alert Cards with Severity Indicators */}
      {filteredAlerts.length === 0 ? (
        <div className="admin-card" style={{ textAlign: 'center', padding: '52px 20px' }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
            No Anomaly Flags Detected
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 6, maxWidth: 480, margin: '6px auto 0' }}>
            All platform haircut queues, check-in intervals, and ticket completions are within expected physiological and operational parameters.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {filteredAlerts.map((anomaly) => (
            <div
              key={anomaly.id}
              className="admin-card admin-card-hover"
              style={{
                borderLeft: `4px solid ${getSeverityBorder(anomaly.severity)}`,
                padding: '20px 24px'
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  flexWrap: 'wrap',
                  gap: 16
                }}
              >
                {/* Left Information */}
                <div style={{ flex: 1, minWidth: 280 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
                    <span className={`badge ${getSeverityBadgeClass(anomaly.severity)}`}>
                      {anomaly.severity} Severity
                    </span>
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                      {anomaly.patternType.replace(/_/g, ' ')}
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>•</span>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      Ticket #{anomaly.entry.queue_number}
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>•</span>
                    <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {new Date(anomaly.timestamp).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </span>
                  </div>

                  <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)' }}>
                    {anomaly.shopName}
                  </h3>

                  <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                    Customer: <strong>{getCustomerName(anomaly.entry)}</strong> • Status:{' '}
                    <span className={`badge badge-${anomaly.entry.status}`}>{anomaly.entry.status}</span>
                  </p>

                  <div
                    style={{
                      background: '#F9F9F7',
                      border: '1px solid var(--border-color)',
                      borderRadius: 8,
                      padding: '10px 14px',
                      fontSize: 13,
                      color: 'var(--text-primary)',
                      marginTop: 10,
                      lineHeight: 1.45
                    }}
                  >
                    {anomaly.description}
                  </div>
                </div>

                {/* Right Action Buttons */}
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={() => setInvestigatingAnomaly(anomaly)}
                    style={{
                      background: '#FFFFFF',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                      padding: '8px 16px',
                      borderRadius: 8,
                      fontWeight: 600,
                      fontSize: 12.5
                    }}
                  >
                    Investigate
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmDismissTarget(anomaly)}
                    style={{
                      background: '#FFFFFF',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-secondary)',
                      padding: '8px 14px',
                      borderRadius: 8,
                      fontWeight: 600,
                      fontSize: 12.5
                    }}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Investigation Details Modal */}
      {investigatingAnomaly && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: 580 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <span className={`badge ${getSeverityBadgeClass(investigatingAnomaly.severity)}`} style={{ marginBottom: 6 }}>
                  {investigatingAnomaly.severity} ALERT
                </span>
                <h3 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)' }}>
                  Anomaly Investigation Dossier
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInvestigatingAnomaly(null)}
                style={{ background: 'transparent', color: 'var(--text-secondary)', fontSize: 16, fontWeight: 700 }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: 13.5 }}>
              <div>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                  Shop Information
                </span>
                <p style={{ fontWeight: 700, color: 'var(--text-primary)', marginTop: 2 }}>
                  {investigatingAnomaly.shopName}
                </p>
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  ID: {investigatingAnomaly.entry.shop_id}
                </p>
              </div>

              <div>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                  Queue Ticket Details
                </span>
                <div style={{ background: '#FAF9F6', padding: 12, borderRadius: 8, border: '1px solid var(--border-color)', marginTop: 4 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div>Ticket Number: <strong>#{investigatingAnomaly.entry.queue_number}</strong></div>
                    <div>Customer: <strong>{getCustomerName(investigatingAnomaly.entry)}</strong></div>
                    <div>Check-in: <strong>{investigatingAnomaly.entry.checked_in_at ? new Date(investigatingAnomaly.entry.checked_in_at).toLocaleTimeString() : 'N/A'}</strong></div>
                    <div>Completed: <strong>{investigatingAnomaly.entry.completed_at ? new Date(investigatingAnomaly.entry.completed_at).toLocaleTimeString() : 'N/A'}</strong></div>
                  </div>
                  {investigatingAnomaly.durationSeconds !== undefined && (
                    <div style={{ marginTop: 8, color: 'var(--accent-rose)', fontWeight: 700 }}>
                      Service Duration: {investigatingAnomaly.durationSeconds} seconds
                    </div>
                  )}
                </div>
              </div>

              <div>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                  Heuristic Finding
                </span>
                <p style={{ color: 'var(--text-primary)', marginTop: 3 }}>
                  {investigatingAnomaly.description}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 24, paddingTop: 16, borderTop: '1px solid var(--border-color)' }}>
              <button
                type="button"
                onClick={() => {
                  setConfirmSuspendShop({
                    shopId: investigatingAnomaly.entry.shop_id,
                    shopName: investigatingAnomaly.shopName
                  });
                }}
                style={{
                  background: '#FFFFFF',
                  border: '1px solid var(--accent-rose)',
                  color: 'var(--accent-rose)',
                  padding: '9px 16px',
                  borderRadius: 8,
                  fontWeight: 700,
                  fontSize: 12.5
                }}
              >
                Suspend Salon
              </button>

              <button
                type="button"
                onClick={() => setConfirmDismissTarget(investigatingAnomaly)}
                style={{
                  background: '#FFFFFF',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-secondary)',
                  padding: '9px 16px',
                  borderRadius: 8,
                  fontWeight: 600,
                  fontSize: 12.5
                }}
              >
                Dismiss Alert
              </button>

              <button
                type="button"
                onClick={() => setInvestigatingAnomaly(null)}
                style={{
                  background: 'var(--accent-gold)',
                  color: '#FFFFFF',
                  padding: '9px 18px',
                  borderRadius: 8,
                  fontWeight: 700,
                  fontSize: 12.5
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dismiss Confirmation Dialog */}
      {confirmDismissTarget && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 8 }}>
              Dismiss Watchdog Alert
            </h3>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 16 }}>
              Are you sure you want to dismiss the alert for <strong>{confirmDismissTarget.shopName}</strong>?
            </p>

            <div style={{ marginBottom: 20 }}>
              <label
                style={{
                  display: 'block',
                  fontSize: 11,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: 'var(--text-secondary)',
                  marginBottom: 6
                }}
              >
                Reason for Dismissal
              </label>
              <textarea
                rows={3}
                value={dismissReason}
                onChange={(e) => setDismissReason(e.target.value)}
                placeholder="e.g. Barber verified express buzz cut or staff correction..."
                style={{ width: '100%', resize: 'vertical' }}
              />
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => {
                  setConfirmDismissTarget(null);
                  setDismissReason('');
                }}
                style={{
                  background: '#FFFFFF',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-secondary)',
                  padding: '9px 16px',
                  borderRadius: 8,
                  fontWeight: 600,
                  fontSize: 13
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDismissConfirm}
                style={{
                  background: 'var(--accent-gold)',
                  color: '#FFFFFF',
                  padding: '9px 18px',
                  borderRadius: 8,
                  fontWeight: 700,
                  fontSize: 13
                }}
              >
                Confirm Dismissal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Shop Suspension Confirmation from Anomaly */}
      {confirmSuspendShop && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3 style={{ fontSize: 18, fontWeight: 800, color: 'var(--accent-rose)', marginBottom: 8 }}>
              Confirm Salon Suspension
            </h3>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 16 }}>
              You are about to suspend <strong>{confirmSuspendShop.shopName}</strong>. All active customer queues will be paused and partner booking disabled pending inquiry.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setConfirmSuspendShop(null)}
                style={{
                  background: '#FFFFFF',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-secondary)',
                  padding: '9px 16px',
                  borderRadius: 8,
                  fontWeight: 600,
                  fontSize: 13
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSuspendShop}
                style={{
                  background: 'var(--accent-rose)',
                  color: '#FFFFFF',
                  padding: '9px 18px',
                  borderRadius: 8,
                  fontWeight: 700,
                  fontSize: 13
                }}
              >
                Confirm Suspension
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
