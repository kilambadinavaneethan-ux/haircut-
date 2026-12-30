import React from 'react';
import { THEME } from '../../theme';
import { OwnerTabKey } from '../../utils/ownerStats';
import { IconMenu, IconPause, IconPlay, IconPlus, IconRefresh } from '../../components/Icons';

interface TopHeaderBarProps {
  menuOpen: boolean;
  activeTab: OwnerTabKey;
  shopName?: string | null;
  isQueuePaused: boolean;
  onOpenMobileMenu: () => void;
  onBackToOverview: () => void;
  onAddService: () => void;
  onToggleQueuePaused: () => void;
  onRefresh: () => void;
}

const TAB_TITLES: Record<OwnerTabKey, string> = {
  overview: 'Shop Overview',
  queue: 'Live Queue Monitor',
  wallet: 'Trimmly Business Wallet',
  services: 'Services & Pricing',
  staff: 'Barbers & Staff Team',
  settings: 'Shop Settings'
};

export function TopHeaderBar({
  menuOpen,
  activeTab,
  shopName,
  isQueuePaused,
  onOpenMobileMenu,
  onBackToOverview,
  onAddService,
  onToggleQueuePaused,
  onRefresh
}: TopHeaderBarProps) {
  return (
    <header
      style={{
        backgroundColor: THEME.colors.card,
        borderBottom: `1px solid ${THEME.colors.border}`,
        padding: '16px 28px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        position: 'sticky',
        top: 0,
        zIndex: 40
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="mobile-menu-btn"
          aria-label="Open navigation"
          aria-controls="portal-navigation"
          aria-expanded={menuOpen}
          style={{
            background: 'none',
            color: THEME.colors.textPrimary,
            padding: 6,
            display: 'none',
            borderRadius: THEME.radii.sm
          }}
        >
          <IconMenu size={22} />
        </button>

        {activeTab !== 'overview' && (
          <button
            type="button"
            className="overview-link"
            onClick={onBackToOverview}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 12px',
              backgroundColor: THEME.colors.brandGoldLight,
              border: `1px solid ${THEME.colors.brandGoldBorder}`,
              borderRadius: THEME.radii.sm,
              color: THEME.colors.brandGold,
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            ← Back to Overview
          </button>
        )}

        <div>
          <h2
            style={{
              fontSize: 19,
              fontWeight: 800,
              color: THEME.colors.brandEspresso,
              margin: 0,
              textTransform: 'capitalize'
            }}
          >
            {TAB_TITLES[activeTab]}
          </h2>
          <p style={{ fontSize: 12, color: THEME.colors.textSecondary, margin: '2px 0 0 0' }}>
            {shopName || 'No shop selected'} • Live Platform Sync
          </p>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {activeTab === 'services' && (
          <button
            type="button"
            onClick={onAddService}
            style={{
              backgroundColor: THEME.colors.brandGold,
              color: THEME.colors.brandEspresso,
              padding: '8px 16px',
              borderRadius: THEME.radii.md,
              fontSize: 13,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            <IconPlus size={16} />
            <span>Add Service</span>
          </button>
        )}

        {activeTab === 'queue' && (
          <button
            type="button"
            onClick={onToggleQueuePaused}
            style={{
              backgroundColor: isQueuePaused
                ? THEME.colors.status.warningBg
                : THEME.colors.status.successBg,
              border: `1px solid ${
                isQueuePaused
                  ? THEME.colors.status.warningBorder
                  : THEME.colors.status.successBorder
              }`,
              color: isQueuePaused ? THEME.colors.status.warning : THEME.colors.status.success,
              padding: '7px 14px',
              borderRadius: THEME.radii.md,
              fontSize: 12,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            {isQueuePaused ? <IconPlay size={14} /> : <IconPause size={14} />}
            <span>{isQueuePaused ? 'Resume Queue' : 'Queue Active (Pause)'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onRefresh}
          style={{
            backgroundColor: THEME.colors.card,
            border: `1px solid ${THEME.colors.border}`,
            color: THEME.colors.textSecondary,
            padding: '8px',
            borderRadius: THEME.radii.md,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
          title="Refresh Data"
        >
          <IconRefresh size={16} />
        </button>
      </div>
    </header>
  );
}
