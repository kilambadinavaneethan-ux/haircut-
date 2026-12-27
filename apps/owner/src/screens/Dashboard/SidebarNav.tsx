import React from 'react';
import { Shop } from '@quickcut/shared';
import { THEME } from '../../theme';
import { OwnerTabKey } from '../../utils/ownerStats';
import { IconChevronDown, IconClose, IconLogout } from '../../components/Icons';

export interface SidebarNavItem {
  id: OwnerTabKey;
  label: string;
  icon: React.FC<{ size?: number; color?: string }>;
  count?: number;
}

interface SidebarNavProps {
  navItems: SidebarNavItem[];
  activeTab: OwnerTabKey;
  onSelectTab: (tab: OwnerTabKey) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  shops: Shop[];
  activeShop: Shop | null;
  activeShopId: string | null;
  onSelectShop: (shopId: string) => void;
  onOpenNewShop: () => void;
  userEmail: string;
  onSignOut: () => void;
}

export function SidebarNav({
  navItems,
  activeTab,
  onSelectTab,
  mobileOpen,
  onCloseMobile,
  shops,
  activeShop,
  activeShopId,
  onSelectShop,
  onOpenNewShop,
  userEmail,
  onSignOut
}: SidebarNavProps) {
  return (
    <aside
      id="portal-navigation"
      aria-label="Owner navigation"
      style={{
        width: 260,
        backgroundColor: THEME.colors.sidebar,
        color: THEME.colors.sidebarText,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        position: 'sticky',
        top: 0,
        height: '100vh',
        zIndex: 90,
        transition: 'transform 0.25s ease',
        boxShadow: THEME.shadows.sidebar
      }}
      className={`sidebar-nav ${mobileOpen ? 'sidebar-open' : ''}`}
    >
      <div>
        <div
          style={{
            padding: '24px 20px',
            borderBottom: `1px solid ${THEME.colors.sidebarDivider}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}
        >
          <button
            type="button"
            onClick={() => {
              onSelectTab('overview');
              onCloseMobile();
            }}
            aria-label="Go to dashboard"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              background: 'transparent',
              padding: 0,
              textAlign: 'left',
              cursor: 'pointer'
            }}
          >
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: THEME.radii.md,
                background: '#381B15',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <img
                src="/trimly-logo-transparent.png"
                alt="Trimly Partner"
                style={{ width: 26, height: 26, objectFit: 'contain' }}
              />
            </div>
            <div>
              <h1
                style={{
                  margin: 0,
                  fontSize: 16,
                  fontWeight: 800,
                  color: THEME.colors.textInverse
                }}
              >
                Trimly Partner
              </h1>
              <p
                style={{ margin: 0, fontSize: 11, color: THEME.colors.brandGold, fontWeight: 600 }}
              >
                Owner Dashboard
              </p>
            </div>
          </button>

          <button
            type="button"
            aria-label="Close navigation"
            onClick={onCloseMobile}
            className="mobile-close-btn"
            style={{
              background: 'none',
              color: THEME.colors.sidebarText,
              padding: 4,
              display: 'none'
            }}
          >
            <IconClose size={20} />
          </button>
        </div>

        <div
          style={{ padding: '16px 20px', borderBottom: `1px solid ${THEME.colors.sidebarDivider}` }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 6
            }}
          >
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: THEME.colors.sidebarTextMuted,
                textTransform: 'uppercase'
              }}
            >
              Active Barbershop
            </span>
            <button
              type="button"
              onClick={onOpenNewShop}
              style={{
                background: 'none',
                color: THEME.colors.brandGold,
                fontSize: 11,
                fontWeight: 700,
                padding: 0
              }}
            >
              + New Shop
            </button>
          </div>

          {shops.length > 0 ? (
            <div style={{ position: 'relative' }}>
              <select
                value={activeShopId || ''}
                onChange={e => onSelectShop(e.target.value)}
                style={{
                  width: '100%',
                  backgroundColor: THEME.colors.sidebarCard,
                  color: THEME.colors.textInverse,
                  border: `1px solid ${THEME.colors.brandGoldBorder}`,
                  padding: '8px 30px 8px 12px',
                  fontSize: 13,
                  fontWeight: 600,
                  appearance: 'none',
                  borderRadius: THEME.radii.sm
                }}
              >
                {shops.map(shop => (
                  <option key={shop.id} value={shop.id}>
                    {shop.name} ({shop.status})
                  </option>
                ))}
              </select>
              <span
                style={{
                  position: 'absolute',
                  right: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  pointerEvents: 'none',
                  color: THEME.colors.brandGold,
                  display: 'flex'
                }}
              >
                <IconChevronDown size={14} />
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenNewShop}
              style={{
                width: '100%',
                padding: '8px',
                backgroundColor: THEME.colors.brandGoldLight,
                border: `1px dashed ${THEME.colors.brandGoldBorder}`,
                color: THEME.colors.brandGold,
                fontSize: 12,
                fontWeight: 600,
                borderRadius: THEME.radii.sm
              }}
            >
              + Register First Shop
            </button>
          )}

          {activeShop && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8 }}>
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: THEME.radii.full,
                  backgroundColor:
                    activeShop.status === 'approved'
                      ? THEME.colors.status.success
                      : activeShop.status === 'pending'
                        ? THEME.colors.status.warning
                        : THEME.colors.status.error
                }}
              />
              <span
                style={{
                  fontSize: 11,
                  color: THEME.colors.sidebarText,
                  textTransform: 'capitalize'
                }}
              >
                Status:{' '}
                <strong style={{ color: THEME.colors.textInverse }}>{activeShop.status}</strong>
              </span>
            </div>
          )}
        </div>

        <nav style={{ padding: '16px 12px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {navItems.map(item => {
            const IconComp = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 14px',
                  borderRadius: THEME.radii.md,
                  fontSize: 13,
                  fontWeight: isActive ? 700 : 500,
                  backgroundColor: isActive ? THEME.colors.sidebarActive : 'transparent',
                  color: isActive ? THEME.colors.sidebarTextActive : THEME.colors.sidebarText,
                  borderLeft: isActive
                    ? `3px solid ${THEME.colors.brandGold}`
                    : '3px solid transparent',
                  transition: 'all 0.15s ease'
                }}
                onMouseEnter={e => {
                  if (!isActive) {
                    e.currentTarget.style.backgroundColor = THEME.colors.sidebarHover;
                    e.currentTarget.style.color = THEME.colors.textInverse;
                  }
                }}
                onMouseLeave={e => {
                  if (!isActive) {
                    e.currentTarget.style.backgroundColor = 'transparent';
                    e.currentTarget.style.color = THEME.colors.sidebarText;
                  }
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <IconComp
                    size={18}
                    color={isActive ? THEME.colors.brandGold : THEME.colors.sidebarText}
                  />
                  <span>{item.label}</span>
                </div>

                {item.count !== undefined && item.count > 0 && (
                  <span
                    style={{
                      backgroundColor: isActive
                        ? THEME.colors.brandGold
                        : THEME.colors.sidebarHover,
                      color: isActive ? THEME.colors.brandEspresso : THEME.colors.textInverse,
                      fontSize: 11,
                      fontWeight: 700,
                      padding: '2px 7px',
                      borderRadius: THEME.radii.full
                    }}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div
        style={{
          padding: '16px 20px',
          borderTop: `1px solid ${THEME.colors.sidebarDivider}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, overflow: 'hidden' }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: THEME.radii.full,
              backgroundColor: THEME.colors.brandGoldLight,
              color: THEME.colors.brandGold,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 12,
              fontWeight: 700,
              flexShrink: 0
            }}
          >
            {userEmail.charAt(0).toUpperCase()}
          </div>
          <div style={{ overflow: 'hidden' }}>
            <p
              style={{
                margin: 0,
                fontSize: 12,
                fontWeight: 600,
                color: THEME.colors.textInverse,
                whiteSpace: 'nowrap',
                textOverflow: 'ellipsis',
                overflow: 'hidden'
              }}
            >
              {userEmail}
            </p>
            <p style={{ margin: 0, fontSize: 10, color: THEME.colors.sidebarTextMuted }}>
              Shop Owner
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          style={{
            background: 'none',
            color: THEME.colors.sidebarTextMuted,
            padding: 6,
            borderRadius: THEME.radii.sm,
            display: 'flex'
          }}
          onMouseEnter={e => {
            e.currentTarget.style.color = THEME.colors.textInverse;
          }}
          onMouseLeave={e => {
            e.currentTarget.style.color = THEME.colors.sidebarTextMuted;
          }}
          title="Sign Out"
        >
          <IconLogout size={16} />
        </button>
      </div>
    </aside>
  );
}
