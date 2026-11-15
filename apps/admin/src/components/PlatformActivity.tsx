import React, { useState, useEffect } from 'react';
import type { QueueEntry, Shop, Service, Profile } from '@quickcut/shared';

interface PlatformActivityProps {
  shops: Shop[];
  queueEntries: QueueEntry[];
  services: Service[];
  profiles: Profile[];
  realtimeConnected: boolean;
}

interface TimelineEvent {
  id: string;
  type: 'QUEUE_JOIN' | 'SERVICE_COMPLETE' | 'QR_CHECKIN' | 'SHOP_UPDATE' | 'SYSTEM';
  title: string;
  description: string;
  timestamp: string;
  shopName: string;
}

export default function PlatformActivity({
  shops,
  queueEntries,
  services,
  profiles,
  realtimeConnected
}: PlatformActivityProps) {
  const [selectedEventType, setSelectedEventType] = useState<'ALL' | 'QUEUE_JOIN' | 'SERVICE_COMPLETE' | 'QR_CHECKIN' | 'SHOP_UPDATE'>('ALL');
  const [selectedShopId, setSelectedShopId] = useState<string>('all');
  const [activeViewMode, setActiveViewMode] = useState<'timeline' | 'live_queues' | 'completed'>('timeline');
  const [secondsAgo, setSecondsAgo] = useState(0);

  // Auto-refresh timer ticker
  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsAgo((prev) => (prev >= 60 ? 0 : prev + 1));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const getShopName = (shopId: string) => {
    const s = shops.find((item) => item.id === shopId);
    return s ? s.name : 'Unknown Shop';
  };

  const getServiceName = (serviceId: string) => {
    const s = services.find((item) => item.id === serviceId);
    return s ? s.name : 'Haircut Service';
  };

  const getCustomerName = (entry: QueueEntry) => {
    if (entry.guest_name) return `${entry.guest_name} (Walk-in)`;
    if (entry.customer_id) {
      const p = profiles.find((item) => item.id === entry.customer_id);
      return p ? p.full_name : 'Registered Client';
    }
    return 'Client';
  };

  // Synthesize rich chronological timeline events from platform data
  const generateTimelineEvents = (): TimelineEvent[] => {
    const events: TimelineEvent[] = [];

    // Queue completions
    queueEntries
      .filter((e) => e.status === 'completed' && e.completed_at)
      .forEach((e) => {
        events.push({
          id: `complete-${e.id}`,
          type: 'SERVICE_COMPLETE',
          title: `Service Completed (Ticket #${e.queue_number})`,
          description: `${getCustomerName(e)} completed ${getServiceName(e.service_id)} at ${getShopName(e.shop_id)}.`,
          timestamp: e.completed_at || e.updated_at,
          shopName: getShopName(e.shop_id)
        });
      });

    // QR Check-ins
    queueEntries
      .filter((e) => e.checked_in_at)
      .forEach((e) => {
        events.push({
          id: `checkin-${e.id}`,
          type: 'QR_CHECKIN',
          title: `Physical QR Check-in Verified`,
          description: `${getCustomerName(e)} scanned shop arrival QR code for Ticket #${e.queue_number}.`,
          timestamp: e.checked_in_at!,
          shopName: getShopName(e.shop_id)
        });
      });

    // Queue entries joined
    queueEntries.forEach((e) => {
      events.push({
        id: `join-${e.id}`,
        type: 'QUEUE_JOIN',
        title: `Client Joined Queue (Ticket #${e.queue_number})`,
        description: `${getCustomerName(e)} registered for queue at ${getShopName(e.shop_id)} (${e.is_walkin ? 'Walk-in Kiosk' : 'Mobile Booking'}).`,
        timestamp: e.created_at,
        shopName: getShopName(e.shop_id)
      });
    });

    // Shop updates
    shops.forEach((s) => {
      events.push({
        id: `shop-${s.id}`,
        type: 'SHOP_UPDATE',
        title: `Shop Status: ${s.status.toUpperCase()}`,
        description: `Barbershop "${s.name}" is operating with status ${s.status}. Queue is ${s.is_queue_paused ? 'paused' : 'open'}.`,
        timestamp: s.updated_at || s.created_at,
        shopName: s.name
      });
    });

    // Sort descending
    return events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  };

  const allTimelineEvents = generateTimelineEvents();

  const filteredTimeline = allTimelineEvents.filter((ev) => {
    const matchesType = selectedEventType === 'ALL' || ev.type === selectedEventType;
    const matchesShop = selectedShopId === 'all' || ev.shopName === getShopName(selectedShopId);
    return matchesType && matchesShop;
  });

  const liveEntries = queueEntries.filter(
    (e) =>
      (e.status === 'waiting' || e.status === 'in_service') &&
      (selectedShopId === 'all' || e.shop_id === selectedShopId)
  );

  const completedEntries = queueEntries
    .filter(
      (e) =>
        e.status === 'completed' &&
        (selectedShopId === 'all' || e.shop_id === selectedShopId)
    )
    .sort(
      (a, b) =>
        new Date(b.completed_at || b.updated_at).getTime() -
        new Date(a.completed_at || a.updated_at).getTime()
    );

  const getEventBadge = (type: TimelineEvent['type']) => {
    switch (type) {
      case 'SERVICE_COMPLETE':
        return { label: 'Completed', color: 'var(--accent-green)', bg: 'var(--accent-green-bg)', border: 'var(--accent-green-border)', dot: '✓' };
      case 'QR_CHECKIN':
        return { label: 'QR Verified', color: 'var(--accent-blue)', bg: 'var(--accent-blue-bg)', border: 'var(--accent-blue-border)', dot: '•' };
      case 'QUEUE_JOIN':
        return { label: 'Queue Entry', color: 'var(--accent-amber)', bg: 'var(--accent-amber-bg)', border: 'var(--accent-amber-border)', dot: '→' };
      case 'SHOP_UPDATE':
        return { label: 'Salon Update', color: '#99783D', bg: 'var(--accent-gold-light)', border: 'var(--accent-gold-border)', dot: '▲' };
      default:
        return { label: 'Platform', color: 'var(--text-secondary)', bg: '#F1F1EE', border: 'var(--border-color)', dot: '•' };
    }
  };

  return (
    <div>
      {/* Header and Realtime Auto-refresh Status */}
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
            Global Platform Activity Feed
          </h2>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
            Real-time platform telemetry stream tracking live chair updates, check-ins, and fulfilled appointments.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          {/* Auto-refresh Pulse Indicator */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background: '#FFFFFF',
              border: '1px solid var(--border-color)',
              padding: '6px 14px',
              borderRadius: 20,
              boxShadow: 'var(--shadow-sm)'
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: realtimeConnected ? 'var(--accent-green)' : 'var(--accent-amber)',
                display: 'inline-block'
              }}
            />
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>
              {realtimeConnected ? 'Realtime Live Sync' : 'Syncing...'}
            </span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              ({secondsAgo}s ago)
            </span>
          </div>

          {/* Shop Selector */}
          <select
            value={selectedShopId}
            onChange={(e) => setSelectedShopId(e.target.value)}
            style={{ minWidth: 200 }}
          >
            <option value="all">All Barbershops ({shops.length})</option>
            {shops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* View Mode Selector Tabs */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderBottom: '1px solid var(--border-color)',
          paddingBottom: 12,
          marginBottom: 20,
          flexWrap: 'wrap',
          gap: 12
        }}
      >
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={() => setActiveViewMode('timeline')}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 700,
              background: activeViewMode === 'timeline' ? 'var(--accent-gold)' : 'transparent',
              color: activeViewMode === 'timeline' ? '#FFFFFF' : 'var(--text-secondary)'
            }}
          >
            Activity Timeline Feed ({filteredTimeline.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveViewMode('live_queues')}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 700,
              background: activeViewMode === 'live_queues' ? 'var(--accent-gold)' : 'transparent',
              color: activeViewMode === 'live_queues' ? '#FFFFFF' : 'var(--text-secondary)'
            }}
          >
            Active Chairs & Queues ({liveEntries.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveViewMode('completed')}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 700,
              background: activeViewMode === 'completed' ? 'var(--accent-gold)' : 'transparent',
              color: activeViewMode === 'completed' ? '#FFFFFF' : 'var(--text-secondary)'
            }}
          >
            Completed Services ({completedEntries.length})
          </button>
        </div>

        {/* Filter by Event Type (for timeline) */}
        {activeViewMode === 'timeline' && (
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
            {(['ALL', 'QUEUE_JOIN', 'QR_CHECKIN', 'SERVICE_COMPLETE', 'SHOP_UPDATE'] as const).map((t) => {
              const label =
                t === 'ALL'
                  ? 'All'
                  : t === 'QUEUE_JOIN'
                  ? 'Queues'
                  : t === 'QR_CHECKIN'
                  ? 'Check-ins'
                  : t === 'SERVICE_COMPLETE'
                  ? 'Fulfilled'
                  : 'Salons';
              const isActive = selectedEventType === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setSelectedEventType(t)}
                  style={{
                    padding: '5px 11px',
                    borderRadius: 6,
                    fontSize: 11.5,
                    fontWeight: 700,
                    background: isActive ? 'var(--accent-gold)' : 'transparent',
                    color: isActive ? '#FFFFFF' : 'var(--text-secondary)'
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 1. Timeline View */}
      {activeViewMode === 'timeline' && (
        <div className="admin-card" style={{ padding: '28px 32px' }}>
          {filteredTimeline.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
              No timeline events recorded matching the selected filter.
            </div>
          ) : (
            <div style={{ position: 'relative', paddingLeft: 28 }}>
              {/* Vertical Timeline Spine Line */}
              <div
                style={{
                  position: 'absolute',
                  top: 8,
                  bottom: 8,
                  left: 11,
                  width: 2,
                  background: '#E5E5E0'
                }}
              />

              <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                {filteredTimeline.slice(0, 30).map((ev) => {
                  const badge = getEventBadge(ev.type);

                  return (
                    <div key={ev.id} style={{ position: 'relative', display: 'flex', alignItems: 'flex-start', gap: 14 }}>
                      {/* Timeline Node Icon */}
                      <div
                        style={{
                          position: 'absolute',
                          left: -28,
                          top: 2,
                          width: 24,
                          height: 24,
                          borderRadius: '50%',
                          background: '#FFFFFF',
                          border: `2px solid ${badge.color}`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 11,
                          fontWeight: 800,
                          color: badge.color,
                          boxShadow: 'var(--shadow-sm)'
                        }}
                      >
                        {badge.dot}
                      </div>

                      {/* Content Card */}
                      <div
                        style={{
                          flex: 1,
                          background: '#FAFAF8',
                          border: '1px solid var(--border-color)',
                          borderRadius: 8,
                          padding: '12px 16px'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, flexWrap: 'wrap', gap: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span
                              style={{
                                padding: '2px 7px',
                                borderRadius: 4,
                                fontSize: 10.5,
                                fontWeight: 700,
                                textTransform: 'uppercase',
                                background: badge.bg,
                                color: badge.color,
                                border: `1px solid ${badge.border}`
                              }}
                            >
                              {badge.label}
                            </span>
                            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                              {ev.title}
                            </span>
                          </div>

                          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {new Date(ev.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                          </span>
                        </div>

                        <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                          {ev.description}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. Active Queues Table View */}
      {activeViewMode === 'live_queues' && (
        <div className="admin-card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-responsive">
            <table>
              <thead>
                <tr>
                  <th>Ticket #</th>
                  <th>Shop</th>
                  <th>Customer</th>
                  <th>Service</th>
                  <th>Status</th>
                  <th>QR Check-in</th>
                  <th>Joined Time</th>
                </tr>
              </thead>
              <tbody>
                {liveEntries.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                      No customers are currently waiting in queue or in service chairs.
                    </td>
                  </tr>
                ) : (
                  liveEntries.map((e) => (
                    <tr key={e.id}>
                      <td style={{ fontWeight: 800, color: 'var(--accent-gold)', fontSize: 14 }}>
                        #{e.queue_number}
                      </td>
                      <td style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                        {getShopName(e.shop_id)}
                      </td>
                      <td style={{ color: 'var(--text-primary)' }}>{getCustomerName(e)}</td>
                      <td style={{ color: 'var(--text-secondary)' }}>{getServiceName(e.service_id)}</td>
                      <td>
                        <span className={`badge badge-${e.status}`}>{e.status.replace(/_/g, ' ')}</span>
                      </td>
                      <td>
                        {e.checked_in_at ? (
                          <span style={{ color: 'var(--accent-green)', fontWeight: 700, fontSize: 12 }}>
                            ✓ Verified ({new Date(e.checked_in_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
                          </span>
                        ) : (
                          <span style={{ color: 'var(--accent-amber)', fontSize: 12 }}>
                            Pending Physical Scan
                          </span>
                        )}
                      </td>
                      <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                        {new Date(e.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. Completed Services Stream */}
      {activeViewMode === 'completed' && (
        <div className="admin-card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-responsive">
            <table>
              <thead>
                <tr>
                  <th>Ticket #</th>
                  <th>Shop</th>
                  <th>Customer</th>
                  <th>Service</th>
                  <th>Verification</th>
                  <th>Channel</th>
                  <th>Completed Time</th>
                </tr>
              </thead>
              <tbody>
                {completedEntries.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                      No completed services recorded for this selection.
                    </td>
                  </tr>
                ) : (
                  completedEntries.map((e) => (
                    <tr key={e.id}>
                      <td style={{ fontWeight: 800, color: 'var(--text-primary)' }}>#{e.queue_number}</td>
                      <td style={{ fontWeight: 700 }}>{getShopName(e.shop_id)}</td>
                      <td style={{ color: 'var(--text-secondary)' }}>{getCustomerName(e)}</td>
                      <td style={{ color: 'var(--text-secondary)' }}>{getServiceName(e.service_id)}</td>
                      <td>
                        {e.checked_in_at ? (
                          <span style={{ color: 'var(--accent-green)', fontSize: 12, fontWeight: 700 }}>
                            ✓ QR Verified
                          </span>
                        ) : (
                          <span style={{ color: 'var(--accent-rose)', fontSize: 12 }}>Unverified Check-in</span>
                        )}
                      </td>
                      <td>
                        <span className="badge badge-staff">
                          {e.is_walkin ? 'Walk-in Kiosk' : 'Online Booking'}
                        </span>
                      </td>
                      <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                        {e.completed_at ? new Date(e.completed_at).toLocaleString() : new Date(e.updated_at).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
