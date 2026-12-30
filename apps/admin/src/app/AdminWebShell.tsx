import { ADMIN_APP_NAME } from '@quickcut/shared';
import {
  canAccessPage,
  getAllowedMenuItems,
  getDefaultDashboard,
  hasAdminPermission,
  type LegalDocType
} from '@quickcut/shared';
import { Finance } from '../components/Settings/Finance';
import { WebStorageConsentBanner } from '../components/WebStorageConsentBanner';
import React from 'react';
import { AccountManagement } from '../components/Accounts/AccountManagement';
import { AuditLogViewer } from '../components/Audit/AuditLogViewer';
import { AnomalyFraudWatch } from '../components/Fraud/AnomalyFraudWatch';
import { PlatformActivity } from '../components/Activity/PlatformActivity';
import { PlatformSettings } from '../components/Settings/PlatformSettings';
import { ShopManagement } from '../components/Shops/ShopManagement';
import { TicketsAndDisputes } from '../components/Tickets/TicketsAndDisputes';
import { useAdminWebDashboard } from '../hooks/useAdminWebDashboard';
import { AdminAuthScreen } from '../screens/Auth/AdminAuthScreen';
import { AdminNavItem, AdminSidebar } from '../screens/Dashboard/AdminSidebar';
import { AdminTopBar } from '../screens/Dashboard/AdminTopBar';
import { Overview } from '../screens/Dashboard/Overview';

