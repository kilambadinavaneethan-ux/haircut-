import React from 'react';
import type { Profile, QueueEntry, Service, Shop } from '@quickcut/shared';

interface LiveQueueTableProps {
  entries: QueueEntry[];
  profiles: Profile[];
  getShopName: (shopId: string) => string;
  getServiceName: (serviceId: string | null) => string;
}

export function LiveQueueTable({
  entries,
  profiles,
  getShopName,
  getServiceName
}: LiveQueueTableProps) {
  const getCustomerName = (entry: QueueEntry) =>
    entry.guest_name || profiles.find(p => p.id === entry.customer_id)?.full_name || 'Guest';

  return (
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
            {entries.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}
                >
                  No live waiting or in-service tickets for the selected filter.
                </td>
              </tr>
            ) : (
              entries.map(entry => (
                <tr key={entry.id}>
                  <td style={{ fontWeight: 700, color: 'var(--accent-gold-text)' }}>
                    #{entry.queue_number}
                  </td>
                  <td style={{ fontWeight: 600 }}>{getShopName(entry.shop_id)}</td>
                  <td>{getCustomerName(entry)}</td>
                  <td>{getServiceName(entry.service_id)}</td>
                  <td>
                    <span className={`badge badge-${entry.status}`}>{entry.status}</span>
                  </td>
                  <td>
                    {entry.checked_in_at ? (
                      <span className="badge badge-completed">Verified</span>
                    ) : (
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Pending</span>
                    )}
                  </td>
                  <td style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    {new Date(entry.created_at).toLocaleString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface CompletedServicesTableProps {
  entries: QueueEntry[];
  shops: Shop[];
  services: Service[];
  profiles: Profile[];
}

export function CompletedServicesTable({
  entries,
  shops,
  services,
  profiles
}: CompletedServicesTableProps) {
  const getShopName = (shopId: string) => shops.find(s => s.id === shopId)?.name || 'Unknown Shop';
  const getServiceName = (serviceId: string | null) =>
    services.find(s => s.id === serviceId)?.name || 'General Cut';
  const getCustomerName = (entry: QueueEntry) =>
    entry.guest_name || profiles.find(p => p.id === entry.customer_id)?.full_name || 'Guest';

  return (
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
            {entries.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}
                >
                  No completed services recorded yet.
                </td>
              </tr>
            ) : (
              entries.map(entry => (
                <tr key={entry.id}>
                  <td style={{ fontWeight: 700, color: 'var(--accent-gold-text)' }}>
                    #{entry.queue_number}
                  </td>
                  <td style={{ fontWeight: 600 }}>{getShopName(entry.shop_id)}</td>
                  <td>{getCustomerName(entry)}</td>
                  <td>{getServiceName(entry.service_id)}</td>
                  <td>
                    {entry.checked_in_at ? (
                      <span className="badge badge-completed">Verified</span>
                    ) : (
                      <span className="badge badge-medium">Manual</span>
                    )}
                  </td>
                  <td style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    {entry.is_walkin ? 'Walk-in' : 'Mobile App'}
                  </td>
                  <td style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    {entry.completed_at
                      ? new Date(entry.completed_at).toLocaleString()
                      : new Date(entry.updated_at).toLocaleString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
