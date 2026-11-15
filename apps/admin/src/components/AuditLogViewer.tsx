import React, { useState } from 'react';
import type { AuditLog } from '@quickcut/shared';

interface AuditLogViewerProps {
  logs: AuditLog[];
}

const ITEMS_PER_PAGE = 10;

export default function AuditLogViewer({ logs }: AuditLogViewerProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedActionType, setSelectedActionType] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [inspectLog, setInspectLog] = useState<AuditLog | null>(null);

  // Distinct action types
  const actionTypes = Array.from(new Set(logs.map((l) => l.action))).sort();

  const filteredLogs = logs.filter((log) => {
    const matchesAction = selectedActionType === 'all' || log.action === selectedActionType;
    const query = searchTerm.toLowerCase().trim();
    const matchesSearch =
      !query ||
      log.action.toLowerCase().includes(query) ||
      log.entity_type.toLowerCase().includes(query) ||
      (log.entity_id && log.entity_id.toLowerCase().includes(query)) ||
      (log.user_id && log.user_id.toLowerCase().includes(query)) ||
      JSON.stringify(log.payload).toLowerCase().includes(query);

    return matchesAction && matchesSearch;
  });

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / ITEMS_PER_PAGE));
  const currentSafePage = Math.min(currentPage, totalPages);
  const startIndex = (currentSafePage - 1) * ITEMS_PER_PAGE;
  const paginatedLogs = filteredLogs.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  const formatDateTime = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
    } catch {
      return isoString;
    }
  };

  const getActionBadgeColor = (action: string) => {
    const act = action.toUpperCase();
    if (act.includes('SUSPEND') || act.includes('REJECT') || act.includes('DELETE')) {
      return { bg: 'var(--accent-rose-bg)', color: 'var(--accent-rose)', border: 'var(--accent-rose-border)' };
    }
    if (act.includes('APPROVE') || act.includes('RESOLVE') || act.includes('LOGIN')) {
      return { bg: 'var(--accent-green-bg)', color: 'var(--accent-green)', border: 'var(--accent-green-border)' };
    }
    if (act.includes('UPDATE') || act.includes('SETTINGS') || act.includes('PROVISION')) {
      return { bg: 'var(--accent-gold-light)', color: '#99783D', border: 'var(--accent-gold-border)' };
    }
    return { bg: '#F1F1EE', color: 'var(--text-secondary)', border: 'var(--border-color)' };
  };

  return (
    <div>
      {/* Header & Filter Controls */}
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
            Platform Security & Audit Trail
          </h2>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
            Immutable chronological ledger recording all platform administrative actions, status changes, and configurations.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            placeholder="Search action, actor, or payload..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            style={{ width: 280 }}
          />

          {/* Filter by Action Type */}
          <select
            value={selectedActionType}
            onChange={(e) => {
              setSelectedActionType(e.target.value);
              setCurrentPage(1);
            }}
            style={{ minWidth: 200 }}
          >
            <option value="all">All Action Types ({logs.length})</option>
            {actionTypes.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Log Table */}
      <div className="admin-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-responsive">
          <table>
            <thead>
              <tr>
                <th style={{ width: '22%' }}>Timestamp</th>
                <th style={{ width: '24%' }}>Action</th>
                <th style={{ width: '18%' }}>Actor</th>
                <th style={{ width: '22%' }}>Target</th>
                <th style={{ width: '14%', textAlign: 'right' }}>Details</th>
              </tr>
            </thead>
            <tbody>
              {paginatedLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--text-muted)' }}>
                    <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-secondary)' }}>
                      No audit records found
                    </div>
                    <p style={{ fontSize: 13, marginTop: 4 }}>
                      No log entries match the selected filter or search terms.
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedLogs.map((log) => {
                  const badgeStyle = getActionBadgeColor(log.action);
                  return (
                    <tr key={log.id}>
                      {/* Timestamp */}
                      <td style={{ fontSize: 12.5, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                        {formatDateTime(log.created_at)}
                      </td>

                      {/* Action */}
                      <td>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '3px 8px',
                            borderRadius: 6,
                            fontSize: 11.5,
                            fontWeight: 700,
                            letterSpacing: '0.02em',
                            background: badgeStyle.bg,
                            color: badgeStyle.color,
                            border: `1px solid ${badgeStyle.border}`
                          }}
                        >
                          {log.action}
                        </span>
                      </td>

                      {/* Actor */}
                      <td>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                          {log.user_id ? `${log.user_id.slice(0, 8)}...` : 'System Daemon'}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {log.ip_address || 'admin-console'}
                        </div>
                      </td>

                      {/* Target */}
                      <td>
                        <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)', textTransform: 'capitalize' }}>
                          {log.entity_type}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                          {log.entity_id ? log.entity_id.slice(0, 16) : 'Global Policy'}
                        </div>
                      </td>

                      {/* Details */}
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          onClick={() => setInspectLog(log)}
                          style={{
                            background: '#FFFFFF',
                            border: '1px solid var(--border-color)',
                            color: 'var(--text-secondary)',
                            padding: '5px 12px',
                            borderRadius: 6,
                            fontSize: 12,
                            fontWeight: 600
                          }}
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '14px 20px',
            borderTop: '1px solid var(--border-color)',
            background: '#FAFAF8',
            flexWrap: 'wrap',
            gap: 12
          }}
        >
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            Showing <strong>{filteredLogs.length > 0 ? startIndex + 1 : 0}</strong> to{' '}
            <strong>{Math.min(startIndex + ITEMS_PER_PAGE, filteredLogs.length)}</strong> of{' '}
            <strong>{filteredLogs.length}</strong> events
          </div>

          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button
              type="button"
              disabled={currentSafePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              style={{
                background: '#FFFFFF',
                border: '1px solid var(--border-color)',
                color: currentSafePage <= 1 ? 'var(--text-muted)' : 'var(--text-primary)',
                padding: '5px 12px',
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 600
              }}
            >
              Previous
            </button>

            {Array.from({ length: totalPages }, (_, i) => i + 1).map((pg) => {
              const isCurrent = pg === currentSafePage;
              return (
                <button
                  key={pg}
                  type="button"
                  onClick={() => setCurrentPage(pg)}
                  style={{
                    background: isCurrent ? 'var(--accent-gold)' : '#FFFFFF',
                    border: '1px solid var(--border-color)',
                    color: isCurrent ? '#FFFFFF' : 'var(--text-primary)',
                    padding: '5px 10px',
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: isCurrent ? 700 : 500,
                    minWidth: 30
                  }}
                >
                  {pg}
                </button>
              );
            })}

            <button
              type="button"
              disabled={currentSafePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              style={{
                background: '#FFFFFF',
                border: '1px solid var(--border-color)',
                color: currentSafePage >= totalPages ? 'var(--text-muted)' : 'var(--text-primary)',
                padding: '5px 12px',
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 600
              }}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* JSON Inspector Modal */}
      {inspectLog && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: 640 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <span
                  style={{
                    padding: '2px 8px',
                    borderRadius: 4,
                    fontSize: 11,
                    fontWeight: 700,
                    background: 'var(--accent-gold-light)',
                    color: '#99783D',
                    border: '1px solid var(--accent-gold-border)'
                  }}
                >
                  AUDIT EVENT
                </span>
                <h3 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)', marginTop: 4 }}>
                  {inspectLog.action}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectLog(null)}
                style={{ background: 'transparent', color: 'var(--text-secondary)', fontSize: 16, fontWeight: 700 }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: 13, marginBottom: 16 }}>
              <div>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                  Target Entity
                </span>
                <p style={{ fontWeight: 600, color: 'var(--text-primary)', marginTop: 1 }}>
                  {inspectLog.entity_type}
                </p>
                <p style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                  ID: {inspectLog.entity_id || 'N/A'}
                </p>
              </div>

              <div>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                  Logged Timestamp
                </span>
                <p style={{ fontWeight: 600, color: 'var(--text-primary)', marginTop: 1 }}>
                  {formatDateTime(inspectLog.created_at)}
                </p>
              </div>

              <div>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                  Actor ID
                </span>
                <p style={{ fontSize: 12, fontFamily: 'monospace', color: 'var(--text-primary)', marginTop: 1 }}>
                  {inspectLog.user_id || 'SYSTEM'}
                </p>
              </div>

              <div>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                  Client Origin
                </span>
                <p style={{ fontWeight: 600, color: 'var(--text-primary)', marginTop: 1 }}>
                  {inspectLog.ip_address || 'admin-console'}
                </p>
              </div>
            </div>

            <div>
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
                Payload Data (Raw JSON)
              </label>
              <pre
                style={{
                  background: '#1A1A1A',
                  color: '#C8A96E',
                  padding: 16,
                  borderRadius: 8,
                  fontSize: 12,
                  fontFamily: 'monospace',
                  overflowX: 'auto',
                  maxHeight: 280,
                  border: '1px solid #333333'
                }}
              >
                {JSON.stringify(inspectLog.payload, null, 2)}
              </pre>
            </div>

            <div style={{ textAlign: 'right', marginTop: 20 }}>
              <button
                type="button"
                onClick={() => setInspectLog(null)}
                style={{
                  background: 'var(--accent-gold)',
                  color: '#FFFFFF',
                  padding: '9px 18px',
                  borderRadius: 8,
                  fontWeight: 700,
                  fontSize: 13
                }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
