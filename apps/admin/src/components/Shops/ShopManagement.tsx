import React, { useEffect, useState } from 'react';
import {
  filterAdminShopsByTypeAndStatus,
  type Profile,
  type SalonType,
  type Shop
} from '@quickcut/shared';
import { approveWebSalonTypeChange, updateWebShopStatus } from '../../services/adminWebShopService';
import { AdminWebShopsMap } from './AdminWebShopsMap';
import { ShopActionModal } from './ShopActionModal';
import { ShopTableRow } from './ShopTableRow';

interface ShopManagementProps {
  adminId: string;
  shops: Shop[];
  profiles: Profile[];
  onShopUpdated: (updatedShop: Shop) => void;
}

export function ShopManagement({ adminId, shops, profiles, onShopUpdated }: ShopManagementProps) {
  const [viewMode, setViewMode] = useState<'map' | 'table'>('map');
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'suspended'>('all');
  const [salonTypeFilter, setSalonTypeFilter] = useState<'all' | SalonType | 'unclassified'>('all');
  const [districtFilter, setDistrictFilter] = useState<string>('all');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);
  const [expandedShopIds, setExpandedShopIds] = useState<Record<string, boolean>>({});
  const [actionTarget, setActionTarget] = useState<{
    shop: Shop;
    nextStatus: Shop['status'];
  } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const getOwner = (ownerId: string) => profiles.find(p => p.id === ownerId);

  const toggleExpand = (id: string) => {
    setExpandedShopIds(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const districts = Array.from(
    new Set(shops.map(s => (s.district || '').trim()).filter(Boolean))
  ).sort();
  const cities = Array.from(new Set(shops.map(s => (s.city || '').trim()).filter(Boolean))).sort();

  const statusAndTypeFiltered = filterAdminShopsByTypeAndStatus(shops, salonTypeFilter, filter);

  const filteredShops = statusAndTypeFiltered.filter(s => {
    const matchesDistrict =
      districtFilter === 'all' || (s.district || '').trim() === districtFilter;
    const matchesCity = cityFilter === 'all' || (s.city || '').trim() === cityFilter;
    const owner = getOwner(s.owner_id);
    const ownerName = owner?.full_name || '';
    const query = searchTerm.toLowerCase();

    const matchesSearch =
      s.name.toLowerCase().includes(query) ||
      s.address.toLowerCase().includes(query) ||
      (s.city && s.city.toLowerCase().includes(query)) ||
      (s.district && s.district.toLowerCase().includes(query)) ||
      ownerName.toLowerCase().includes(query) ||
      (s.phone && s.phone.toLowerCase().includes(query));

    return matchesDistrict && matchesCity && matchesSearch;
  });

  const handleSalonTypeDecision = async (shop: Shop, approved: boolean) => {
    setFeedbackMessage(null);
    try {
      const updated = await approveWebSalonTypeChange({
        adminId,
        shop,
        approved
      });
      onShopUpdated(updated);
      setFeedbackMessage({
        type: 'success',
        text: `Salon type change ${approved ? 'approved' : 'rejected'} for "${shop.name}".`
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Database error occurred';
      setFeedbackMessage({ type: 'error', text: `Failed to update salon type: ${msg}` });
    }
  };

  useEffect(() => {
    if (filteredShops.length === 0) {
      setSelectedShopId(null);
      return;
    }
    if (!selectedShopId || !filteredShops.some(s => s.id === selectedShopId)) {
      setSelectedShopId(filteredShops[0].id);
    }
  }, [filteredShops, selectedShopId]);

  const confirmStatusChange = async () => {
    if (!actionTarget) return;
    const { shop, nextStatus } = actionTarget;
    setLoading(true);
    setFeedbackMessage(null);

    try {
      const updated = await updateWebShopStatus({
        adminId,
        shop,
        nextStatus,
        reason: actionReason
      });

      onShopUpdated(updated);
      setFeedbackMessage({
        type: 'success',
        text: `Shop "${shop.name}" status updated to ${nextStatus.toUpperCase()}.`
      });
      setActionTarget(null);
      setActionReason('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Database error occurred';
      setFeedbackMessage({
        type: 'error',
        text: `Failed to update status: ${msg}`
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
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
            Review new shop onboarding applications, oversee operational status, and manage partner
            permissions.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            placeholder="Search shops, city, district, or owner..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            style={{ width: 240 }}
          />

          <select
            aria-label="Filter by district"
            value={districtFilter}
            onChange={e => setDistrictFilter(e.target.value)}
          >
            <option value="all">All Districts</option>
            {districts.map(d => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by city"
            value={cityFilter}
            onChange={e => setCityFilter(e.target.value)}
          >
            <option value="all">All Cities</option>
            {cities.map(c => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by salon type"
            value={salonTypeFilter}
            onChange={e => setSalonTypeFilter(e.target.value as 'all' | SalonType | 'unclassified')}
          >
            <option value="all">All Salon Types</option>
            <option value="men">Men&apos;s Salons</option>
            <option value="women">Women&apos;s Salons</option>
            <option value="unisex">Unisex Salons</option>
            <option value="unclassified">Unclassified</option>
          </select>

          <div
            style={{
              display: 'flex',
              background: 'var(--bg-card)',
              borderRadius: 8,
              padding: 3,
              border: '1px solid var(--border-color)',
              boxShadow: 'var(--shadow-sm)'
            }}
          >
            {(['all', 'pending', 'approved', 'suspended'] as const).map(tab => {
              const count =
                tab === 'all' ? shops.length : shops.filter(s => s.status === tab).length;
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
                    color: isActive ? 'var(--text-inverse)' : 'var(--text-secondary)',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {tab} ({count})
                </button>
              );
            })}
          </div>

          <div
            style={{
              display: 'flex',
              background: 'var(--bg-card)',
              borderRadius: 8,
              padding: 3,
              border: '1px solid var(--border-color)',
              boxShadow: 'var(--shadow-sm)'
            }}
          >
            {(['map', 'table'] as const).map(mode => {
              const isActive = viewMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setViewMode(mode)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 700,
                    background: isActive ? 'var(--accent-gold)' : 'transparent',
                    color: isActive ? 'var(--text-inverse)' : 'var(--text-secondary)',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {mode === 'map' ? 'Map View' : 'Table View'}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {viewMode === 'map' ? (
        <AdminWebShopsMap
          shops={filteredShops}
          profiles={profiles}
          selectedShopId={selectedShopId}
          onSelectShop={setSelectedShopId}
          onSelectAction={(shop, nextStatus) => setActionTarget({ shop, nextStatus })}
        />
      ) : (
        <div className="admin-card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-responsive">
            <table className="record-table">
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
                    <td
                      colSpan={5}
                      style={{
                        textAlign: 'center',
                        padding: '48px 16px',
                        color: 'var(--text-muted)'
                      }}
                    >
                      <div
                        style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-secondary)' }}
                      >
                        No shops found
                      </div>
                      <p style={{ fontSize: 13, marginTop: 4 }}>
                        There are no registered barbershops matching your current filter or search
                        criteria.
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredShops.map(shop => (
                    <ShopTableRow
                      key={shop.id}
                      shop={shop}
                      owner={getOwner(shop.owner_id)}
                      isExpanded={!!expandedShopIds[shop.id]}
                      onToggleExpand={() => toggleExpand(shop.id)}
                      onSelectAction={nextStatus => setActionTarget({ shop, nextStatus })}
                      onApproveSalonType={approved => void handleSalonTypeDecision(shop, approved)}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ShopActionModal
        actionTarget={actionTarget}
        actionReason={actionReason}
        loading={loading}
        onChangeReason={setActionReason}
        onCancel={() => {
          setActionTarget(null);
          setActionReason('');
        }}
        onConfirm={() => void confirmStatusChange()}
      />
    </div>
  );
}
