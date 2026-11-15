import React from 'react';
import type { Shop, Profile, QueueEntry, SupportTicket, AuditLog } from '@quickcut/shared';

interface OverviewProps {
  shops: Shop[];
  profiles: Profile[];
  queueEntries: QueueEntry[];
  tickets: SupportTicket[];
  logs: AuditLog[];
  realtimeConnected: boolean;
  onNavigate: (tabId: 'overview' | 'shops' | 'accounts' | 'activity' | 'fraud' | 'tickets' | 'settings' | 'logs') => void;
}

export default function Overview({
  shops,
  profiles,
  queueEntries,
  tickets,
  logs,
  realtimeConnected,
  onNavigate
}: OverviewProps) {
  const pendingShops = shops.filter((s) => s.status === 'pending');
  const activeShops = shops.filter((s) => s.status === 'approved');
  const customerCount = profiles.filter((p) => p.role === 'customer').length;
  const staffCount = profiles.filter((p) => p.role === 'staff' || p.role === 'owner').length;
  const activeQueues = queueEntries.filter((e) => e.status === 'waiting' || e.status === 'in_service').length;
  const completedCuts = queueEntries.filter((e) => e.status === 'completed').length;
  const openTickets = tickets.filter((t) => t.status === 'open' || t.status === 'in_progress');

  // Quick Anomalies calculation for count
  const rapidCompletions = queueEntries.filter((e) => {
    if (e.status === 'completed' && e.checked_in_at && e.completed_at) {
      const diff = (new Date(e.completed_at).getTime() - new Date(e.checked_in_at).getTime()) / 1000;
      return diff < 60 && diff >= 0;
    }
    return false;
  }).length;

  return (
    <div>
      {/* Welcome Banner */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 24,
          flexWrap: 'wrap',
          gap: 16
        }}
      >
        <div>
          <h2 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-primary)' }}>
            Platform Overview & Executive Summary
          </h2>
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 2 }}>
            Real-time status of the QuickCut barbershop network, customer queues, and administrative operations.
          </p>
        </div>

        {/* Realtime Status Pill */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: '#FFFFFF',
            border: '1px solid var(--border-color)',
            padding: '7px 16px',
            borderRadius: 20,
            boxShadow: 'var(--shadow-sm)'
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: realtimeConnected ? 'var(--accent-green)' : 'var(--accent-amber)'
            }}
          />
          <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)' }}>
            {realtimeConnected ? 'Network Live Stream Connected' : 'Connecting to Stream...'}
          </span>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="stats-grid">
        {/* Shops */}
        <div
          className="admin-card admin-card-hover"
          style={{ cursor: 'pointer' }}
          onClick={() => onNavigate('shops')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
              Network Barbershops
            </span>
            <span style={{ fontSize: 13, color: 'var(--accent-gold)' }}>→</span>
          </div>
          <p style={{ fontSize: 28, fontWeight: 800, color: 'var(--text-primary)', marginTop: 6 }}>
            {shops.length}
          </p>
          <div style={{ fontSize: 12, marginTop: 4 }}>
            {pendingShops.length > 0 ? (
              <span style={{ color: 'var(--accent-amber)', fontWeight: 600 }}>
                • {pendingShops.length} Pending Approval
              </span>
            ) : (
              <span style={{ color: 'var(--accent-green)', fontWeight: 600 }}>
                ✓ {activeShops.length} Active Partners
              </span>
            )}
          </div>
        </div>

        {/* Live Queues */}
        <div
          className="admin-card admin-card-hover"
          style={{ cursor: 'pointer' }}
          onClick={() => onNavigate('activity')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
              Active Queue Traffic
            </span>
            <span style={{ fontSize: 13, color: 'var(--accent-gold)' }}>→</span>
          </div>
          <p style={{ fontSize: 28, fontWeight: 800, color: 'var(--accent-gold)', marginTop: 6 }}>
            {activeQueues}
          </p>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
            Clients currently waiting or in chair
          </p>
        </div>

        {/* Completed Services */}
        <div
          className="admin-card admin-card-hover"
          style={{ cursor: 'pointer' }}
          onClick={() => onNavigate('activity')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
              Fulfilled Haircuts
            </span>
            <span style={{ fontSize: 13, color: 'var(--accent-gold)' }}>→</span>
          </div>
          <p style={{ fontSize: 28, fontWeight: 800, color: 'var(--accent-green)', marginTop: 6 }}>
            {completedCuts}
          </p>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
            Total completed customer visits
          </p>
        </div>

        {/* User Directory */}
        <div
          className="admin-card admin-card-hover"
          style={{ cursor: 'pointer' }}
          onClick={() => onNavigate('accounts')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
              Platform Accounts
            </span>
            <span style={{ fontSize: 13, color: 'var(--accent-gold)' }}>→</span>
          </div>
          <p style={{ fontSize: 28, fontWeight: 800, color: 'var(--text-primary)', marginTop: 6 }}>
            {profiles.length}
          </p>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
            {customerCount} Clients • {staffCount} Staff/Owners
          </p>
        </div>

        {/* Watchdog Flags */}
        <div
          className="admin-card admin-card-hover"
          style={{ cursor: 'pointer' }}
          onClick={() => onNavigate('fraud')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
              Watchdog Alerts
            </span>
            <span style={{ fontSize: 13, color: 'var(--accent-gold)' }}>→</span>
          </div>
          <p
            style={{
              fontSize: 28,
              fontWeight: 800,
              color: rapidCompletions > 0 ? 'var(--accent-rose)' : 'var(--accent-green)',
              marginTop: 6
            }}
          >
            {rapidCompletions}
          </p>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
            {rapidCompletions > 0 ? 'Heuristic flags flagged' : '✓ All metrics within baseline'}
          </p>
        </div>

        {/* Support Inquiries */}
        <div
          className="admin-card admin-card-hover"
          style={{ cursor: 'pointer' }}
          onClick={() => onNavigate('tickets')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
              Open Inquiries
            </span>
            <span style={{ fontSize: 13, color: 'var(--accent-gold)' }}>→</span>
          </div>
          <p
            style={{
              fontSize: 28,
              fontWeight: 800,
              color: openTickets.length > 0 ? 'var(--accent-amber)' : 'var(--accent-green)',
              marginTop: 6
            }}
          >
            {openTickets.length}
          </p>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
            Partner & customer support requests
          </p>
        </div>
      </div>

      {/* Two Column Layout: Quick Actions & Recent Platform Log Highlights */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 20 }}>
        {/* Quick Action Shortcuts */}
        <div className="admin-card">
          <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 6 }}>
            Administrative Shortcuts
          </h3>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16 }}>
            Frequently accessed governance actions and oversight workflows.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {pendingShops.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('shops')}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  background: 'var(--accent-amber-bg)',
                  border: '1px solid var(--accent-amber-border)',
                  color: '#92400E',
                  padding: '12px 16px',
                  borderRadius: 8,
                  fontSize: 13,
                  fontWeight: 700,
                  textAlign: 'left'
                }}
              >
                <span>Review {pendingShops.length} Pending Shop Applications</span>
                <span>Review →</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate('accounts')}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: '#FAFAF8',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
                padding: '12px 16px',
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 600,
                textAlign: 'left'
              }}
            >
              <span>Provision Partner or Staff Account</span>
              <span style={{ color: 'var(--accent-gold)' }}>+ Create →</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('fraud')}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: '#FAFAF8',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
                padding: '12px 16px',
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 600,
                textAlign: 'left'
              }}
            >
              <span>Run Watchdog Heuristic Scan</span>
              <span style={{ color: 'var(--accent-gold)' }}>Inspect →</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('settings')}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: '#FAFAF8',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
                padding: '12px 16px',
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 600,
                textAlign: 'left'
              }}
            >
              <span>Manage System Queue & Maintenance Policies</span>
              <span style={{ color: 'var(--accent-gold)' }}>Configure →</span>
            </button>
          </div>
        </div>

        {/* Recent Audit Trail Preview */}
        <div className="admin-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)' }}>
              Recent Security Audit Events
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('logs')}
              style={{ background: 'transparent', color: 'var(--accent-gold)', fontSize: 12.5, fontWeight: 700 }}
            >
              View Full Trail →
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {logs.slice(0, 5).map((log) => (
              <div
                key={log.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  background: '#FAFAF8',
                  border: '1px solid var(--border-color)',
                  borderRadius: 8,
                  padding: '10px 14px',
                  fontSize: 12.5
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                    {log.action}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                    Target: {log.entity_type} {log.entity_id ? `(${log.entity_id.slice(0, 8)}...)` : ''}
                  </div>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', textAlign: 'right' }}>
                  {new Date(log.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