export function AdminWebShell() {
  const {
    currentUser,
    currentProfile,
    authChecking,
    activeTab,
    setActiveTab,
    mobileMenuOpen,
    setMobileMenuOpen,
    notificationsOpen,
    setNotificationsOpen,
    confirmSignOutOpen,
    setConfirmSignOutOpen,
    shops,
    profiles,
    services,
    queueEntries,
    tickets,
    logs,
    realtimeConnected,
    bannerNotice,
    setBannerNotice,
    handleLoginSuccess,
    handleSignOut,
    handleShopUpdated,
    handleProfileUpdated,

    handleTicketUpdated,
    handleSuspendShopFromAnomaly
  } = useAdminWebDashboard();

  const [isOnline, setIsOnline] = React.useState(
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [legalDocOpen, setLegalDocOpen] = React.useState<LegalDocType | null>(null);

  React.useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  React.useEffect(() => {
    const titles: Record<string, string> = {
      overview: 'Overview',
      shops: 'Shops',
      accounts: 'Accounts',
      activity: 'Live Activity',
      fraud: 'Fraud & Safety',
      tickets: 'Support Desk',
      settings: 'Settings',
      logs: 'Audit Logs'
    };
    const label = titles[activeTab] ?? 'Dashboard';
    document.title = `${label} | ${ADMIN_APP_NAME}`;
  }, [activeTab]);

  React.useEffect(() => {
    if (!mobileMenuOpen) return;
    const desktop = window.matchMedia('(min-width: 1024px)');
    const dismiss = () => setMobileMenuOpen(false);
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss();
    };
    const previous = document.querySelector<HTMLButtonElement>('[aria-controls=portal-navigation]');
    document.querySelector<HTMLButtonElement>('#portal-navigation .mobile-close-btn')?.focus();
    desktop.addEventListener('change', dismiss);
    window.addEventListener('keydown', escape);
    return () => {
      desktop.removeEventListener('change', dismiss);
      window.removeEventListener('keydown', escape);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [mobileMenuOpen, setMobileMenuOpen]);

  if (authChecking) {
    return (
      <div
        style={{
          minHeight: '100vh',
          background: 'var(--bg-sidebar)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--accent-gold)'
        }}
      >
        <div
          style={{
            width: 42,
            height: 42,
            borderRadius: '50%',
            border: '3px solid var(--accent-gold-border)',
            borderTopColor: 'var(--accent-gold)',
            marginBottom: 16
          }}
        />
        <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: '0.02em' }}>
          Initializing Trimmly Admin Station...
        </div>
      </div>
    );
  }

  if (!currentUser || !currentProfile) {
    return <AdminAuthScreen onLoginSuccess={handleLoginSuccess} />;
  }

  const pendingApprovals = shops.filter(s => s.status === 'pending').length;
  const openTickets = tickets.filter(t => t.status === 'open' || t.status === 'in_progress').length;
  const completedCount = queueEntries.filter(e => e.status === 'completed').length;

  const adminScope = currentProfile.admin_scope ?? null;
  const defaultPage = getDefaultDashboard(adminScope);

  const allNavItems: AdminNavItem[] = [
    { id: 'overview', label: 'Overview' },
    {
      id: 'shops',
      label: 'Shops',
      count: pendingApprovals > 0 ? pendingApprovals : undefined
    },
    { id: 'accounts', label: 'Accounts' },
    { id: 'activity', label: 'Live Activity' },
    { id: 'fraud', label: 'Fraud & Safety' },
    {
      id: 'tickets',
      label: 'Support Desk',
      count: openTickets > 0 ? openTickets : undefined
    },
    { id: 'settings', label: 'Settings' },
    { id: 'logs', label: 'Audit Logs' }
  ];

  const navItems = getAllowedMenuItems(adminScope, allNavItems);
  const canViewActiveTab = canAccessPage(adminScope, activeTab);
  const canConfigurePlatform = hasAdminPermission(adminScope, 'platform.manage');
  const canViewFinance =
    hasAdminPermission(adminScope, 'payments.view') ||
    hasAdminPermission(adminScope, 'fees.configure');

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--bg-page)' }}>
      <AdminSidebar
        navItems={navItems}
        activeTab={activeTab}
        mobileMenuOpen={mobileMenuOpen}
        currentProfile={currentProfile}
        onSelectTab={setActiveTab}
        onCloseMobileMenu={() => setMobileMenuOpen(false)}
      />

      {mobileMenuOpen && (
        <div
          className="nav-backdrop"
          aria-hidden="true"
          onClick={() => setMobileMenuOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'var(--overlay-bg)',
            zIndex: 85
          }}
        />
      )}

      <div
        inert={mobileMenuOpen}
        style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}
      >
        <AdminTopBar
          menuOpen={mobileMenuOpen}
          activeTab={activeTab}
          fullName={currentProfile.full_name}
          pendingApprovals={pendingApprovals}
          openTickets={openTickets}
          notificationsOpen={notificationsOpen}
          onToggleNotifications={() => setNotificationsOpen(prev => !prev)}
          onCloseNotifications={() => setNotificationsOpen(false)}
          onToggleMobileMenu={() => setMobileMenuOpen(prev => !prev)}
          onSelectTab={setActiveTab}
          onOpenSignOutConfirm={() => setConfirmSignOutOpen(true)}
        />

        {!isOnline && (
          <div
            role="status"
            aria-live="polite"
            className="inline-alert inline-alert-warning"
            style={{
              borderRadius: 0,
              margin: 0,
              padding: '10px 28px',
              borderLeft: 'none',
              borderRight: 'none'
            }}
          >
            <span>
              You are offline. Changes may not sync until your internet connection returns.
            </span>
          </div>
        )}

        {bannerNotice && (
          <div
            className="inline-alert inline-alert-warning"
            style={{
              borderRadius: 0,
              margin: 0,
              padding: '10px 28px',
              borderLeft: 'none',
              borderRight: 'none'
            }}
          >
            <span>•</span>
            <div style={{ flex: 1 }}>{bannerNotice}</div>
            <button
              type="button"
              aria-label="Dismiss notice"
              onClick={() => setBannerNotice(null)}
              style={{ background: 'transparent', color: 'inherit', fontWeight: 700 }}
            >
              ✕
            </button>
          </div>
        )}

        <main
          className="admin-main"
          style={{ flex: 1, width: '100%', maxWidth: 1400, margin: '0 auto', padding: '28px 32px' }}
        >
          {activeTab !== 'overview' && (
            <div style={{ marginBottom: 18 }}>
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                style={{
                  background: 'var(--accent-gold-light)',
                  border: '1px solid var(--accent-gold-border)',
                  color: 'var(--accent-gold-text)',
                  padding: '6px 12px',
                  borderRadius: 6,
                  fontSize: 12.5,
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6
                }}
              >
                ← Back to Platform Overview
              </button>
            </div>
          )}

          {!canViewActiveTab ? (
            <div
              style={{
                padding: '48px 24px',
                borderRadius: 12,
                background: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                textAlign: 'center'
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent-rose)' }}>
                403 ACCESS DENIED
              </div>
              <h2 style={{ fontSize: 22, marginTop: 8, marginBottom: 8 }}>
                You do not have permission to view this page
              </h2>
              <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 18 }}>
                Your assigned administrator role does not include access to this module.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab(defaultPage === 'profile' ? 'overview' : defaultPage)}
                style={{
                  padding: '9px 16px',
                  borderRadius: 8,
                  background: 'var(--accent-gold)',
                  color: 'var(--bg-sidebar)',
                  fontSize: 13,
                  fontWeight: 700
                }}
              >
                Return to Dashboard
              </button>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <Overview
                  shops={shops}
                  profiles={profiles}
                  queueEntries={queueEntries}
                  tickets={tickets}
                  logs={logs}
                  realtimeConnected={realtimeConnected}
                  onNavigate={tab => {
                    if (canAccessPage(adminScope, tab)) {
                      setActiveTab(tab);
                    }
                  }}
                />
              )}

              {activeTab === 'shops' && (
                <ShopManagement
                  adminId={currentUser.id}
                  shops={shops}
                  profiles={profiles}
                  onShopUpdated={handleShopUpdated}
                />
              )}

              {activeTab === 'accounts' && adminScope === 'super_admin' && (
                <details style={{ marginBottom: 16 }}>
                  <summary style={{ cursor: 'pointer', padding: 12 }}>
                    Provision an administrator
                  </summary>
                  <AdminAuthScreen provisioning onLoginSuccess={handleLoginSuccess} />
                </details>
              )}

              {activeTab === 'accounts' && (
                <AccountManagement
                  adminId={currentUser.id}
                  profiles={profiles}
                  onProfileUpdated={handleProfileUpdated}
                />
              )}

              {activeTab === 'activity' && (
                <PlatformActivity
                  shops={shops}
                  queueEntries={queueEntries}
                  services={services}
                  profiles={profiles}
                  realtimeConnected={realtimeConnected}
                />
              )}

              {activeTab === 'fraud' && (
                <AnomalyFraudWatch
                  adminId={currentUser.id}
                  shops={shops}
                  queueEntries={queueEntries}
                  onSuspendShopRequest={handleSuspendShopFromAnomaly}
                />
              )}

              {activeTab === 'tickets' && (
                <TicketsAndDisputes
                  adminId={currentUser.id}
                  shops={shops}
                  tickets={tickets}
                  onTicketUpdated={handleTicketUpdated}
                />
              )}

              {activeTab === 'settings' && (
                <>
                  {canViewFinance ? <Finance shops={shops} /> : null}
                  {canConfigurePlatform ? <PlatformSettings adminId={currentUser.id} /> : null}
                </>
              )}

              {activeTab === 'logs' && <AuditLogViewer logs={logs} />}
            </>
          )}
        </main>

        <footer
          style={{
            padding: '14px 28px',
            borderTop: '1px solid var(--border-subtle)',
            textAlign: 'center',
            fontSize: 12,
            color: 'var(--text-muted)',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 12
          }}
        >
          <span>
            © {new Date().getFullYear()} {ADMIN_APP_NAME}. All rights reserved.
          </span>
          <span style={{ display: 'inline-flex', gap: 10, flexWrap: 'wrap' }}>
            {(
              [
                ['privacy_policy', 'Privacy'],
                ['terms_conditions', 'Terms'],
                ['cookie_policy', 'Cookies'],
                ['cancellation_refund_policy', 'Refunds']
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setLegalDocOpen(key)}
                style={{
                  background: 'transparent',
                  color: 'var(--text-secondary)',
                  fontSize: 12,
                  textDecoration: 'underline',
                  padding: 0
                }}
              >
                {label}
              </button>
            ))}
          </span>
        </footer>
      </div>

      <WebStorageConsentBanner
        portalName="Trimmly Admin Console"
        openDocSignal={legalDocOpen}
        onClearDocSignal={() => setLegalDocOpen(null)}
      />

      {confirmSignOutOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: 420 }}>
            <h3 style={{ fontSize: 18, marginBottom: 8 }}>Confirm Sign Out</h3>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 20 }}>
              End your administrative console session? Verified queue records ({completedCount}) and
              active pending shops ({pendingApprovals}) remain securely stored.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                onClick={() => setConfirmSignOutOpen(false)}
                style={{
                  padding: '9px 16px',
                  borderRadius: 8,
                  background: 'var(--bg-subtle)',
                  fontSize: 13,
                  fontWeight: 600,
                  color: 'var(--text-secondary)'
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                style={{
                  padding: '9px 18px',
                  borderRadius: 8,
                  background: 'var(--accent-rose)',
                  color: 'var(--text-inverse)',
                  fontSize: 13,
                  fontWeight: 700
                }}
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
