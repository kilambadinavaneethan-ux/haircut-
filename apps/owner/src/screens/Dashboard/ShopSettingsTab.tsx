import React from 'react';
import { Shop } from '@quickcut/shared';
import { THEME } from '../../theme';
import { IconPlus } from '../../components/Icons';

interface ShopSettingsTabProps {
  activeShop: Shop;
  onOpenSubmitShop: () => void;
}

export function ShopSettingsTab({ activeShop, onOpenSubmitShop }: ShopSettingsTabProps) {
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
              Public details visible to customers on the QuickCut mobile app.
            </p>
          </div>
          <span className={`badge badge-${activeShop.status}`}>{activeShop.status}</span>
        </div>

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
              style={{ margin: 0, fontSize: 14, fontWeight: 700, color: THEME.colors.textPrimary }}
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
              style={{ margin: 0, fontSize: 14, fontWeight: 700, color: THEME.colors.textPrimary }}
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
              style={{ margin: 0, fontSize: 14, fontWeight: 700, color: THEME.colors.textPrimary }}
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
              style={{ margin: 0, fontSize: 14, fontWeight: 700, color: THEME.colors.textPrimary }}
            >
              {activeShop.opening_time} - {activeShop.closing_time}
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
              style={{ margin: 0, fontSize: 14, fontWeight: 700, color: THEME.colors.textPrimary }}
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
            <p style={{ margin: 0, fontSize: 12, fontWeight: 500, color: THEME.colors.textMuted }}>
              {activeShop.id}
            </p>
          </div>
        </div>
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
