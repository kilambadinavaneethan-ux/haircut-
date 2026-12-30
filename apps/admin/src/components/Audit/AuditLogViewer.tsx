import React, { useMemo, useState } from 'react';
import type { AuditLog } from '@quickcut/shared';
import { AuditLogInspectModal } from './AuditLogInspectModal';

interface AuditLogViewerProps {
  logs: AuditLog[];
}

const ITEMS_PER_PAGE = 10;

export function AuditLogViewer({ logs }: AuditLogViewerProps) {
  const [actionFilter, setActionFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);

  const actionTypes = useMemo(() => {
    const distinct = Array.from(new Set(logs.map(l => l.action))).sort();
    return ['ALL', ...distinct];
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const query = searchTerm.toLowerCase();
    return logs.filter(log => {
      const matchesAction = actionFilter === 'ALL' || log.action === actionFilter;
      const matchesSearch =
        !query ||
        log.action.toLowerCase().includes(query) ||
        log.entity_type.toLowerCase().includes(query) ||
        (log.entity_id && log.entity_id.toLowerCase().includes(query)) ||
        (log.user_id && log.user_id.toLowerCase().includes(query)) ||
        JSON.stringify(log.payload || {})
          .toLowerCase()
          .includes(query);

      return matchesAction && matchesSearch;
    });
  }, [actionFilter, logs, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / ITEMS_PER_PAGE));
  const paginatedLogs = filteredLogs.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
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
          <h1 style={{ fontSize: 22, fontWeight: 800 }}>Security &amp; Audit Logs</h1>
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 2 }}>
            Immutable compliance ledger for administrative actions across Trimmly
          </p>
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <label style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary)' }}>
            Action Type:
          </label>
          <select
            value={actionFilter}
            onChange={e => {
              setActionFilter(e.target.value);
              setCurrentPage(1);
            }}
          >
            {actionTypes.map(type => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </div>

        <div style={{ flex: '1 1 260px', maxWidth: 360 }}>
          <input
            type="text"
            placeholder="Search actor, entity ID, or payload..."
            value={searchTerm}
            onChange={e => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            style={{ width: '100%' }}
          />
        </div>
      </div>

      <div className="admin-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-responsive">
          <table className="record-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Action</th>
                <th>Actor ID</th>
                <th>Target Entity</th>
                <th style={{ textAlign: 'right' }}>Payload</th>
              </tr>
            </thead>
            <tbody>
              {paginatedLogs.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}
                  >
                    No audit records found matching current criteria.
                  </td>
                </tr>
              ) : (
                paginatedLogs.map(log => (
                  <tr key={log.id}>
                    <td
                      data-label="Timestamp"
                      style={{
                        fontSize: 12.5,
                        color: 'var(--text-secondary)',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td data-label="Action">
                      <span className="badge badge-info">{log.action}</span>
                    </td>
                    <td
                      data-label="Actor ID"
                      style={{
                        fontFamily: 'monospace',
                        fontSize: 12,
                        color: 'var(--text-secondary)'
                      }}
                    >
                      {log.user_id ? `${log.user_id.slice(0, 12)}...` : 'System'}
                    </td>
                    <td data-label="Target Entity" style={{ fontSize: 13 }}>
                      <strong>{log.entity_type}</strong>
                      {log.entity_id && (
                        <span style={{ color: 'var(--text-muted)', marginLeft: 6, fontSize: 12 }}>
                          ({log.entity_id.slice(0, 8)}...)
                        </span>
                      )}
                    </td>
                    <td data-label="Payload" style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        onClick={() => setSelectedLog(log)}
                        style={{
                          padding: '6px 12px',
                          borderRadius: 6,
                          background: 'var(--bg-subtle)',
                          border: '1px solid var(--border-color)',
                          color: 'var(--text-primary)',
                          fontSize: 12,
                          fontWeight: 600
                        }}
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {filteredLogs.length > 0 && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '14px 20px',
              borderTop: '1px solid var(--border-color)',
              background: 'var(--bg-page)',
              fontSize: 13,
              color: 'var(--text-secondary)'
            }}
          >
            <span>
              Page <strong>{currentPage}</strong> of <strong>{totalPages}</strong> (
              {filteredLogs.length} entries)
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage(p => p - 1)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 6,
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-color)',
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: 'var(--text-primary)'
                }}
              >
                Previous
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage(p => p + 1)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 6,
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-color)',
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: 'var(--text-primary)'
                }}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {selectedLog && (
        <AuditLogInspectModal log={selectedLog} onClose={() => setSelectedLog(null)} />
      )}
    </div>
  );
}
