import React, { useState } from 'react';
import type { Shop, Profile } from '@quickcut/shared';
import { logAdminAction } from '../utils/adminAudit';
import { getSupabaseClient } from '@quickcut/shared';

interface ShopManagementProps {
  adminId: string;
  shops: Shop[];
  profiles: Profile[];
  onShopUpdated: (updatedShop: Shop) => void;
}

export default function ShopManagement({
  adminId,
  shops,
  profiles,
  onShopUpdated
}: ShopManagementProps) {
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'suspended'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedShopIds, setExpandedShopIds] = useState<Record<string, boolean>>({});
  const [actionTarget, setActionTarget] = useState<{ shop: Shop; nextStatus: Shop['status'] } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const supabase = getSupabaseClient();

  const getOwner = (ownerId: string) => {
    return profiles.find((p) => p.id === ownerId);
  };

  const toggleExpand = (id: string) => {
    setExpandedShopIds((prev) => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const filteredShops = shops.filter((s) => {
    const matchesFilter = filter === 'all' || s.status === filter;
    const owner = getOwner(s.owner_id);
    const ownerName = owner?.full_name || '';
    const query = searchTerm.toLowerCase();

    const matchesSearch =
      s.name.toLowerCase().includes(query) ||
      s.address.toLowerCase().includes(query) ||
      ownerName.toLowerCase().includes(query) ||
      (s.phone && s.phone.toLowerCase().includes(query));

    return matchesFilter && matchesSearch;
  });

  const confirmStatusChange = async () => {
    if (!actionTarget) return;
    const { shop, nextStatus } = actionTarget;
    setLoading(true);
    setFeedbackMessage(null);

    try {
      const { error } = await (supabase.from('shops') as any)
        .update({
          status: nextStatus,
          updated_at: new Date().toISOString()
        })
        .eq('id', shop.id);

      if (error) throw error;

      await logAdminAction(adminId, `SHOP_${nextStatus.toUpperCase()}`, 'shops', shop.id, {
        shop_name: shop.name,
        previous_status: shop.status,
        new_status: nextStatus,
        reason: actionReason || 'Status modified by admin'
      });

      const updated: Shop = {
        ...shop,
        status: nextStatus,
        updated_at: new Date().toISOString()
      };

      onShopUpdated(updated);
      setFeedbackMessage({
        type: 'success',
        text: `Shop "${shop.name}" status updated to ${nextStatus.toUpperCase()}.`
      });
      setActionTarget(null);
      setActionReason('');
    } catch (err: any) {
      setFeedbackMessage({
        type: 'error',
        text: `Failed to update status: ${err.message || 'Database error occurred'}`
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      {/* Feedback Banner */}
      {feedbackMessage && (
        <div
          className={`inline-alert inline-alert-${feedbackMessage.type === 'success' ? 'success' : 'danger'}`}
          style={{ marginBottom: 20 }}
        >
          <span style={{ fontWeight: 800 }}>{feedbackMessage.type === 'success' ? '✓' : '•'}</span>
          <div style={{ flex: 1 }}>{feedbackMessage.text}</div>
          <button
            onClick={() => setFeedbackMessage(null)}
            style={{ background: 'transparent', color: 'inherit', fontSize: 13, fontWeight: 700 }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Header & Controls */}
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
            Barbershop Network Management
          </h2>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
            Review new shop onboarding applications, oversee operational status, and manage partner permissions.
          </p>
        </div>

        {/* Filter & Search Bar */}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            placeholder="Search shops, address, or owner..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ width: 280 }}
          />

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
            {(['all', 'pending', 'approved', 'suspended'] as const).map((tab) => {
              const count = tab === 'all' ? shops.length : shops.filter((s) => s.status === tab).length;
              const isActive = filter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 700,
                    textTransform: 'capitalize',
                    background: isActive ? 'var(--accent-gold)' : 'transparent',
                    color: isActive ? '#FFFFFF' : 'var(--text-secondary)',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {tab} ({count})
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Data Table */}
      <div className="admin-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-responsive">
          <table>
            <thead>
              <tr>
                <th style={{ width: '28%' }}>Shop Name</th>
                <th style={{ width: '26%' }}>Address</th>
                <th style={{ width: '20%' }}>Owner</th>
                <th style={{ width: '12%' }}>Status</th>
                <th style={{ width: '14%', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredShops.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--text-muted)' }}>
                    <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-secondary)' }}>
                      No shops found
                    </div>
                    <p style={{ fontSize: 13, marginTop: 4 }}>
                      There are no registered barbershops matching your current filter or search criteria.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredShops.map((shop) => {
                  const isExpanded = !!expandedShopIds[shop.id];
                  const owner = getOwner(shop.owner_id);
                  const isPending = shop.status === 'pending';
                  const isApproved = shop.status === 'approved';
                  const isSuspended = shop.status === 'suspended';

                  return (
                    <React.Fragment key={shop.id}>
                      <tr style={{ background: isExpanded ? '#FAF9F6' : undefined }}>
                        {/* Shop Name */}
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <button
                              type="button"
                              onClick={() => toggleExpand(shop.id)}
                              style={{
                                width: 22,
                                height: 22,
                                borderRadius: 4,
                                background: '#F1F1EE',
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
                              <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: 14 }}>
                                {shop.name}
                              </div>
                              <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                                {shop.phone || 'No direct phone'} • Hours: {shop.opening_time.slice(0, 5)} -{' '}
                                {shop.closing_time.slice(0, 5)}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Address */}
                        <td>
                          <div style={{ color: 'var(--text-primary)', fontSize: 13 }}>{shop.address}</div>
                          {shop.latitude && shop.longitude && (
                            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                              Coords: {shop.latitude.toFixed(4)}, {shop.longitude.toFixed(4)}
                            </div>
                          )}
                        </td>

                        {/* Owner */}
                        <td>
                          <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: 13 }}>
                            {owner?.full_name || 'Unassigned'}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 1 }}>
                            {owner?.phone || 'No phone'}
                          </div>
                        </td>

                        {/* Status */}
                        <td>
                          <span className={`badge badge-${shop.status}`}>{shop.status}</span>
                        </td>

                        {/* Actions */}
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', alignItems: 'center' }}>
                            {isPending && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setActionTarget({ shop, nextStatus: 'approved' })}
                                  style={{
                                    background: 'var(--accent-green)',
                                    color: '#FFFFFF',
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
                                  onClick={() => setActionTarget({ shop, nextStatus: 'suspended' })}
                                  style={{
                                    background: '#FFFFFF',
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
                                onClick={() => setActionTarget({ shop, nextStatus: 'suspended' })}
                                style={{
                                  background: '#FFFFFF',
                                  border: '1px solid #D8D8D3',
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
                                onClick={() => setActionTarget({ shop, nextStatus: 'approved' })}
                                style={{
                                  background: 'var(--accent-gold)',
                                  color: '#FFFFFF',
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
                              onClick={() => toggleExpand(shop.id)}
                              style={{
                                background: '#FFFFFF',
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

                      {/* Expandable Details Subrow */}
                      {isExpanded && (
                        <tr>
                          <td colSpan={5} style={{ background: '#FAF9F6', padding: '16px 24px', borderBottom: '1px solid var(--border-color)' }}>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
                              <div>
                                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                                  Shop Identifier (UUID)
                                </span>
                                <p style={{ fontSize: 12, fontFamily: 'monospace', color: 'var(--text-primary)', marginTop: 2 }}>
                                  {shop.id}
                                </p>
                              </div>

                              <div>
                                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                                  Operating Schedule
                                </span>
                                <p style={{ fontSize: 13, color: 'var(--text-primary)', marginTop: 2 }}>
                                  {shop.opening_time} to {shop.closing_time}
                                </p>
                              </div>

                              <div>
                                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                                  Queue Status
                                </span>
                                <p style={{ fontSize: 13, color: 'var(--text-primary)', marginTop: 2 }}>
                                  {shop.is_queue_paused ? (
                                    <span style={{ color: 'var(--accent-amber)', fontWeight: 600 }}>Paused</span>
                                  ) : (
                                    <span style={{ color: 'var(--accent-green)', fontWeight: 600 }}>Active & Accepting</span>
                                  )}
                                </p>
                              </div>

                              <div>
                                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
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
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inline Status Change Confirmation Dialog */}
      {actionTarget && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 8 }}>
              Confirm Status Change: {actionTarget.nextStatus.toUpperCase()}
            </h3>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 16 }}>
              You are updating <strong>{actionTarget.shop.name}</strong> from{' '}
              <span className={`badge badge-${actionTarget.shop.status}`}>{actionTarget.shop.status}</span> to{' '}
              <span className={`badge badge-${actionTarget.nextStatus}`}>{actionTarget.nextStatus}</span>.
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
                Administrative Reason (Logged to Audit Trail)
              </label>
              <textarea
                rows={3}
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="e.g. Verified trade license, location inspection passed, or compliance notice..."
                style={{ width: '100%', resize: 'vertical' }}
              />
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setActionTarget(null);
                  setActionReason('');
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
                disabled={loading}
                onClick={confirmStatusChange}
                style={{
                  background:
                    actionTarget.nextStatus === 'approved' ? 'var(--accent-green)' : 'var(--accent-rose)',
                  color: '#FFFFFF',
                  padding: '9px 18px',
                  borderRadius: 8,
                  fontWeight: 700,
                  fontSize: 13
                }}
              >
                {loading ? 'Processing...' : `Confirm ${actionTarget.nextStatus.toUpperCase()}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
