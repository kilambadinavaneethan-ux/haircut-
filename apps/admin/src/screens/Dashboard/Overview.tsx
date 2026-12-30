import React from 'react';
import {
  computeCustomerDemographics,
  type AuditLog,
  type Profile,
  type QueueEntry,
  type Shop,
  type SupportTicket
} from '@quickcut/shared';
import { AdminNavigationTab } from '../../utils/anomalyDetector';
import { OverviewBottomPanels } from './OverviewBottomPanels';

interface OverviewProps {
  shops: Shop[];
  profiles: Profile[];
  queueEntries: QueueEntry[];
  tickets: SupportTicket[];
  logs: AuditLog[];
  realtimeConnected: boolean;
  onNavigate: (tabId: AdminNavigationTab) => void;
}

export function Overview({
  shops,
  profiles,
  queueEntries,
  tickets,
  logs,
  realtimeConnected,
  onNavigate
}: OverviewProps) {
  const pendingShops = shops.filter(s => s.status === 'pending');
  const activeShops = shops.filter(s => s.status === 'approved');
  const suspendedShops = shops.filter(s => s.status === 'suspended');
  const menSalons = shops.filter(s => s.salon_type === 'men').length;
  const womenSalons = shops.filter(s => s.salon_type === 'women').length;
  const unisexSalons = shops.filter(s => s.salon_type === 'unisex').length;
  const unclassifiedSalons = shops.filter(s => !s.salon_type).length;
  const customerCount = profiles.filter(p => p.role === 'customer').length;
  const demographics = computeCustomerDemographics(profiles);
  const staffCount = profiles.filter(p => p.role === 'staff' || p.role === 'owner').length;
  const activeQueues = queueEntries.filter(
    e => e.status === 'waiting' || e.status === 'called' || e.status === 'in_service'
  ).length;
  const completedCuts = queueEntries.filter(e => e.status === 'completed').length;
  const onlineEntries = queueEntries.filter(e => !e.is_walkin).length;
  const walkinEntries = queueEntries.filter(e => e.is_walkin).length;
  const cancelledCount = queueEntries.filter(e => e.status === 'cancelled').length;
  const noShowCount = queueEntries.filter(e => e.status === 'no_show').length;
  const openTickets = tickets.filter(t => t.status === 'open' || t.status === 'in_progress');
  const regionMap = shops.reduce<Record<string, number>>((acc, s) => {
    const key = [s.city, s.district].filter(Boolean).join(', ') || 'Unassigned Region';
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  const topRegions = Object.entries(regionMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  const rapidCompletions = queueEntries.filter(e => {
    if (e.status === 'completed' && e.checked_in_at && e.completed_at) {
      const diff =
        (new Date(e.completed_at).getTime() - new Date(e.checked_in_at).getTime()) / 1000;
      return diff < 60 && diff >= 0;
    }
    return false;
  }).length;

  return (
    <div>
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
            Real-time status of the Trimmly salon network, customer queues, and administrative
            operations.
          </p>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: 'var(--bg-card)',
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

      <div className="stats-grid">
        <div
          className="admin-card admin-card-hover"
          style={{ cursor: 'pointer' }}
          onClick={() => onNavigate('shops')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: 'var(--text-secondary)'
              }}
            >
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
          <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 6 }}>
            Men {menSalons} • Women {womenSalons} • Unisex {unisexSalons} • Unclassified{' '}
            {unclassifiedSalons}
          </div>
        </div>

        <div
          className="admin-card admin-card-hover"
          style={{ cursor: 'pointer' }}
          onClick={() => onNavigate('activity')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: 'var(--text-secondary)'
              }}
            >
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

        <div
          className="admin-card admin-card-hover"
          style={{ cursor: 'pointer' }}
          onClick={() => onNavigate('activity')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: 'var(--text-secondary)'
              }}
            >
              Fulfilled Haircuts
            </span>
            <span style={{ fontSize: 13, color: 'var(--accent-gold)' }}>→</span>
          </div>
          <p style={{ fontSize: 28, fontWeight: 800, color: 'var(--accent-green)', marginTop: 6 }}>
            {completedCuts}
          </p>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
            {onlineEntries} online • {walkinEntries} walk-in • {cancelledCount} cancelled •{' '}
            {noShowCount} no-show
          </p>
        </div>

        <div className="admin-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: 'var(--text-secondary)'
              }}
            >
              Regions &amp; Suspended
            </span>
          </div>
          <p style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', marginTop: 8 }}>
            {suspendedShops.length} suspended shops
          </p>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
            {topRegions.map(([region, count]) => `${region}: ${count}`).join(' · ') || 'No regions'}
          </p>
        </div>

        <div
          className="admin-card admin-card-hover"
          style={{ cursor: 'pointer' }}
          onClick={() => onNavigate('accounts')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: 'var(--text-secondary)'
              }}
            >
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

        <div
          className="admin-card admin-card-hover"
          style={{ cursor: 'pointer' }}
          onClick={() => onNavigate('fraud')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: 'var(--text-secondary)'
              }}
            >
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

        <div
          className="admin-card admin-card-hover"
          style={{ cursor: 'pointer' }}
          onClick={() => onNavigate('tickets')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: 'var(--text-secondary)'
              }}
            >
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
            Partner &amp; customer support requests
          </p>
        </div>
      </div>

      {/* Customer Demographics */}
      <div className="admin-card" style={{ marginTop: 16 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 12
          }}
        >
          <div>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
              Customer Demographics
            </h3>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
              Total Customers: {demographics.total}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-outline"
            style={{ fontSize: 12, padding: '6px 12px' }}
            onClick={() => onNavigate('activity')}
          >
            View Analytics →
          </button>
        </div>

        {demographics.total === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            No customer registrations yet.
          </p>
        ) : (
          <>
            <div
              className="stack-grid"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 12,
                marginBottom: 12
              }}
            >
              <div>
                <span style={{ fontSize: 12, color: '#2563EB', fontWeight: 700 }}>● Male</span>
                <p
                  style={{
                    fontSize: 20,
                    fontWeight: 800,
                    color: 'var(--text-primary)',
                    marginTop: 2
                  }}
                >
                  {demographics.male}
                </p>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {demographics.malePct}%
                </span>
              </div>
              <div>
                <span style={{ fontSize: 12, color: '#7C3AED', fontWeight: 700 }}>● Female</span>
                <p
                  style={{
                    fontSize: 20,
                    fontWeight: 800,
                    color: 'var(--text-primary)',
                    marginTop: 2
                  }}
                >
                  {demographics.female}
                </p>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {demographics.femalePct}%
                </span>
              </div>
              <div>
                <span style={{ fontSize: 12, color: '#6B7280', fontWeight: 700 }}>
                  ● Unspecified
                </span>
                <p
                  style={{
                    fontSize: 20,
                    fontWeight: 800,
                    color: 'var(--text-primary)',
                    marginTop: 2
                  }}
                >
                  {demographics.unspecified}
                </p>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {demographics.unspecifiedPct}%
                </span>
              </div>
            </div>
            <div
              style={{
                display: 'flex',
                height: 8,
                borderRadius: 4,
                overflow: 'hidden',
                background: 'var(--border-color)'
              }}
            >
              {demographics.male > 0 ? (
                <div style={{ flex: demographics.male, background: '#2563EB' }} />
              ) : null}
              {demographics.female > 0 ? (
                <div style={{ flex: demographics.female, background: '#7C3AED' }} />
              ) : null}
              {demographics.unspecified > 0 ? (
                <div style={{ flex: demographics.unspecified, background: '#6B7280' }} />
              ) : null}
            </div>
          </>
        )}
      </div>

      <OverviewBottomPanels
        pendingShopsCount={pendingShops.length}
        logs={logs}
        onNavigate={onNavigate}
      />
    </div>
  );
}
