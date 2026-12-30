import React, { useEffect, useState } from 'react';
import {
  formatShopTime12h,
  parseAndFormatShopTime,
  SALON_FACILITY_DEFS,
  SALON_TYPE_BADGES,
  type SalonType,
  Shop
} from '@quickcut/shared';
import { THEME } from '../../theme';
import { IconAlertCircle, IconPlus } from '../../components/Icons';
import {
  CLOSING_TIME_PRESETS,
  OPENING_TIME_PRESETS,
  ShopTimePicker
} from '../../components/Shop/ShopTimePicker';
import { ShopHolidaysPanel } from '../../components/Shop/ShopHolidaysPanel';
import { fetchOwnerWebFacilities } from '../../services/ownerWebShopService';

interface ShopSettingsTabProps {
  activeShop: Shop;
  onSaveShopSettings: (values: {
    name: string;
    address: string;
    phone: string | null;
    openingTime: string;
    closingTime: string;
    city?: string | null;
    district?: string | null;
    queueCapacity?: number | null;
    emergencyClosed?: boolean;
    offerLabel?: string | null;
    weeklyHolidays?: number[];
    salonType?: SalonType | null;
    supportsLiveQueue?: boolean;
    supportsAppointments?: boolean;
    supportsWalkins?: boolean;
    privateRoomAvailable?: boolean;
    facilities?: Record<string, boolean>;
  }) => Promise<void>;
  onOpenSubmitShop: () => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function ShopSettingsTab({
  activeShop,
  onSaveShopSettings,
  onOpenSubmitShop
}: ShopSettingsTabProps) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(activeShop.name);
  const [phone, setPhone] = useState(activeShop.phone || '');
  const [address, setAddress] = useState(activeShop.address);
  const [city, setCity] = useState(activeShop.city || '');
  const [district, setDistrict] = useState(activeShop.district || '');
  const [queueCapacity, setQueueCapacity] = useState(
    activeShop.queue_capacity != null ? String(activeShop.queue_capacity) : ''
  );
  const [emergencyClosed, setEmergencyClosed] = useState(Boolean(activeShop.emergency_closed));
  const [offerLabel, setOfferLabel] = useState(activeShop.offer_label || '');
  const [weeklyHolidays, setWeeklyHolidays] = useState<number[]>(activeShop.weekly_holidays || []);
  const [openingTime, setOpeningTime] = useState(activeShop.opening_time || '09:00:00');
  const [closingTime, setClosingTime] = useState(activeShop.closing_time || '21:00:00');
  const [salonType, setSalonType] = useState<SalonType | null>(
    (activeShop.salon_type as SalonType | null | undefined) ?? null
  );
  const [supportsLiveQueue, setSupportsLiveQueue] = useState(
    activeShop.supports_live_queue ?? true
  );
  const [supportsAppointments, setSupportsAppointments] = useState(
    activeShop.supports_appointments ?? true
  );
  const [supportsWalkins, setSupportsWalkins] = useState(activeShop.supports_walkins ?? true);
  const [privateRoomAvailable, setPrivateRoomAvailable] = useState(
    Boolean(activeShop.private_room_available)
  );
  const [facilities, setFacilities] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setEditing(false);
    setName(activeShop.name);
    setPhone(activeShop.phone || '');
    setAddress(activeShop.address);
    setCity(activeShop.city || '');
    setDistrict(activeShop.district || '');
    setQueueCapacity(activeShop.queue_capacity != null ? String(activeShop.queue_capacity) : '');
    setEmergencyClosed(Boolean(activeShop.emergency_closed));
    setOfferLabel(activeShop.offer_label || '');
    setWeeklyHolidays(activeShop.weekly_holidays || []);
    setOpeningTime(activeShop.opening_time || '09:00:00');
    setClosingTime(activeShop.closing_time || '21:00:00');
    setSalonType((activeShop.salon_type as SalonType | null | undefined) ?? null);
    setSupportsLiveQueue(activeShop.supports_live_queue ?? true);
    setSupportsAppointments(activeShop.supports_appointments ?? true);
    setSupportsWalkins(activeShop.supports_walkins ?? true);
    setPrivateRoomAvailable(Boolean(activeShop.private_room_available));
    setErrorMsg(null);
    void fetchOwnerWebFacilities(activeShop.id).then(loaded => {
      if (!loaded) return;
      const map: Record<string, boolean> = {};
      for (const def of SALON_FACILITY_DEFS) {
        map[def.key] = Boolean(loaded[def.key]);
      }
      setFacilities(map);
    });
  }, [
    activeShop.id,
    activeShop.name,
    activeShop.phone,
    activeShop.address,
    activeShop.city,
    activeShop.district,
    activeShop.queue_capacity,
    activeShop.emergency_closed,
    activeShop.offer_label,
    activeShop.weekly_holidays,
    activeShop.opening_time,
    activeShop.closing_time,
    activeShop.salon_type,
    activeShop.supports_live_queue,
    activeShop.supports_appointments,
    activeShop.supports_walkins,
    activeShop.private_room_available
  ]);

  const handleCancelEdit = () => {
    setEditing(false);
    setName(activeShop.name);
    setPhone(activeShop.phone || '');
    setAddress(activeShop.address);
    setCity(activeShop.city || '');
    setDistrict(activeShop.district || '');
    setQueueCapacity(activeShop.queue_capacity != null ? String(activeShop.queue_capacity) : '');
    setEmergencyClosed(Boolean(activeShop.emergency_closed));
    setOfferLabel(activeShop.offer_label || '');
    setWeeklyHolidays(activeShop.weekly_holidays || []);
    setOpeningTime(activeShop.opening_time || '09:00:00');
    setClosingTime(activeShop.closing_time || '21:00:00');
    setErrorMsg(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanName = name.trim();
    const cleanAddress = address.trim();
    if (!cleanName || !cleanAddress) {
      setErrorMsg('Shop name and physical address are required.');
      return;
    }

    const formattedOpen = parseAndFormatShopTime(openingTime);
    if (!formattedOpen) {
      setErrorMsg('Please enter a valid opening time.');
      return;
    }

    const formattedClose = parseAndFormatShopTime(closingTime);
    if (!formattedClose) {
      setErrorMsg('Please enter a valid closing time.');
      return;
    }

    const parsedCap = queueCapacity.trim() ? Number(queueCapacity.trim()) : null;
    if (parsedCap !== null && (!Number.isInteger(parsedCap) || parsedCap <= 0)) {
      setErrorMsg('Queue capacity must be a positive whole number or left blank.');
      return;
    }

    setSaving(true);
    try {
      await onSaveShopSettings({
        name: cleanName,
        address: cleanAddress,
        phone: phone.trim() || null,
        openingTime: formattedOpen,
        closingTime: formattedClose,
        city: city.trim() || null,
        district: district.trim() || null,
        queueCapacity: parsedCap,
        emergencyClosed,
        offerLabel: offerLabel.trim() || null,
        weeklyHolidays,
        salonType,
        supportsLiveQueue,
        supportsAppointments,
        supportsWalkins,
        privateRoomAvailable,
        facilities
      });
      setEditing(false);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update shop settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div
        style={{
          backgroundColor: THEME.colors.card,
          border: `1px solid ${THEME.colors.border}`,
          borderRadius: THEME.radii.xl,
          padding: '24px',
          boxShadow: THEME.shadows.card
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 16
          }}
        >
          <div>
            <h3
              style={{ margin: 0, fontSize: 17, fontWeight: 700, color: THEME.colors.textPrimary }}
            >
              Shop Information & Profile
            </h3>
            <p style={{ margin: '4px 0 0 0', fontSize: 13, color: THEME.colors.textSecondary }}>
              Public details and operating hours visible to customers on the Trimmly app.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className={`badge badge-${activeShop.status}`}>{activeShop.status}</span>
            {!editing ? (
              <button
                type="button"
                onClick={() => setEditing(true)}
                style={{
                  backgroundColor: THEME.colors.brandGold,
                  color: THEME.colors.brandEspresso,
                  padding: '8px 14px',
                  borderRadius: THEME.radii.md,
                  fontSize: 12,
                  fontWeight: 700
                }}
              >
                Edit Shop & Hours
              </button>
            ) : null}
          </div>
        </div>

        {errorMsg ? (
          <div
            style={{
              backgroundColor: THEME.colors.status.errorBg,
              border: `1px solid ${THEME.colors.status.errorBorder}`,
              color: THEME.colors.status.error,
              padding: '10px 14px',
              borderRadius: THEME.radii.md,
              fontSize: 13,
              marginBottom: 16,
              display: 'flex',
              alignItems: 'center',
              gap: 8
            }}
          >
            <IconAlertCircle size={16} color={THEME.colors.status.error} />
            <span>{errorMsg}</span>
          </div>
        ) : null}

        {editing ? (
          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div
              className="stack-grid"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                gap: 16
              }}
            >
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 12,
                    fontWeight: 600,
                    color: THEME.colors.textPrimary,
                    marginBottom: 6
                  }}
                >
                  Shop Name *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  disabled={saving}
                  style={{ width: '100%', boxSizing: 'border-box' }}
                  required
                />
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 12,
                    fontWeight: 600,
                    color: THEME.colors.textPrimary,
                    marginBottom: 6
                  }}
                >
                  Phone Contact
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  disabled={saving}
                  placeholder="+91 98765 43210"
                  style={{ width: '100%', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label
                  style={{
                    display: 'block',
                    fontSize: 12,
                    fontWeight: 600,
                    color: THEME.colors.textPrimary,
                    marginBottom: 6
                  }}
                >
                  Physical Address *
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={e => setAddress(e.target.value)}
                  disabled={saving}
                  style={{ width: '100%', boxSizing: 'border-box' }}
                  required
                />
              </div>

              <ShopTimePicker
                label="Opening Time"
                value={openingTime}
                onChange={setOpeningTime}
                presets={OPENING_TIME_PRESETS}
                fallbackTime="09:00:00"
                disabled={saving}
              />

              <ShopTimePicker
                label="Closing Time"
                value={closingTime}
                onChange={setClosingTime}
                presets={CLOSING_TIME_PRESETS}
                fallbackTime="21:00:00"
                disabled={saving}
              />

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 12,
                    fontWeight: 600,
                    color: THEME.colors.textPrimary,
                    marginBottom: 6
                  }}
                >
                  City
                </label>
                <input
                  type="text"
                  value={city}
                  onChange={e => setCity(e.target.value)}
                  placeholder="e.g. Chennai"
                  disabled={saving}
                  style={{ width: '100%', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 12,
                    fontWeight: 600,
                    color: THEME.colors.textPrimary,
                    marginBottom: 6
                  }}
                >
                  District
                </label>
                <input
                  type="text"
                  value={district}
                  onChange={e => setDistrict(e.target.value)}
                  placeholder="e.g. Chennai"
                  disabled={saving}
                  style={{ width: '100%', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 12,
                    fontWeight: 600,
                    color: THEME.colors.textPrimary,
                    marginBottom: 6
                  }}
                >
                  Max Queue Capacity (optional)
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={queueCapacity}
                  onChange={e => setQueueCapacity(e.target.value)}
                  placeholder="Unlimited"
                  disabled={saving}
                  style={{ width: '100%', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 12,
                    fontWeight: 600,
                    color: THEME.colors.textPrimary,
                    marginBottom: 6
                  }}
                >
                  Special Offer Label (optional)
                </label>
                <input
                  type="text"
                  maxLength={50}
                  value={offerLabel}
                  onChange={e => setOfferLabel(e.target.value)}
                  placeholder="e.g. 10% off weekday cuts"
                  disabled={saving}
                  style={{ width: '100%', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <input
                  id="emergency-closed"
                  type="checkbox"
                  checked={emergencyClosed}
                  onChange={e => setEmergencyClosed(e.target.checked)}
                  disabled={saving}
                />
                <label
                  htmlFor="emergency-closed"
                  style={{ fontSize: 13, fontWeight: 600, color: THEME.colors.textPrimary }}
                >
                  Emergency closure (block new online bookings today)
                </label>
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label
                  style={{
                    display: 'block',
                    fontSize: 12,
                    fontWeight: 600,
                    color: THEME.colors.textPrimary,
                    marginBottom: 8
                  }}
                >
                  Salon Classification *
                </label>
                <div
                  className="stack-grid"
                  style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}
                >
                  {(['men', 'women', 'unisex'] as const).map(type => {
                    const meta = SALON_TYPE_BADGES[type];
                    const selected = salonType === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        disabled={saving}
                        onClick={() => setSalonType(type)}
                        style={{
                          textAlign: 'left',
                          padding: '10px 12px',
                          borderRadius: THEME.radii.md,
                          border: `${selected ? 2 : 1}px solid ${selected ? meta.color : THEME.colors.border}`,
                          backgroundColor: selected ? meta.bgColor : THEME.colors.bg,
                          cursor: 'pointer'
                        }}
                      >
                        <div style={{ fontSize: 13, fontWeight: 700 }}>{meta.label}</div>
                        <div style={{ fontSize: 11, color: THEME.colors.textSecondary }}>
                          {meta.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ gridColumn: '1 / -1', display: 'flex', flexWrap: 'wrap', gap: 14 }}>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 600
                  }}
                >
                  <input
                    type="checkbox"
                    checked={supportsLiveQueue}
                    onChange={e => setSupportsLiveQueue(e.target.checked)}
                    disabled={saving}
                  />
                  Accept Live Queue
                </label>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 600
                  }}
                >
                  <input
                    type="checkbox"
                    checked={supportsAppointments}
                    onChange={e => setSupportsAppointments(e.target.checked)}
                    disabled={saving}
                  />
                  Accept Appointments
                </label>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 600
                  }}
                >
                  <input
                    type="checkbox"
                    checked={supportsWalkins}
                    onChange={e => setSupportsWalkins(e.target.checked)}
                    disabled={saving}
                  />
                  Accept Walk-ins
                </label>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 600
                  }}
                >
                  <input
                    type="checkbox"
                    checked={privateRoomAvailable}
                    onChange={e => setPrivateRoomAvailable(e.target.checked)}
                    disabled={saving}
                  />
                  Private / Bridal Room
                </label>
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label
                  style={{
                    display: 'block',
                    fontSize: 12,
                    fontWeight: 600,
                    color: THEME.colors.textPrimary,
                    marginBottom: 8
                  }}
                >
                  Available Facilities
                </label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {SALON_FACILITY_DEFS.map(def => {
                    const active = Boolean(facilities[def.key]);
                    return (
                      <button
                        key={def.key}
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          setFacilities(prev => ({ ...prev, [def.key]: !prev[def.key] }))
                        }
                        style={{
                          padding: '6px 10px',
                          borderRadius: 999,
                          fontSize: 11,
                          fontWeight: 600,
                          border: `1px solid ${active ? THEME.colors.brandGold : THEME.colors.border}`,
                          backgroundColor: active
                            ? THEME.colors.brandGoldLight
                            : THEME.colors.bgSubtle,
                          color: THEME.colors.textPrimary,
                          cursor: 'pointer'
                        }}
                      >
                        {def.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label
                  style={{
                    display: 'block',
                    fontSize: 12,
                    fontWeight: 600,
                    color: THEME.colors.textPrimary,
                    marginBottom: 6
                  }}
                >
                  Weekly Closed Days
                </label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {WEEKDAYS.map((dayLabel, dayIdx) => {
                    const selected = weeklyHolidays.includes(dayIdx);
                    return (
                      <button
                        key={dayLabel}
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          setWeeklyHolidays(prev =>
                            prev.includes(dayIdx)
                              ? prev.filter(d => d !== dayIdx)
                              : [...prev, dayIdx].sort((a, b) => a - b)
                          )
                        }
                        style={{
                          padding: '6px 12px',
                          borderRadius: THEME.radii.sm,
                          fontSize: 12,
                          fontWeight: 700,
                          backgroundColor: selected
                            ? THEME.colors.brandGold
                            : THEME.colors.bgSubtle,
                          color: selected ? THEME.colors.brandEspresso : THEME.colors.textSecondary,
                          border: `1px solid ${selected ? THEME.colors.brandGold : THEME.colors.border}`
                        }}
                      >
                        {dayLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                onClick={handleCancelEdit}
                disabled={saving}
                style={{
                  backgroundColor: THEME.colors.card,
                  border: `1px solid ${THEME.colors.border}`,
                  color: THEME.colors.textSecondary,
                  padding: '9px 16px',
                  borderRadius: THEME.radii.md,
                  fontSize: 13,
                  fontWeight: 600
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                style={{
                  backgroundColor: THEME.colors.brandGold,
                  color: THEME.colors.brandEspresso,
                  padding: '9px 20px',
                  borderRadius: THEME.radii.md,
                  fontSize: 13,
                  fontWeight: 700
                }}
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        ) : (
          <div
            className="stack-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: 16
            }}
          >
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 12,
                  fontWeight: 600,
                  color: THEME.colors.textMuted,
                  marginBottom: 4
                }}
              >
                Shop Name
              </label>
              <p
                style={{
                  margin: 0,
                  fontSize: 14,
                  fontWeight: 700,
                  color: THEME.colors.textPrimary
                }}
              >
                {activeShop.name}
              </p>
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 12,
                  fontWeight: 600,
                  color: THEME.colors.textMuted,
                  marginBottom: 4
                }}
              >
                Phone Contact
              </label>
              <p
                style={{
                  margin: 0,
                  fontSize: 14,
                  fontWeight: 700,
                  color: THEME.colors.textPrimary
                }}
              >
                {activeShop.phone || 'Not specified'}
              </p>
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 12,
                  fontWeight: 600,
                  color: THEME.colors.textMuted,
                  marginBottom: 4
                }}
              >
                Physical Address
              </label>
              <p
                style={{
                  margin: 0,
                  fontSize: 14,
                  fontWeight: 700,
                  color: THEME.colors.textPrimary
                }}
              >
                {activeShop.address}
              </p>
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 12,
                  fontWeight: 600,
                  color: THEME.colors.textMuted,
                  marginBottom: 4
                }}
              >
                Operating Hours
              </label>
              <p
                style={{
                  margin: 0,
                  fontSize: 14,
                  fontWeight: 700,
                  color: THEME.colors.textPrimary
                }}
              >
                {formatShopTime12h(activeShop.opening_time)} –{' '}
                {formatShopTime12h(activeShop.closing_time)}
              </p>
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 12,
                  fontWeight: 600,
                  color: THEME.colors.textMuted,
                  marginBottom: 4
                }}
              >
                Weekly Holidays
              </label>
              <p
                style={{
                  margin: 0,
                  fontSize: 14,
                  fontWeight: 700,
                  color: THEME.colors.textPrimary
                }}
              >
                {activeShop.weekly_holidays && activeShop.weekly_holidays.length > 0
                  ? activeShop.weekly_holidays.map(d => WEEKDAYS[d] ?? d).join(', ')
                  : 'Open all week'}
              </p>
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 12,
                  fontWeight: 600,
                  color: THEME.colors.textMuted,
                  marginBottom: 4
                }}
              >
                GPS Coordinates
              </label>
              <p
                style={{
                  margin: 0,
                  fontSize: 14,
                  fontWeight: 700,
                  color: THEME.colors.textPrimary
                }}
              >
                Lat: {activeShop.latitude}, Long: {activeShop.longitude}
              </p>
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 12,
                  fontWeight: 600,
                  color: THEME.colors.textMuted,
                  marginBottom: 4
                }}
              >
                Shop Unique ID
              </label>
              <p
                style={{ margin: 0, fontSize: 12, fontWeight: 500, color: THEME.colors.textMuted }}
              >
                {activeShop.id}
              </p>
            </div>
          </div>
        )}
      </div>

      <ShopHolidaysPanel shopId={activeShop.id} />

      <div
        style={{
          backgroundColor: THEME.colors.card,
          border: `1px solid ${THEME.colors.border}`,
          borderRadius: THEME.radii.xl,
          padding: '24px',
          boxShadow: THEME.shadows.card
        }}
      >
        <h3
          style={{
            margin: '0 0 4px 0',
            fontSize: 17,
            fontWeight: 700,
            color: THEME.colors.textPrimary
          }}
        >
          Manage Locations
        </h3>
        <p style={{ margin: '0 0 16px 0', fontSize: 13, color: THEME.colors.textSecondary }}>
          Have another branch or franchise? Submit a new shop application for platform approval.
        </p>

        <button
          type="button"
          onClick={onOpenSubmitShop}
          style={{
            backgroundColor: THEME.colors.brandEspresso,
            color: THEME.colors.textInverse,
            padding: '10px 20px',
            borderRadius: THEME.radii.md,
            fontSize: 13,
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8
          }}
        >
          <IconPlus size={16} />
          <span>Register Another Barbershop</span>
        </button>
      </div>
    </div>
  );
}
