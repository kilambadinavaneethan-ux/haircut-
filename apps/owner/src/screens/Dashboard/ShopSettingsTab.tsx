import React, { useEffect, useState } from 'react';
import { Shop, formatShopTime12h, parseAndFormatShopTime } from '@quickcut/shared';
import { THEME } from '../../theme';
import { IconAlertCircle, IconPlus } from '../../components/Icons';
import {
  CLOSING_TIME_PRESETS,
  OPENING_TIME_PRESETS,
  ShopTimePicker
} from '../../components/Shop/ShopTimePicker';

interface ShopSettingsTabProps {
  activeShop: Shop;
  onSaveShopSettings: (values: {
    name: string;
    address: string;
    phone: string | null;
    openingTime: string;
    closingTime: string;
  }) => Promise<void>;
  onOpenSubmitShop: () => void;
}

export function ShopSettingsTab({
  activeShop,
  onSaveShopSettings,
  onOpenSubmitShop
}: ShopSettingsTabProps) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(activeShop.name);
  const [phone, setPhone] = useState(activeShop.phone || '');
  const [address, setAddress] = useState(activeShop.address);
  const [openingTime, setOpeningTime] = useState(activeShop.opening_time || '09:00:00');
  const [closingTime, setClosingTime] = useState(activeShop.closing_time || '21:00:00');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setEditing(false);
    setName(activeShop.name);
    setPhone(activeShop.phone || '');
    setAddress(activeShop.address);
    setOpeningTime(activeShop.opening_time || '09:00:00');
    setClosingTime(activeShop.closing_time || '21:00:00');
    setErrorMsg(null);
  }, [
    activeShop.id,
    activeShop.name,
    activeShop.phone,
    activeShop.address,
    activeShop.opening_time,
    activeShop.closing_time
  ]);

  const handleCancelEdit = () => {
    setEditing(false);
    setName(activeShop.name);
    setPhone(activeShop.phone || '');
    setAddress(activeShop.address);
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

    setSaving(true);
    try {
      await onSaveShopSettings({
        name: cleanName,
        address: cleanAddress,
        phone: phone.trim() || null,
        openingTime: formattedOpen,
        closingTime: formattedClose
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
              Public details and operating hours visible to customers on the QuickCut app.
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
