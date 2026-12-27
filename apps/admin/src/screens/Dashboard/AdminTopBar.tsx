import React from 'react';
import { AdminNavigationTab } from '../../utils/anomalyDetector';

interface AdminTopBarProps {
  menuOpen: boolean;
  activeTab: AdminNavigationTab;
  fullName: string;
  pendingApprovals: number;
  openTickets: number;
  notificationsOpen: boolean;
  onToggleNotifications: () => void;
  onCloseNotifications: () => void;
  onToggleMobileMenu: () => void;
  onSelectTab: (tab: AdminNavigationTab) => void;
  onOpenSignOutConfirm: () => void;
}

export function AdminTopBar({
  menuOpen,
  activeTab,
  fullName,
  pendingApprovals,
  openTickets,
  notificationsOpen,
  onToggleNotifications,
  onCloseNotifications,
  onToggleMobileMenu,
  onSelectTab,
  onOpenSignOutConfirm
}: AdminTopBarProps) {
  const totalNotifications = pendingApprovals + openTickets;

  return (
    <header
      style={{
        height: 64,
        background: 'var(--bg-card)',
        borderBottom: '1px solid var(--border-color)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '0 28px',
        position: 'sticky',
        top: 0,
        zIndex: 50,
        boxShadow: 'var(--shadow-sm)'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <button
          type="button"
          onClick={onToggleMobileMenu}
          className="hamburger-button"
          aria-label="Open navigation"
          aria-controls="portal-navigation"
          aria-expanded={menuOpen}
          style={{
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-color)',
            borderRadius: 6,
            padding: '6px 10px',
            fontSize: 14,
            color: 'var(--text-primary)',
            display: 'none'
          }}
          title="Toggle Menu"
        >
          ☰
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Admin Console</span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>/</span>
          <span
            style={{
              fontSize: 15,
              fontWeight: 700,
              color: 'var(--text-primary)',
              textTransform: 'capitalize'
            }}
          >
            {activeTab}
          </span>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <div style={{ position: 'relative' }}>
          <button
            type="button"
            onClick={onToggleNotifications}
            aria-label={
              totalNotifications > 0
                ? `Notifications (${totalNotifications} pending)`
                : 'Notifications'
            }
            aria-expanded={notificationsOpen}
            style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              background: 'var(--bg-page)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 14,
              position: 'relative'
            }}
            title="Notifications"
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            {totalNotifications > 0 && (
              <span
                style={{
                  position: 'absolute',
                  top: -4,
                  right: -4,
                  background: 'var(--accent-gold)',
                  color: 'var(--text-inverse)',
                  fontSize: 10,
                  fontWeight: 800,
                  width: 17,
                  height: 17,
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  border: '2px solid var(--bg-card)'
                }}
              >
                {totalNotifications}
              </span>
            )}
          </button>

          {notificationsOpen && (
            <div
              className="notification-panel"
              style={{
                position: 'absolute',
                top: 44,
                right: 0,
                width: 320,
                background: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                borderRadius: 10,
                boxShadow: 'var(--shadow-modal)',
                padding: 16,
                zIndex: 100
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 12
                }}
              >
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                  Admin Notifications
                </span>
                <button
                  type="button"
                  aria-label="Close notifications"
                  onClick={onCloseNotifications}
                  style={{ background: 'transparent', fontSize: 12, color: 'var(--text-muted)' }}
                >
                  ✕
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12.5 }}>
                {pendingApprovals > 0 ? (
                  <div
                    onClick={() => {
                      onSelectTab('shops');
                      onCloseNotifications();
                    }}
                    style={{
                      background: 'var(--accent-amber-bg)',
                      border: '1px solid var(--accent-amber-border)',
                      padding: 10,
                      borderRadius: 6,
                      color: 'var(--accent-amber-text)',
                      cursor: 'pointer'
                    }}
                  >
                    <strong>{pendingApprovals} shop application(s)</strong> awaiting review.
                  </div>
                ) : (
                  <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                    No pending shop applications.
                  </div>
                )}

                {openTickets > 0 ? (
                  <div
                    onClick={() => {
                      onSelectTab('tickets');
                      onCloseNotifications();
                    }}
                    style={{
                      background: 'var(--accent-blue-bg)',
                      border: '1px solid var(--accent-blue-border)',
                      padding: 10,
                      borderRadius: 6,
                      color: 'var(--accent-blue-text)',
                      cursor: 'pointer'
                    }}
                  >
                    <strong>{openTickets} open support ticket(s)</strong> require assistance.
                  </div>
                ) : (
                  <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                    No open support tickets.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div
          className="admin-identity"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '6px 12px',
            borderRadius: 8,
            background: 'var(--bg-page)',
            border: '1px solid var(--border-color)',
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--text-primary)'
          }}
        >
          <span>{fullName}</span>
        </div>

        <button
          type="button"
          onClick={onOpenSignOutConfirm}
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            color: 'var(--accent-rose)',
            padding: '7px 14px',
            borderRadius: 8,
            fontSize: 12.5,
            fontWeight: 600,
            transition: 'all 0.15s ease'
          }}
        >
          Sign Out
        </button>
      </div>
    </header>
  );
}
