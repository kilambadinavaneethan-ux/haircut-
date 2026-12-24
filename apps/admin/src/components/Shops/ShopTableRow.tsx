import React from 'react';
import { getSalonTypeBadge, type Profile, type Shop } from '@quickcut/shared';

interface ShopTableRowProps {
  shop: Shop;
  owner?: Profile;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onSelectAction: (nextStatus: Shop['status']) => void;
  onApproveSalonType?: (approved: boolean) => void;
}

export function ShopTableRow({
  shop,
  owner,
  isExpanded,
  onToggleExpand,
  onSelectAction,
  onApproveSalonType
}: ShopTableRowProps) {
  const isPending = shop.status === 'pending';
  const isApproved = shop.status === 'approved';
  const isSuspended = shop.status === 'suspended';

  return (
    <>
      <tr style={{ background: isExpanded ? 'var(--bg-subtle)' : undefined }}>
        <td data-label="Shop">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              onClick={onToggleExpand}
              style={{
                width: 22,
                height: 22,
                borderRadius: 4,
                background: 'var(--bg-subtle)',
                color: 'var(--text-secondary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 10,
                fontWeight: 800
              }}
              title="Toggle shop details"
            >
              {isExpanded ? '▲' : '▾'}
            </button>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: 14 }}>
                  {shop.name}
                </span>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: 999,
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-secondary)'
                  }}
                >
                  {shop.salon_type ? getSalonTypeBadge(shop.salon_type).label : 'Unclassified'}
                </span>
              </div>
              {shop.pending_salon_type ? (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    marginTop: 3,
                    fontSize: 11,
                    color: 'var(--accent-amber)',
                    fontWeight: 600
                  }}
                >
                  <span>Pending change → {getSalonTypeBadge(shop.pending_salon_type).label}</span>
                  {onApproveSalonType ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onApproveSalonType(true)}
                        style={{
                          background: 'var(--accent-green)',
                          color: 'var(--text-inverse)',
                          padding: '1px 6px',
                          borderRadius: 4,
                          fontSize: 10.5,
                          fontWeight: 700
                        }}
                      >
                        Approve Type
                      </button>
                      <button
                        type="button"
                        onClick={() => onApproveSalonType(false)}
                        style={{
                          background: 'var(--bg-subtle)',
                          color: 'var(--text-primary)',
                          border: '1px solid var(--border-color)',
                          padding: '1px 6px',
                          borderRadius: 4,
                          fontSize: 10.5,
                          fontWeight: 700
                        }}
                      >
                        Reject
                      </button>
                    </>
                  ) : null}
                </div>
              ) : null}
              <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                {shop.phone || 'No direct phone'} • Hours: {shop.opening_time.slice(0, 5)} -{' '}
                {shop.closing_time.slice(0, 5)}
              </div>
            </div>
          </div>
        </td>

        <td data-label="Address">
          <div style={{ color: 'var(--text-primary)', fontSize: 13 }}>{shop.address}</div>
          {shop.latitude && shop.longitude && (
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
              Coords: {shop.latitude.toFixed(4)}, {shop.longitude.toFixed(4)}
            </div>
          )}
        </td>

        <td data-label="Owner">
          <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: 13 }}>
            {owner?.full_name || 'Unassigned'}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 1 }}>
            {owner?.phone || 'No phone'}
          </div>
        </td>

        <td data-label="Status">
          <span className={`badge badge-${shop.status}`}>{shop.status}</span>
        </td>

        <td data-label="Actions" style={{ textAlign: 'right' }}>
          <div
            style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', alignItems: 'center' }}
          >
            {isPending && (
              <>
                <button
                  type="button"
                  onClick={() => onSelectAction('approved')}
                  style={{
                    background: 'var(--accent-green)',
                    color: 'var(--text-inverse)',
                    padding: '5px 11px',
                    borderRadius: 6,
                    fontWeight: 700,
                    fontSize: 11.5
                  }}
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => onSelectAction('suspended')}
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--accent-rose)',
                    color: 'var(--accent-rose)',
                    padding: '5px 11px',
                    borderRadius: 6,
                    fontWeight: 700,
                    fontSize: 11.5
                  }}
                >
                  Reject
                </button>
              </>
            )}

            {isApproved && (
              <button
                type="button"
                onClick={() => onSelectAction('suspended')}
                style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--accent-rose)',
                  padding: '5px 11px',
                  borderRadius: 6,
                  fontWeight: 600,
                  fontSize: 11.5
                }}
              >
                Suspend
              </button>
            )}

            {isSuspended && (
              <button
                type="button"
                onClick={() => onSelectAction('approved')}
                style={{
                  background: 'var(--accent-gold)',
                  color: 'var(--text-inverse)',
                  padding: '5px 11px',
                  borderRadius: 6,
                  fontWeight: 700,
                  fontSize: 11.5
                }}
              >
                Reinstate
              </button>
            )}

            <button
              type="button"
              onClick={onToggleExpand}
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-secondary)',
                padding: '5px 9px',
                borderRadius: 6,
                fontSize: 11.5,
                fontWeight: 600
              }}
            >
              {isExpanded ? 'Hide' : 'Details'}
            </button>
          </div>
        </td>
      </tr>

      {isExpanded && (
        <tr>
          <td
            colSpan={5}
            style={{
              background: 'var(--bg-subtle)',
              padding: '16px 24px',
              borderBottom: '1px solid var(--border-color)'
            }}
          >
            <div
              className="stack-grid"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: 16
              }}
            >
              <div>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: 'var(--text-secondary)',
                    textTransform: 'uppercase'
                  }}
                >
                  Shop Identifier (UUID)
                </span>
                <p
                  style={{
                    fontSize: 12,
                    fontFamily: 'monospace',
                    color: 'var(--text-primary)',
                    marginTop: 2
                  }}
                >
                  {shop.id}
                </p>
              </div>

              <div>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: 'var(--text-secondary)',
                    textTransform: 'uppercase'
                  }}
                >
                  Operating Schedule
                </span>
                <p style={{ fontSize: 13, color: 'var(--text-primary)', marginTop: 2 }}>
                  {shop.opening_time} to {shop.closing_time}
                </p>
              </div>

              <div>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: 'var(--text-secondary)',
                    textTransform: 'uppercase'
                  }}
                >
                  Queue Status
                </span>
                <p style={{ fontSize: 13, color: 'var(--text-primary)', marginTop: 2 }}>
                  {shop.is_queue_paused ? (
                    <span style={{ color: 'var(--accent-amber)', fontWeight: 600 }}>Paused</span>
                  ) : (
                    <span style={{ color: 'var(--accent-green)', fontWeight: 600 }}>
                      Active & Accepting
                    </span>
                  )}
                </p>
              </div>

              <div>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: 'var(--text-secondary)',
                    textTransform: 'uppercase'
                  }}
                >
                  Registered On
                </span>
                <p style={{ fontSize: 13, color: 'var(--text-primary)', marginTop: 2 }}>
                  {new Date(shop.created_at).toLocaleDateString(undefined, {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric'
                  })}
                </p>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
