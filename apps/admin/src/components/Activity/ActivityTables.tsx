import React from 'react';
import type { QueueEntry } from '@quickcut/shared';

interface LiveQueueTableProps {
  entries: QueueEntry[];
  getShopName: (shopId: string) => string;
  getServiceName: (serviceId: string | null) => string;
  getCustomerName: (entry: QueueEntry) => string;
}

export function LiveQueueTable({
  entries,
  getShopName,
  getServiceName,
  getCustomerName
}: LiveQueueTableProps) {
  return (
    <div className="admin-card" style={{ padding: 0, overflow: 'hidden' }}>
      <div className="table-responsive">
        <table className="record-table">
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
                  <td
                    data-label="Ticket #"
                    style={{ fontWeight: 700, color: 'var(--accent-gold-text)' }}
                  >
                    #{entry.queue_number}
                  </td>
                  <td data-label="Shop" style={{ fontWeight: 600 }}>
                    {getShopName(entry.shop_id)}
                  </td>
                  <td data-label="Customer">{getCustomerName(entry)}</td>
                  <td data-label="Service">{getServiceName(entry.service_id)}</td>
                  <td data-label="Status">
                    <span className={`badge badge-${entry.status}`}>{entry.status}</span>
                  </td>
                  <td data-label="QR Check-in">
                    {entry.checked_in_at ? (
                      <span className="badge badge-completed">Verified</span>
                    ) : (
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Pending</span>
                    )}
                  </td>
                  <td
                    data-label="Joined Time"
                    style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}
                  >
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
  getShopName: (shopId: string) => string;
  getServiceName: (serviceId: string | null) => string;
  getCustomerName: (entry: QueueEntry) => string;
}

export function CompletedServicesTable({
  entries,
  getShopName,
  getServiceName,
  getCustomerName
}: CompletedServicesTableProps) {
  return (
    <div className="admin-card" style={{ padding: 0, overflow: 'hidden' }}>
      <div className="table-responsive">
        <table className="record-table">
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
                  <td
                    data-label="Ticket #"
                    style={{ fontWeight: 700, color: 'var(--accent-gold-text)' }}
                  >
                    #{entry.queue_number}
                  </td>
                  <td data-label="Shop" style={{ fontWeight: 600 }}>
                    {getShopName(entry.shop_id)}
                  </td>
                  <td data-label="Customer">{getCustomerName(entry)}</td>
                  <td data-label="Service">{getServiceName(entry.service_id)}</td>
                  <td data-label="Verification">
                    {entry.checked_in_at ? (
                      <span className="badge badge-completed">Verified</span>
                    ) : (
                      <span className="badge badge-medium">Manual</span>
                    )}
                  </td>
                  <td
                    data-label="Channel"
                    style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}
                  >
                    {entry.is_walkin ? 'Walk-in' : 'Mobile App'}
                  </td>
                  <td
                    data-label="Completed Time"
                    style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}
                  >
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
