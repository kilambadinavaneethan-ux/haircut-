import React from 'react';
import { Profile } from '@quickcut/shared';
import { AdminNavigationTab } from '../../utils/anomalyDetector';

export interface AdminNavItem {
  id: AdminNavigationTab;
  label: string;
  count?: number;
}

interface AdminSidebarProps {
  navItems: AdminNavItem[];
  activeTab: AdminNavigationTab;
  mobileMenuOpen: boolean;
  currentProfile: Profile;
  onSelectTab: (tab: AdminNavigationTab) => void;
  onCloseMobileMenu: () => void;
}

export function AdminSidebar({
  navItems,
  activeTab,
  mobileMenuOpen,
  currentProfile,
  onSelectTab,
  onCloseMobileMenu
}: AdminSidebarProps) {
  return (
    <aside
      id="portal-navigation"
      aria-label="Admin navigation"
      style={{
        width: 250,
        background: 'var(--bg-sidebar)',
        color: 'var(--text-sidebar)',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        position: 'sticky',
        top: 0,
        height: '100vh',
        zIndex: 90,
        borderRight: '1px solid var(--border-sidebar)',
        transition: 'transform 0.25s ease'
      }}
      className={mobileMenuOpen ? 'sidebar-mobile-open' : 'sidebar-desktop'}
    >
      <div>
        <div
          style={{
            padding: '24px 20px 20px 20px',
            borderBottom: '1px solid var(--border-sidebar)',
            display: 'flex',
            alignItems: 'center',
            gap: 12
          }}
        >
          <button
            type="button"
            onClick={() => {
              onSelectTab('overview');
              onCloseMobileMenu();
            }}
            aria-label="Go to dashboard overview"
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
                borderRadius: 8,
                background: '#381B15',
                border: '1px solid var(--accent-gold)',
                color: 'var(--accent-gold)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: 14,
                letterSpacing: 0.5
              }}
            >
              <img
                src="/trimly-logo-transparent.png"
                alt="Trimmly Admin"
                style={{ width: 26, height: 26, objectFit: 'contain' }}
              />
            </div>
            <div>
              <div
                style={{
                  fontSize: 16,
                  fontWeight: 800,
                  color: 'var(--text-inverse)',
                  letterSpacing: '-0.01em'
                }}
              >
                Trimmly Admin
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-sidebar-muted)', fontWeight: 500 }}>
                Platform Governance
              </div>
            </div>
          </button>
          <button
            type="button"
            className="mobile-close-btn"
            aria-label="Close navigation"
            onClick={onCloseMobileMenu}
          >
            ✕
          </button>
        </div>

        <nav style={{ padding: '16px 10px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {navItems.map(item => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobileMenu();
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: 8,
                  fontSize: 13.5,
                  fontWeight: isActive ? 700 : 500,
                  color: isActive ? 'var(--text-inverse)' : 'var(--text-sidebar)',
                  background: isActive ? 'var(--bg-sidebar-active)' : 'transparent',
                  borderLeft: isActive ? '3px solid var(--accent-gold)' : '3px solid transparent',
                  textAlign: 'left',
                  transition: 'all 0.15s ease'
                }}
              >
                <span>{item.label}</span>
                {item.count !== undefined && item.count > 0 && (
                  <span
                    style={{
                      background: 'var(--accent-gold)',
                      color: 'var(--bg-sidebar)',
                      fontSize: 11,
                      fontWeight: 800,
                      padding: '1px 7px',
                      borderRadius: 10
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
          padding: '16px 18px',
          borderTop: '1px solid var(--border-sidebar)',
          background: 'var(--bg-sidebar-footer)',
          display: 'flex',
          alignItems: 'center',
          gap: 12
        }}
      >
        <div
          style={{
            width: 34,
            height: 34,
            borderRadius: '50%',
            background: 'var(--bg-sidebar-chip)',
            border: '1px solid var(--border-dark)',
            color: 'var(--text-inverse)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 13,
            fontWeight: 700
          }}
        >
          {currentProfile.full_name ? currentProfile.full_name.charAt(0).toUpperCase() : 'A'}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 13,
              fontWeight: 700,
              color: 'var(--text-inverse)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}
          >
            {currentProfile.full_name}
          </div>
          <div
            style={{
              fontSize: 11,
              color: 'var(--accent-gold)',
              fontWeight: 600,
              textTransform: 'capitalize'
            }}
          >
            {(currentProfile.admin_scope || 'unassigned_role').replace(/_/g, ' ')}
          </div>
        </div>
      </div>
    </aside>
  );
}
