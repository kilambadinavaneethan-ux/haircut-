import React, { useState, useEffect, useCallback } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  Shop,
  SupportTicket,
  AuditLog,
  Profile,
  QueueEntry,
  Service,
  getSupabaseClient
} from '@quickcut/shared';

import AdminAuthScreen from './screens/AdminAuthScreen';
import Overview from './components/Overview';
import ShopManagement from './components/ShopManagement';
import AccountManagement from './components/AccountManagement';
import PlatformActivity from './components/PlatformActivity';
import AnomalyFraudWatch from './components/AnomalyFraudWatch';
import TicketsAndDisputes from './components/TicketsAndDisputes';
import PlatformSettings from './components/PlatformSettings';
import AuditLogViewer from './components/AuditLogViewer';
import { logAdminAction } from './utils/adminAudit';

type NavigationTab =
  | 'overview'
  | 'shops'
  | 'accounts'
  | 'activity'
  | 'fraud'
  | 'tickets'
  | 'settings'
  | 'logs';

export default function AdminApp() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [currentProfile, setCurrentProfile] = useState<Profile | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(true);

  // Platform Navigation State
  const [activeTab, setActiveTab] = useState<NavigationTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [notificationsOpen, setNotificationsOpen] = useState<boolean>(false);
  const [confirmSignOutOpen, setConfirmSignOutOpen] = useState<boolean>(false);

  // Platform Data
  const [shops, setShops] = useState<Shop[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [queueEntries, setQueueEntries] = useState<QueueEntry[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [realtimeConnected, setRealtimeConnected] = useState<boolean>(false);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  const supabase = getSupabaseClient();

  // 1. Initial Auth Check (Strict backend role verification)
  useEffect(() => {
    const checkInitialSession = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (data.session?.user) {
          const { data: profileData, error: profErr } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', data.session.user.id)
            .single();

          if (!profErr && profileData && (profileData as unknown as Profile).role === 'admin') {
            setCurrentUser(data.session.user);
            setCurrentProfile(profileData as unknown as Profile);
          } else {
            setCurrentUser(null);
            setCurrentProfile(null);
          }
        }
      } catch (err) {
        console.warn('Session verification fallback:', err);
      } finally {
        setAuthChecking(false);
      }
    };

    checkInitialSession();
  }, [supabase]);

  // 2. Fetch Live Supabase Data when Admin Logged In
  const loadPlatformData = useCallback(async () => {
    try {
      const [
        shopsRes,
        profilesRes,
        servicesRes,
        queueRes,
        ticketsRes,
        logsRes
      ] = await Promise.all([
        supabase.from('shops').select('*').order('created_at', { ascending: false }),
        supabase.from('profiles').select('*').order('created_at', { ascending: false }),
        supabase.from('services').select('*').order('created_at', { ascending: false }),
        supabase.from('queue_entries').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('support_tickets').select('*').order('created_at', { ascending: false }),
        supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(200)
      ]);

      const liveShops = (shopsRes.data as unknown as Shop[]) || [];
      const liveProfiles = (profilesRes.data as unknown as Profile[]) || [];
      const liveServices = (servicesRes.data as unknown as Service[]) || [];
      const liveQueue = (queueRes.data as unknown as QueueEntry[]) || [];
      const liveTickets = (ticketsRes.data as unknown as SupportTicket[]) || [];
      const liveLogs = (logsRes.data as unknown as AuditLog[]) || [];

      setShops(liveShops);
      setProfiles(liveProfiles);
      setServices(liveServices);
      setQueueEntries(liveQueue);
      setTickets(liveTickets);
      setLogs(liveLogs);
    } catch (err) {
      console.warn('Supabase data load error:', err);
    }
  }, [supabase]);

  useEffect(() => {
    if (currentUser && currentProfile) {
      loadPlatformData();
    }
  }, [currentUser, currentProfile, loadPlatformData]);

  // 3. Supabase Realtime Subscription
  useEffect(() => {
    if (!currentUser) return;

    const channel = supabase
      .channel('admin-platform-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'queue_entries' }, (payload) => {
        if (payload.eventType === 'INSERT') {
          setQueueEntries((prev) => [payload.new as QueueEntry, ...prev]);
        } else if (payload.eventType === 'UPDATE') {
          setQueueEntries((prev) =>
            prev.map((item) => (item.id === payload.new.id ? (payload.new as QueueEntry) : item))
          );
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shops' }, (payload) => {
        if (payload.eventType === 'UPDATE') {
          setShops((prev) =>
            prev.map((s) => (s.id === payload.new.id ? (payload.new as Shop) : s))
          );
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'audit_logs' }, (payload) => {
        setLogs((prev) => [payload.new as AuditLog, ...prev]);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeConnected(true);
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
          setRealtimeConnected(false);
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, currentUser]);

  // Auth Callbacks
  const handleLoginSuccess = (user: User, profile: Profile) => {
    setCurrentUser(user);
    setCurrentProfile(profile);
  };

  const handleSignOut = async () => {
    if (currentUser) {
      await logAdminAction(currentUser.id, 'ADMIN_LOGOUT', 'auth', currentUser.id, {
        timestamp: new Date().toISOString()
      });
    }
    await supabase.auth.signOut();
    setCurrentUser(null);
    setCurrentProfile(null);
    setConfirmSignOutOpen(false);
  };

  // State Updates from Components
  const handleShopUpdated = (updated: Shop) => {
    setShops((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    const localLog: AuditLog = {
      id: `local-log-${Date.now()}`,
      user_id: currentUser?.id || 'admin',
      action: `SHOP_${updated.status.toUpperCase()}`,
      entity_type: 'shops',
      entity_id: updated.id,
      payload: { shop_name: updated.name, status: updated.status },
      ip_address: 'admin-console',
      created_at: new Date().toISOString()
    };
    setLogs((prev) => [localLog, ...prev]);
  };

  const handleProfileUpdated = (updated: Profile) => {
    setProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    const localLog: AuditLog = {
      id: `local-log-${Date.now()}`,
      user_id: currentUser?.id || 'admin',
      action: 'PROFILE_ROLE_UPDATED',
      entity_type: 'profiles',
      entity_id: updated.id,
      payload: { full_name: updated.full_name, role: updated.role },
      ip_address: 'admin-console',
      created_at: new Date().toISOString()
    };
    setLogs((prev) => [localLog, ...prev]);
  };

  const handleQueueEntryUpdated = (updated: QueueEntry) => {
    setQueueEntries((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
  };

  const handleTicketUpdated = (updated: SupportTicket) => {
    setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  };

  const handleSuspendShopFromAnomaly = (shopId: string) => {
    const targetShop = shops.find((s) => s.id === shopId);
    if (!targetShop) return;
    handleShopUpdated({ ...targetShop, status: 'suspended', updated_at: new Date().toISOString() });
    setBannerNotice(`Barbershop "${targetShop.name}" has been placed in suspended status pending compliance inquiry.`);
    setTimeout(() => setBannerNotice(null), 6000);
  };

  if (authChecking) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#141414',
          color: '#C8A96E',
          gap: 12
        }}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: 10,
            border: '2px solid #C8A96E',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
            fontSize: 16
          }}
        >
          QC
        </div>
        <div style={{ fontSize: 15, fontWeight: 700, color: '#FFFFFF' }}>
          Verifying Super Admin Authorization...
        </div>
      </div>
    );
  }

  // Not authenticated as Admin -> Show AdminAuthScreen
  if (!currentUser || !currentProfile) {
    return <AdminAuthScreen onLoginSuccess={handleLoginSuccess} />;
  }

  // Badges & Counter Metrics
  const pendingApprovals = shops.filter((s) => s.status === 'pending').length;
  const openTickets = tickets.filter((t) => t.status === 'open').length;
  const totalNotifications = pendingApprovals + openTickets;

  const navItems: { id: NavigationTab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'shops', label: 'Shops', count: pendingApprovals },
    { id: 'accounts', label: 'Accounts' },
    { id: 'activity', label: 'Activity' },
    { id: 'fraud', label: 'Anomalies' },
    { id: 'tickets', label: 'Tickets', count: openTickets },
    { id: 'settings', label: 'Settings' },
    { id: 'logs', label: 'Audit Log' }
  ];

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--bg-page)' }}>
      {/* 1. Sidebar Navigation (Left, Dark #1A1A1A, Gold active indicator #C8A96E) */}
      <aside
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
          borderRight: '1px solid #2B2B2B',
          transition: 'transform 0.25s ease'
        }}
        className={mobileMenuOpen ? 'sidebar-mobile-open' : 'sidebar-desktop'}
      >
        <div>
          {/* Brand Header */}
          <div
            style={{
              padding: '24px 20px 20px 20px',
              borderBottom: '1px solid #2B2B2B',
              display: 'flex',
              alignItems: 'center',
              gap: 12
            }}
          >
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                background: '#2A2A2A',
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
              QC
            </div>
            <div>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#FFFFFF', letterSpacing: '-0.01em' }}>
                QuickCut Admin
              </div>
              <div style={{ fontSize: 11, color: '#8E8E8A', fontWeight: 500 }}>
                Platform Governance
              </div>
            </div>
          </div>

          {/* Nav Items List */}
          <nav style={{ padding: '16px 10px', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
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
                    color: isActive ? '#FFFFFF' : 'var(--text-sidebar)',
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
                        color: '#1A1A1A',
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

        {/* Sidebar Footer: Profile Information */}
        <div
          style={{
            padding: '16px 18px',
            borderTop: '1px solid #2B2B2B',
            background: '#161616',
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
              background: '#2A2A2A',
              border: '1px solid #3E3E3E',
              color: '#FFFFFF',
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
                color: '#FFFFFF',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              {currentProfile.full_name}
            </div>
            <div style={{ fontSize: 11, color: 'var(--accent-gold)', fontWeight: 600 }}>
              Super Administrator
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.5)',
            zIndex: 80
          }}
        />
      )}

      {/* 2. Main Area (Top Bar + Main Content) */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {/* Top Bar */}
        <header
          style={{
            height: 64,
            background: '#FFFFFF',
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
          {/* Left Title / Hamburger */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="hamburger-button"
              style={{
                background: '#F1F1EE',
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
              <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', textTransform: 'capitalize' }}>
                {activeTab}
              </span>
            </div>
          </div>

          {/* Right Top Bar Controls */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            {/* Notification Bell Icon */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => setNotificationsOpen(!notificationsOpen)}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 8,
                  background: '#F8F8F6',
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
                ●
                {totalNotifications > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      top: -4,
                      right: -4,
                      background: 'var(--accent-gold)',
                      color: '#FFFFFF',
                      fontSize: 10,
                      fontWeight: 800,
                      width: 17,
                      height: 17,
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      border: '2px solid #FFFFFF'
                    }}
                  >
                    {totalNotifications}
                  </span>
                )}
              </button>

              {/* Notification Popover Panel */}
              {notificationsOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: 44,
                    right: 0,
                    width: 320,
                    background: '#FFFFFF',
                    border: '1px solid var(--border-color)',
                    borderRadius: 10,
                    boxShadow: 'var(--shadow-modal)',
                    padding: 16,
                    zIndex: 100
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                      Admin Notifications
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotificationsOpen(false)}
                      style={{ background: 'transparent', fontSize: 12, color: 'var(--text-muted)' }}
                    >
                      ✕
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12.5 }}>
                    {pendingApprovals > 0 ? (
                      <div
                        onClick={() => {
                          setActiveTab('shops');
                          setNotificationsOpen(false);
                        }}
                        style={{
                          background: 'var(--accent-amber-bg)',
                          border: '1px solid var(--accent-amber-border)',
                          padding: 10,
                          borderRadius: 6,
                          color: '#92400E',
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
                          setActiveTab('tickets');
                          setNotificationsOpen(false);
                        }}
                        style={{
                          background: 'var(--accent-blue-bg)',
                          border: '1px solid var(--accent-blue-border)',
                          padding: 10,
                          borderRadius: 6,
                          color: '#1E40AF',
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

            {/* Admin Name Display */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 12px',
                borderRadius: 8,
                background: '#F8F8F6',
                border: '1px solid var(--border-color)',
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--text-primary)'
              }}
            >
              <span>{currentProfile.full_name}</span>
            </div>

            {/* Sign Out Button */}
            <button
              type="button"
              onClick={() => setConfirmSignOutOpen(true)}
              style={{
                background: '#FFFFFF',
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

        {/* Global Banner Notification */}
        {bannerNotice && (
          <div
            className="inline-alert inline-alert-warning"
            style={{ borderRadius: 0, margin: 0, padding: '10px 28px', borderLeft: 'none', borderRight: 'none' }}
          >
            <span>•</span>
            <div style={{ flex: 1 }}>{bannerNotice}</div>
            <button
              onClick={() => setBannerNotice(null)}
              style={{ background: 'transparent', color: 'inherit', fontWeight: 700 }}
            >
              ✕
            </button>
          </div>
        )}

        {/* 3. Main Content Area (Max width 1400px, warm off-white #F8F8F6) */}
        <main
          style={{
            flex: 1,
            width: '100%',
            maxWidth: 1400,
            margin: '0 auto',
            padding: '28px 32px'
          }}
        >
          {activeTab !== 'overview' && (
            <div style={{ marginBottom: 20 }}>
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 14px',
                  backgroundColor: 'rgba(200, 169, 110, 0.12)',
                  border: '1px solid rgba(200, 169, 110, 0.3)',
                  borderRadius: 6,
                  color: '#9E7D3B',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                ← Back to Platform Overview
              </button>
            </div>
          )}

          {activeTab === 'overview' && (
            <Overview
              shops={shops}
              profiles={profiles}
              queueEntries={queueEntries}
              tickets={tickets}
              logs={logs}
              realtimeConnected={realtimeConnected}
              onNavigate={(tab) => setActiveTab(tab)}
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
              profiles={profiles}
              onQueueEntryUpdated={handleQueueEntryUpdated}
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
            <PlatformSettings adminId={currentUser.id} />
          )}

          {activeTab === 'logs' && (
            <AuditLogViewer logs={logs} />
          )}
        </main>
      </div>

      {/* Sign-Out Confirmation Modal */}
      {confirmSignOutOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: 420 }}>
            <h3 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 8 }}>
              Confirm Sign Out
            </h3>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 20 }}>
              Are you sure you want to end your administrative session? You will need your master credentials to sign back in.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setConfirmSignOutOpen(false)}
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
                onClick={handleSignOut}
                style={{
                  background: 'var(--accent-rose)',
                  color: '#FFFFFF',
                  padding: '9px 18px',
                  borderRadius: 8,
                  fontWeight: 700,
                  fontSize: 13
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
