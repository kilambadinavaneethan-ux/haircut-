import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Profile, QueueEntry, Service, Shop } from '@quickcut/shared';
import type { TimelineEvent } from '../../utils/anomalyDetector';
import { ActivityTimelineList } from './ActivityTimelineList';
import { CompletedServicesTable, LiveQueueTable } from './ActivityTables';
import { CustomerDemographicsPanel } from './CustomerDemographicsPanel';

interface PlatformActivityProps {
  shops: Shop[];
  queueEntries: QueueEntry[];
  services: Service[];
  profiles: Profile[];
  realtimeConnected: boolean;
}

type ActivityViewMode = 'timeline' | 'live_queues' | 'completed' | 'demographics';

const VIEW_TABS: Array<{ id: ActivityViewMode; label: string }> = [
  { id: 'timeline', label: 'Timeline Feed' },
  { id: 'live_queues', label: 'Live Queues' },
  { id: 'completed', label: 'Completed Services' },
  { id: 'demographics', label: 'Customer Demographics' }
];

export function PlatformActivity({
  shops,
  queueEntries,
  services,
  profiles,
  realtimeConnected
}: PlatformActivityProps) {
  const [selectedEventType, setSelectedEventType] = useState<string>('ALL');
  const [selectedShopId, setSelectedShopId] = useState<string>('all');
  const [activeViewMode, setActiveViewMode] = useState<ActivityViewMode>('timeline');
  const [secondsAgo, setSecondsAgo] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsAgo(prev => (prev >= 60 ? 0 : prev + 1));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const getShopName = useCallback(
    (shopId: string) => shops.find(s => s.id === shopId)?.name || 'Unknown Shop',
    [shops]
  );
  const getServiceName = useCallback(
    (serviceId: string | null) =>
      services.find(s => s.id === serviceId)?.name || 'Standard Haircut',
    [services]
  );
  const getCustomerName = useCallback(
    (entry: QueueEntry) =>
      entry.guest_name ||
      profiles.find(p => p.id === entry.customer_id)?.full_name ||
      'Guest Customer',
    [profiles]
  );

  const events = useMemo(() => {
    const list: TimelineEvent[] = [];

    for (const entry of queueEntries) {
      if (selectedShopId !== 'all' && entry.shop_id !== selectedShopId) continue;

      const shopName = getShopName(entry.shop_id);
      const serviceName = getServiceName(entry.service_id);
      const cust = getCustomerName(entry);

      if (entry.completed_at) {
        list.push({
          id: `comp-${entry.id}`,
          type: 'SERVICE_COMPLETE',
          title: `Completed #${entry.queue_number}`,
          description: `${cust} finished ${serviceName} at ${shopName}`,
          timestamp: entry.completed_at,
          shopName
        });
      }

      if (entry.checked_in_at) {
        list.push({
          id: `check-${entry.id}`,
          type: 'QR_CHECKIN',
          title: `QR Check-In #${entry.queue_number}`,
          description: `${cust} scanned shop QR upon arrival at ${shopName}`,
          timestamp: entry.checked_in_at,
          shopName
        });
      }

      list.push({
        id: `join-${entry.id}`,
        type: 'QUEUE_JOIN',
        title: entry.is_walkin
          ? `Walk-In Added #${entry.queue_number}`
          : `Queue Joined #${entry.queue_number}`,
        description: `${cust} joined line for ${serviceName} (Queue #${entry.queue_number})`,
        timestamp: entry.created_at,
        shopName
      });
    }

    for (const shop of shops) {
      if (selectedShopId !== 'all' && shop.id !== selectedShopId) continue;
      list.push({
        id: `shop-${shop.id}`,
        type: 'SHOP_UPDATE',
        title: `Salon Status: ${shop.status.toUpperCase()}`,
        description: `${shop.name} (${shop.address})`,
        timestamp: shop.updated_at || shop.created_at,
        shopName: shop.name
      });
    }

    const filtered =
      selectedEventType === 'ALL' ? list : list.filter(e => e.type === selectedEventType);
    return filtered
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 30);
  }, [
    getCustomerName,
    getServiceName,
    getShopName,
    queueEntries,
    selectedEventType,
    selectedShopId,
    shops
  ]);

  const liveEntries = useMemo(
    () =>
      queueEntries
        .filter(e => e.status === 'waiting' || e.status === 'in_service')
        .filter(e => selectedShopId === 'all' || e.shop_id === selectedShopId),
    [queueEntries, selectedShopId]
  );

  const completedEntries = useMemo(
    () =>
      queueEntries
        .filter(e => e.status === 'completed')
        .filter(e => selectedShopId === 'all' || e.shop_id === selectedShopId),
    [queueEntries, selectedShopId]
  );

  return (
    <div>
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
          <h1 style={{ fontSize: 22, fontWeight: 800 }}>Live Platform Activity</h1>
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 2 }}>
            Real-time queue stream, physical check-ins, and fulfillment velocity
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 12px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 700,
              background: realtimeConnected ? 'var(--accent-green-bg)' : 'var(--bg-subtle)',
              border: `1px solid ${realtimeConnected ? 'var(--accent-green-border)' : 'var(--border-color)'}`,
              color: realtimeConnected ? 'var(--accent-green-text)' : 'var(--text-muted)'
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: realtimeConnected ? 'var(--accent-green)' : 'var(--text-muted)'
              }}
            />
            {realtimeConnected ? 'Realtime Active' : `Synced ${secondsAgo}s ago`}
          </div>
        </div>
      </div>

      <div
        className="admin-card"
        style={{
          padding: 16,
          marginBottom: 20,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16
        }}
      >
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {VIEW_TABS.map(vt => {
            const active = activeViewMode === vt.id;
            return (
              <button
                key={vt.id}
                type="button"
                onClick={() => setActiveViewMode(vt.id)}
                style={{
                  padding: '7px 14px',
                  borderRadius: 6,
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: active ? 'var(--accent-gold-light)' : 'var(--bg-subtle)',
                  border: active ? '1px solid var(--accent-gold-border)' : '1px solid transparent',
                  color: active ? 'var(--accent-gold-text)' : 'var(--text-secondary)'
                }}
              >
                {vt.label}
              </button>
            );
          })}
        </div>

        <select
          value={selectedShopId}
          onChange={e => setSelectedShopId(e.target.value)}
          style={{ minWidth: 220 }}
        >
          <option value="all">All Registered Salons</option>
          {shops.map(shop => (
            <option key={shop.id} value={shop.id}>
              {shop.name}
            </option>
          ))}
        </select>
      </div>

      {activeViewMode === 'timeline' && (
        <ActivityTimelineList
          events={events}
          selectedEventType={selectedEventType}
          onSelectEventType={setSelectedEventType}
        />
      )}

      {activeViewMode === 'live_queues' && (
        <LiveQueueTable
          entries={liveEntries}
          getShopName={getShopName}
          getServiceName={getServiceName}
          getCustomerName={getCustomerName}
        />
      )}

      {activeViewMode === 'completed' && (
        <CompletedServicesTable
          entries={completedEntries}
          getShopName={getShopName}
          getServiceName={getServiceName}
          getCustomerName={getCustomerName}
        />
      )}

      {activeViewMode === 'demographics' && (
        <CustomerDemographicsPanel
          profiles={profiles}
          queueEntries={queueEntries}
          shops={shops}
        />
      )}
    </div>
  );
}
