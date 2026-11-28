import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Shop,
  Service,
  Barber,
  ShopStaff,
  QueueEntryWithDetails,
  getSupabaseClient
} from '@quickcut/shared';
import { THEME } from './theme';
import { OwnerAuthScreen } from './screens/OwnerAuthScreen';
import { SubmitShopModal } from './components/SubmitShopModal';
import { ServiceModal } from './components/ServiceModal';
import { StaffBarberManager } from './components/StaffBarberManager';
import {
  IconDashboard,
  IconQueue,
  IconServices,
  IconStaff,
  IconSettings,
  IconPlus,
  IconClock,
  IconCalendar,
  IconUser,
  IconUsers,
  IconCheckCircle,
  IconAlertCircle,
  IconMapPin,
  IconPhone,
  IconMenu,
  IconClose,
  IconLogout,
  IconEdit,
  IconTrash,
  IconPause,
  IconPlay,
  IconStore,
  IconTrendUp,
  IconChevronDown,
  IconRefresh
} from './components/Icons';

type TabKey = 'overview' | 'queue' | 'services' | 'staff' | 'settings';

export default function OwnerApp() {
  // Auth state
  const [sessionUser, setSessionUser] = useState<{ id: string; email: string } | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  // Active navigation tab
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Shop state (Owner only accesses their own shops)
  const [shops, setShops] = useState<Shop[]>([]);
  const [activeShopId, setActiveShopId] = useState<string | null>(null);

  // Active shop data
  const [services, setServices] = useState<Service[]>([]);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [staff, setStaff] = useState<
    (ShopStaff & { profile?: { full_name: string; phone: string } })[]
  >([]);
  const [liveQueue, setLiveQueue] = useState<QueueEntryWithDetails[]>([]);
  const [allQueueEntries, setAllQueueEntries] = useState<QueueEntryWithDetails[]>([]);

  // Queue settings & controls
  const [isQueuePaused, setIsQueuePaused] = useState(false);
  const [queueFilter, setQueueFilter] = useState<'all' | 'waiting' | 'in_service'>('all');

  // Modals & Notifications
  const [submitShopModalOpen, setSubmitShopModalOpen] = useState(false);
  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [serviceToEdit, setServiceToEdit] = useState<Service | null>(null);
  const [serviceToDelete, setServiceToDelete] = useState<Service | null>(null);
  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const supabase = getSupabaseClient();
  const activeShop = shops.find((s) => s.id === activeShopId) || shops[0] || null;

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ type, text });
    setTimeout(() => {
      setToastMessage(null);
    }, 4500);
  };

  // 1. Session check & auth state listener
  useEffect(() => {
    const checkSession = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          setSessionUser({
            id: session.user.id,
            email: session.user.email || ''
          });
        } else {
          setSessionUser(null);
        }
      } catch (err) {
        console.warn('Session check error:', err);
      } finally {
        setAuthLoading(false);
      }
    };

    checkSession();

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        setSessionUser({
          id: session.user.id,
          email: session.user.email || ''
        });
      } else {
        setSessionUser(null);
      }
      setAuthLoading(false);
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, []);

  // 2. Load Owner's Shops
  const loadOwnerShops = useCallback(async () => {
    if (!sessionUser) return;
    try {
      const { data, error } = await supabase
        .from('shops')
        .select('*')
        .eq('owner_id', sessionUser.id)
        .order('name');

      if (error) throw error;
      const loadedShops = (data as unknown as Shop[]) || [];
      setShops(loadedShops);

      if (loadedShops.length > 0 && !activeShopId) {
        setActiveShopId(loadedShops[0].id);
      }
    } catch (err) {
      console.warn('Error loading owner shops:', err);
    }
  }, [sessionUser, activeShopId]);

  useEffect(() => {
    if (sessionUser) {
      loadOwnerShops();
    }
  }, [sessionUser, loadOwnerShops]);

  // 3. Load Active Shop Data
  const loadShopDetails = useCallback(async () => {
    if (!activeShop) return;

    try {
      // Services
      const { data: svcData } = await supabase
        .from('services')
        .select('*')
        .eq('shop_id', activeShop.id)
        .order('price');
      setServices((svcData as unknown as Service[]) || []);

      // Barbers
      const { data: barberData } = await supabase
        .from('barbers')
        .select('*')
        .eq('shop_id', activeShop.id);
      setBarbers((barberData as unknown as Barber[]) || []);

      // Staff
      const { data: staffData } = await supabase
        .from('shop_staff')
        .select('*, profile:profiles(full_name, phone)')
        .eq('shop_id', activeShop.id);
      setStaff((staffData as any) || []);

      // Live Queue (Waiting & In-Service)
      const { data: queueData } = await supabase
        .from('queue_entries')
        .select(`
          *,
          service:services(*),
          barber:barbers(*)
        `)
        .eq('shop_id', activeShop.id)
        .in('status', ['waiting', 'in_service'])
        .order('queue_number', { ascending: true });
      setLiveQueue((queueData as unknown as QueueEntryWithDetails[]) || []);

      // All Entries (for statistics & history)
      const { data: allData } = await supabase
        .from('queue_entries')
        .select(`
          *,
          service:services(*),
          barber:barbers(*)
        `)
        .eq('shop_id', activeShop.id)
        .order('created_at', { ascending: false });
      setAllQueueEntries((allData as unknown as QueueEntryWithDetails[]) || []);

    } catch (err) {
      console.warn('Error loading shop data:', err);
    }
  }, [activeShop]);

  useEffect(() => {
    if (activeShop) {
      loadShopDetails();

      // Realtime subscription for queue updates
      const channel = supabase
        .channel(`owner-queue-${activeShop.id}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'queue_entries',
            filter: `shop_id=eq.${activeShop.id}`
          },
          () => {
            loadShopDetails();
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [activeShop, loadShopDetails]);

  // Queue actions
  const handleUpdateQueueStatus = async (
    entryId: string,
    newStatus: 'in_service' | 'completed' | 'no_show' | 'cancelled'
  ) => {
    try {
      const updatePayload: Record<string, any> = { status: newStatus };
      if (newStatus === 'in_service') {
        updatePayload.service_started_at = new Date().toISOString();
      } else if (newStatus === 'completed') {
        updatePayload.completed_at = new Date().toISOString();
      }

      const { error } = await (supabase.from('queue_entries') as any)
        .update(updatePayload)
        .eq('id', entryId);

      if (error) throw error;
      showToast(`Queue entry marked as ${newStatus.replace('_', ' ')}.`);
      loadShopDetails();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error updating queue entry';
      showToast(msg, 'error');
    }
  };

  // Remove service
  const handleConfirmDeleteService = async () => {
    if (!serviceToDelete) return;
    try {
      const { error } = await (supabase.from('services') as any)
        .delete()
        .eq('id', serviceToDelete.id);

      if (error) throw error;
      showToast(`Service "${serviceToDelete.name}" removed successfully.`);
      setServiceToDelete(null);
      loadShopDetails();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error removing service';
      showToast(msg, 'error');
    }
  };

  // Statistics Calculation
  const statistics = useMemo(() => {
    const todayStr = new Date().toDateString();
    const todayEntries = allQueueEntries.filter(
      (e) => new Date(e.created_at).toDateString() === todayStr
    );
    const completedEntries = allQueueEntries.filter((e) => e.status === 'completed');
    const noShowEntries = allQueueEntries.filter((e) => e.status === 'no_show');
    const walkinEntries = allQueueEntries.filter((e) => e.is_walkin);

    // Last 7 days completed total
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const weeklyEntries = completedEntries.filter(
      (e) => new Date(e.created_at) >= sevenDaysAgo
    );

    // Average wait time (minutes)
    let avgWaitTime = 15;
    if (completedEntries.length > 0) {
      const totalWait = completedEntries.slice(0, 30).reduce((acc, curr) => {
        if (curr.service?.avg_minutes) return acc + curr.service.avg_minutes;
        return acc + 20;
      }, 0);
      avgWaitTime = Math.round(totalWait / Math.min(completedEntries.length, 30));
    }

    // Daily trends map for 7-day bar chart
    const daysMap: Record<string, number> = {};
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dayKey = d.toLocaleDateString('en-US', { weekday: 'short' });
      daysMap[dayKey] = 0;
    }

    completedEntries.forEach((e) => {
      const dayKey = new Date(e.created_at).toLocaleDateString('en-US', { weekday: 'short' });
      if (daysMap[dayKey] !== undefined) {
        daysMap[dayKey] += 1;
      }
    });
    const maxDaily = Math.max(...Object.values(daysMap), 1);

    // Hourly histogram (9 AM to 8 PM)
    const hoursMap: Record<number, number> = {
      9: 0, 10: 0, 11: 0, 12: 0, 13: 0, 14: 0, 15: 0, 16: 0, 17: 0, 18: 0, 19: 0, 20: 0
    };
    allQueueEntries.forEach((e) => {
      const hour = new Date(e.created_at).getHours();
      if (hoursMap[hour] !== undefined) {
        hoursMap[hour] += 1;
      }
    });
    const maxHourly = Math.max(...Object.values(hoursMap), 1);

    const noShowRate =
      allQueueEntries.length > 0
        ? ((noShowEntries.length / allQueueEntries.length) * 100).toFixed(1)
        : '0.0';

    return {
      todayCount: todayEntries.length,
      weeklyCount: weeklyEntries.length,
      totalServedCount: completedEntries.length,
      avgWaitTime,
      noShowRate,
      noShowCount: noShowEntries.length,
      walkinCount: walkinEntries.length,
      onlineCount: completedEntries.length - walkinEntries.length,
      daysMap,
      maxDaily,
      hoursMap,
      maxHourly
    };
  }, [allQueueEntries]);

  // Filtered queue entries
  const filteredLiveQueue = useMemo(() => {
    if (queueFilter === 'all') return liveQueue;
    return liveQueue.filter((e) => e.status === queueFilter);
  }, [liveQueue, queueFilter]);

  // Loading Screen
  if (authLoading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: THEME.colors.bg,
          fontFamily: THEME.fonts.sans
        }}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: THEME.radii.lg,
            backgroundColor: THEME.colors.brandGold,
            color: THEME.colors.brandEspresso,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
            fontSize: 18,
            marginBottom: 16
          }}
        >
          QC
        </div>
        <p style={{ color: THEME.colors.textSecondary, fontSize: 14, fontWeight: 500 }}>
          Initializing QuickCut Owner Portal...
        </p>
      </div>
    );
  }

  // Not Logged In -> OwnerAuthScreen
  if (!sessionUser) {
    return <OwnerAuthScreen onAuthSuccess={loadOwnerShops} />;
  }

  const navItems: { id: TabKey; label: string; icon: React.FC<{ size?: number; color?: string }>; count?: number }[] = [
    { id: 'overview', label: 'Dashboard', icon: IconDashboard },
    { id: 'queue', label: 'Live Queue', icon: IconQueue, count: liveQueue.length },
    { id: 'services', label: 'Services', icon: IconServices, count: services.length },
    { id: 'staff', label: 'Staff & Barbers', icon: IconStaff, count: barbers.length },
    { id: 'settings', label: 'Shop Settings', icon: IconSettings }
  ];

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        backgroundColor: THEME.colors.bg,
        fontFamily: THEME.fonts.sans,
        color: THEME.colors.textPrimary
      }}
    >
      {/* Toast Notification */}
      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            top: 20,
            right: 20,
            zIndex: 1200,
            backgroundColor:
              toastMessage.type === 'success' ? THEME.colors.status.successBg : THEME.colors.status.errorBg,
            border: `1px solid ${
              toastMessage.type === 'success' ? THEME.colors.status.successBorder : THEME.colors.status.errorBorder
            }`,
            color: toastMessage.type === 'success' ? THEME.colors.status.success : THEME.colors.status.error,
            padding: '12px 18px',
            borderRadius: THEME.radii.md,
            boxShadow: THEME.shadows.dropdown,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 13,
            fontWeight: 600,
            animation: 'fadeIn 0.2s ease-out'
          }}
        >
          {toastMessage.type === 'success' ? <IconCheckCircle size={18} /> : <IconAlertCircle size={18} />}
          <span>{toastMessage.text}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            style={{ background: 'none', color: 'inherit', padding: 2, display: 'flex' }}
          >
            <IconClose size={14} />
          </button>
        </div>
      )}

      {/* MOBILE BACKDROP */}
      {mobileSidebarOpen && (
        <div
          onClick={() => setMobileSidebarOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
            zIndex: 80,
            display: 'block'
          }}
        />
      )}

      {/* SIDEBAR NAVIGATION */}
      <aside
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
          boxShadow: '2px 0 8px rgba(0,0,0,0.15)'
        }}
        className={`sidebar-nav ${mobileSidebarOpen ? 'sidebar-open' : ''}`}
      >
        <div>
          {/* Brand Logo Area */}
          <div
            style={{
              padding: '24px 20px',
              borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: THEME.radii.md,
                  background: `linear-gradient(135deg, ${THEME.colors.brandGold} 0%, #B89758 100%)`,
                  color: THEME.colors.brandEspresso,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 900,
                  fontSize: 16
                }}
              >
                QC
              </div>
              <div>
                <h1 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#FFFFFF' }}>QuickCut</h1>
                <p style={{ margin: 0, fontSize: 11, color: THEME.colors.brandGold, fontWeight: 600 }}>
                  Owner Dashboard
                </p>
              </div>
            </div>

            {/* Close button on mobile */}
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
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

          {/* Shop Selector Box */}
          <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#A09384', textTransform: 'uppercase' }}>
                Active Barbershop
              </span>
              <button
                type="button"
                onClick={() => setSubmitShopModalOpen(true)}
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
                  onChange={(e) => setActiveShopId(e.target.value)}
                  style={{
                    width: '100%',
                    backgroundColor: '#1E100A',
                    color: '#FFFFFF',
                    border: '1px solid rgba(200, 169, 110, 0.3)',
                    padding: '8px 30px 8px 12px',
                    fontSize: 13,
                    fontWeight: 600,
                    appearance: 'none',
                    borderRadius: THEME.radii.sm
                  }}
                >
                  {shops.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.status})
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
                onClick={() => setSubmitShopModalOpen(true)}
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
                    borderRadius: '50%',
                    backgroundColor:
                      activeShop.status === 'approved'
                        ? THEME.colors.status.success
                        : activeShop.status === 'pending'
                        ? THEME.colors.status.warning
                        : THEME.colors.status.error
                  }}
                />
                <span style={{ fontSize: 11, color: '#C5B5A1', textTransform: 'capitalize' }}>
                  Status: <strong style={{ color: '#FFFFFF' }}>{activeShop.status}</strong>
                </span>
              </div>
            )}
          </div>

          {/* Navigation Links */}
          <nav style={{ padding: '16px 12px', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {navItems.map((item) => {
              const IconComp = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileSidebarOpen(false);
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
                    borderLeft: isActive ? `3px solid ${THEME.colors.brandGold}` : '3px solid transparent',
                    transition: 'all 0.15s ease'
                  }}
                  onMouseEnter={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.backgroundColor = THEME.colors.sidebarHover;
                      e.currentTarget.style.color = '#FFFFFF';
                    }
                  }}
                  onMouseLeave={(e) => {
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
                        backgroundColor: isActive ? THEME.colors.brandGold : 'rgba(255,255,255,0.1)',
                        color: isActive ? THEME.colors.brandEspresso : '#FFFFFF',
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

        {/* User Account & Logout Footer */}
        <div
          style={{
            padding: '16px 20px',
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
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
                backgroundColor: 'rgba(200, 169, 110, 0.2)',
                color: THEME.colors.brandGold,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 12,
                fontWeight: 700,
                flexShrink: 0
              }}
            >
              {sessionUser.email.charAt(0).toUpperCase()}
            </div>
            <div style={{ overflow: 'hidden' }}>
              <p
                style={{
                  margin: 0,
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#FFFFFF',
                  whiteSpace: 'nowrap',
                  textOverflow: 'ellipsis',
                  overflow: 'hidden'
                }}
              >
                {sessionUser.email}
              </p>
              <p style={{ margin: 0, fontSize: 10, color: '#A09384' }}>Shop Owner</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => supabase.auth.signOut()}
            style={{
              background: 'none',
              color: '#A09384',
              padding: 6,
              borderRadius: THEME.radii.sm,
              display: 'flex'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = '#FFFFFF';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = '#A09384';
            }}
            title="Sign Out"
          >
            <IconLogout size={16} />
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT AREA */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {/* Top Header Bar */}
        <header
          style={{
            backgroundColor: '#FFFFFF',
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
            {/* Mobile menu trigger */}
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="mobile-menu-btn"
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
                onClick={() => setActiveTab('overview')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 12px',
                  backgroundColor: 'rgba(200, 169, 110, 0.1)',
                  border: '1px solid rgba(200, 169, 110, 0.3)',
                  borderRadius: 6,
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
                {activeTab === 'overview'
                  ? 'Shop Overview'
                  : activeTab === 'queue'
                  ? 'Live Queue Monitor'
                  : activeTab === 'services'
                  ? 'Services & Pricing'
                  : activeTab === 'staff'
                  ? 'Barbers & Staff Team'
                  : 'Shop Settings'}
              </h2>
              <p style={{ fontSize: 12, color: THEME.colors.textSecondary, margin: '2px 0 0 0' }}>
                {activeShop ? activeShop.name : 'No shop selected'} • Live Platform Sync
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {/* Quick Actions */}
            {activeTab === 'services' && (
              <button
                type="button"
                onClick={() => {
                  setServiceToEdit(null);
                  setServiceModalOpen(true);
                }}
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
                onClick={() => setIsQueuePaused(!isQueuePaused)}
                style={{
                  backgroundColor: isQueuePaused ? THEME.colors.status.warningBg : '#F0FDF4',
                  border: `1px solid ${isQueuePaused ? THEME.colors.status.warningBorder : '#BBF7D0'}`,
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
              onClick={() => loadShopDetails()}
              style={{
                backgroundColor: '#FFFFFF',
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

        {/* Content Container (max-width: 1200px) */}
        <main
          style={{
            maxWidth: 1200,
            width: '100%',
            margin: '0 auto',
            padding: '24px',
            boxSizing: 'border-box'
          }}
        >
          {/* Shop Pending Review Alert Banner */}
          {activeShop?.status === 'pending' && (
            <div
              style={{
                backgroundColor: THEME.colors.status.warningBg,
                border: `1px solid ${THEME.colors.status.warningBorder}`,
                borderRadius: THEME.radii.lg,
                padding: '16px 20px',
                marginBottom: 24,
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                boxShadow: THEME.shadows.card
              }}
            >
              <IconClock size={20} color={THEME.colors.status.warning} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: THEME.colors.status.warning }}>
                  Shop Pending Platform Approval
                </h4>
                <p style={{ margin: '4px 0 0 0', fontSize: 13, color: THEME.colors.textSecondary, lineHeight: 1.4 }}>
                  &quot;{activeShop.name}&quot; has been submitted and is currently being reviewed by platform admins.
                  Customers will be able to discover and join your live queue once approved.
                </p>
              </div>
            </div>
          )}

          {/* ========================================================== */}
          {/* TAB 1: OVERVIEW DASHBOARD */}
          {/* ========================================================== */}
          {activeTab === 'overview' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              {/* Shop Status Card */}
              {activeShop && (
                <div
                  style={{
                    backgroundColor: THEME.colors.card,
                    border: `1px solid ${THEME.colors.border}`,
                    borderRadius: THEME.radii.xl,
                    padding: '20px 24px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 16,
                    boxShadow: THEME.shadows.card
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                    <div
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: THEME.radii.lg,
                        backgroundColor: THEME.colors.brandGoldLight,
                        color: THEME.colors.brandEspresso,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        border: `1px solid ${THEME.colors.brandGoldBorder}`
                      }}
                    >
                      <IconStore size={24} />
                    </div>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: THEME.colors.textPrimary }}>
                          {activeShop.name}
                        </h3>
                        <span
                          className={`badge badge-${activeShop.status}`}
                          style={{ textTransform: 'capitalize' }}
                        >
                          {activeShop.status}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 4, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 12, color: THEME.colors.textSecondary, display: 'flex', alignItems: 'center', gap: 4 }}>
                          <IconMapPin size={13} color={THEME.colors.textMuted} />
                          {activeShop.address}
                        </span>
                        {activeShop.phone && (
                          <span style={{ fontSize: 12, color: THEME.colors.textSecondary, display: 'flex', alignItems: 'center', gap: 4 }}>
                            <IconPhone size={13} color={THEME.colors.textMuted} />
                            {activeShop.phone}
                          </span>
                        )}
                        <span style={{ fontSize: 12, color: THEME.colors.textSecondary, display: 'flex', alignItems: 'center', gap: 4 }}>
                          <IconClock size={13} color={THEME.colors.textMuted} />
                          {activeShop.opening_time} - {activeShop.closing_time}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('queue')}
                    style={{
                      backgroundColor: THEME.colors.brandEspresso,
                      color: '#FFFFFF',
                      padding: '8px 16px',
                      borderRadius: THEME.radii.md,
                      fontSize: 13,
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6
                    }}
                  >
                    <span>View Live Queue ({liveQueue.length})</span>
                  </button>
                </div>
              )}

              {/* 4 Stats Cards Row */}
              <div className="stats-grid">
                {/* 1. Today's Customers */}
                <div
                  style={{
                    backgroundColor: THEME.colors.card,
                    border: `1px solid ${THEME.colors.border}`,
                    borderRadius: THEME.radii.xl,
                    padding: '20px',
                    boxShadow: THEME.shadows.card
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: THEME.colors.textSecondary }}>
                      TODAY&apos;S CUSTOMERS
                    </span>
                    <div
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: THEME.radii.md,
                        backgroundColor: '#EFF6FF',
                        color: THEME.colors.status.info,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                    >
                      <IconUser size={18} />
                    </div>
                  </div>
                  <p style={{ fontSize: 32, fontWeight: 900, color: THEME.colors.textPrimary, margin: '8px 0 4px 0' }}>
                    {statistics.todayCount}
                  </p>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: THEME.colors.status.success }}>
                    <IconTrendUp size={14} />
                    <span style={{ fontWeight: 600 }}>Active flow</span>
                    <span style={{ color: THEME.colors.textMuted, marginLeft: 4 }}>today</span>
                  </div>
                </div>

                {/* 2. Weekly Total */}
                <div
                  style={{
                    backgroundColor: THEME.colors.card,
                    border: `1px solid ${THEME.colors.border}`,
                    borderRadius: THEME.radii.xl,
                    padding: '20px',
                    boxShadow: THEME.shadows.card
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: THEME.colors.textSecondary }}>
                      WEEKLY TOTAL
                    </span>
                    <div
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: THEME.radii.md,
                        backgroundColor: THEME.colors.brandGoldLight,
                        color: THEME.colors.brandGoldHover,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                    >
                      <IconCalendar size={18} />
                    </div>
                  </div>
                  <p style={{ fontSize: 32, fontWeight: 900, color: THEME.colors.textPrimary, margin: '8px 0 4px 0' }}>
                    {statistics.weeklyCount}
                  </p>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: THEME.colors.textSecondary }}>
                    <span style={{ fontWeight: 600 }}>Last 7 days</span>
                    <span style={{ color: THEME.colors.textMuted, marginLeft: 4 }}>completed</span>
                  </div>
                </div>

                {/* 3. Total Served */}
                <div
                  style={{
                    backgroundColor: THEME.colors.card,
                    border: `1px solid ${THEME.colors.border}`,
                    borderRadius: THEME.radii.xl,
                    padding: '20px',
                    boxShadow: THEME.shadows.card
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: THEME.colors.textSecondary }}>
                      TOTAL SERVED
                    </span>
                    <div
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: THEME.radii.md,
                        backgroundColor: '#F0FDF4',
                        color: THEME.colors.status.success,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                    >
                      <IconCheckCircle size={18} />
                    </div>
                  </div>
                  <p style={{ fontSize: 32, fontWeight: 900, color: THEME.colors.textPrimary, margin: '8px 0 4px 0' }}>
                    {statistics.totalServedCount}
                  </p>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: THEME.colors.textSecondary }}>
                    <span style={{ fontWeight: 600 }}>{statistics.walkinCount} walk-in</span>
                    <span style={{ color: THEME.colors.textMuted }}>• {statistics.onlineCount} online</span>
                  </div>
                </div>

                {/* 4. Avg Wait Time */}
                <div
                  style={{
                    backgroundColor: THEME.colors.card,
                    border: `1px solid ${THEME.colors.border}`,
                    borderRadius: THEME.radii.xl,
                    padding: '20px',
                    boxShadow: THEME.shadows.card
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: THEME.colors.textSecondary }}>
                      AVG WAIT TIME
                    </span>
                    <div
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: THEME.radii.md,
                        backgroundColor: '#FAF5FF',
                        color: '#9333EA',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                    >
                      <IconClock size={18} />
                    </div>
                  </div>
                  <p style={{ fontSize: 32, fontWeight: 900, color: THEME.colors.textPrimary, margin: '8px 0 4px 0' }}>
                    {statistics.avgWaitTime} <span style={{ fontSize: 16, fontWeight: 600 }}>mins</span>
                  </p>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: THEME.colors.status.success }}>
                    <IconCheckCircle size={14} />
                    <span style={{ fontWeight: 600 }}>Optimal wait</span>
                    <span style={{ color: THEME.colors.textMuted }}>per cut</span>
                  </div>
                </div>
              </div>

              {/* Charts Section */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
                {/* Chart 1: Services Completed Per Day */}
                <div
                  style={{
                    backgroundColor: THEME.colors.card,
                    border: `1px solid ${THEME.colors.border}`,
                    borderRadius: THEME.radii.xl,
                    padding: '20px',
                    boxShadow: THEME.shadows.card
                  }}
                >
                  <div style={{ marginBottom: 16 }}>
                    <h4 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: THEME.colors.textPrimary }}>
                      Services Completed Per Day
                    </h4>
                    <p style={{ margin: '2px 0 0 0', fontSize: 12, color: THEME.colors.textSecondary }}>
                      Daily fulfilled haircuts over the past 7 days
                    </p>
                  </div>

                  <div className="bar-chart-container" style={{ height: 160 }}>
                    {Object.entries(statistics.daysMap).map(([day, count]) => {
                      const heightPercent = Math.max(10, (count / statistics.maxDaily) * 100);
                      return (
                        <div key={day} className="bar-column">
                          <span className="bar-value" style={{ color: THEME.colors.textPrimary }}>
                            {count}
                          </span>
                          <div
                            className="bar-fill"
                            style={{
                              height: `${heightPercent}%`,
                              backgroundColor: THEME.colors.brandGold,
                              background: `linear-gradient(180deg, ${THEME.colors.brandGold} 0%, #B89758 100%)`
                            }}
                          />
                          <span className="bar-label">{day}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Chart 2: Peak Hours Histogram */}
                <div
                  style={{
                    backgroundColor: THEME.colors.card,
                    border: `1px solid ${THEME.colors.border}`,
                    borderRadius: THEME.radii.xl,
                    padding: '20px',
                    boxShadow: THEME.shadows.card
                  }}
                >
                  <div style={{ marginBottom: 16 }}>
                    <h4 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: THEME.colors.textPrimary }}>
                      Busiest Shop Hours
                    </h4>
                    <p style={{ margin: '2px 0 0 0', fontSize: 12, color: THEME.colors.textSecondary }}>
                      Customer check-in volume throughout operating hours
                    </p>
                  </div>

                  <div className="bar-chart-container" style={{ height: 160 }}>
                    {Object.entries(statistics.hoursMap).map(([hour, count]) => {
                      const heightPercent = Math.max(10, (count / statistics.maxHourly) * 100);
                      const hourNum = parseInt(hour, 10);
                      const formattedHour = `${hourNum > 12 ? hourNum - 12 : hourNum}${hourNum >= 12 ? 'p' : 'a'}`;
                      return (
                        <div key={hour} className="bar-column">
                          <span className="bar-value" style={{ color: THEME.colors.textPrimary }}>
                            {count}
                          </span>
                          <div
                            className="bar-fill"
                            style={{
                              height: `${heightPercent}%`,
                              backgroundColor: THEME.colors.brandEspresso,
                              background: 'linear-gradient(180deg, #4A2E1B 0%, #2D1810 100%)'
                            }}
                          />
                          <span className="bar-label">{formattedHour}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================== */}
          {/* TAB 2: LIVE QUEUE SECTION */}
          {/* ========================================================== */}
          {activeTab === 'queue' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {/* Queue Controls Bar */}
              <div
                style={{
                  backgroundColor: THEME.colors.card,
                  border: `1px solid ${THEME.colors.border}`,
                  borderRadius: THEME.radii.xl,
                  padding: '16px 20px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12,
                  boxShadow: THEME.shadows.card
                }}
              >
                {/* Filter Pills */}
                <div style={{ display: 'flex', gap: 6, backgroundColor: '#FAF8F5', padding: 4, borderRadius: THEME.radii.md }}>
                  {(['all', 'waiting', 'in_service'] as const).map((filterKey) => (
                    <button
                      key={filterKey}
                      type="button"
                      onClick={() => setQueueFilter(filterKey)}
                      style={{
                        padding: '6px 14px',
                        borderRadius: THEME.radii.sm,
                        fontSize: 12,
                        fontWeight: 700,
                        backgroundColor: queueFilter === filterKey ? THEME.colors.brandGold : 'transparent',
                        color: queueFilter === filterKey ? THEME.colors.brandEspresso : THEME.colors.textSecondary,
                        textTransform: 'capitalize'
                      }}
                    >
                      {filterKey.replace('_', ' ')}
                    </button>
                  ))}
                </div>

                {/* Queue Status Toggle Indicator */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        backgroundColor: isQueuePaused ? THEME.colors.status.warning : THEME.colors.status.success
                      }}
                    />
                    <span style={{ fontSize: 13, fontWeight: 600, color: THEME.colors.textPrimary }}>
                      {isQueuePaused ? 'Queue Acceptance Paused' : 'Live Realtime Queue Active'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsQueuePaused(!isQueuePaused)}
                    style={{
                      backgroundColor: '#FFFFFF',
                      border: `1px solid ${THEME.colors.border}`,
                      color: THEME.colors.textPrimary,
                      padding: '6px 12px',
                      borderRadius: THEME.radii.md,
                      fontSize: 12,
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6
                    }}
                  >
                    {isQueuePaused ? <IconPlay size={14} /> : <IconPause size={14} />}
                    <span>{isQueuePaused ? 'Resume Taking Guests' : 'Pause Queue'}</span>
                  </button>
                </div>
              </div>

              {/* Queue Table */}
              <div
                style={{
                  backgroundColor: THEME.colors.card,
                  border: `1px solid ${THEME.colors.border}`,
                  borderRadius: THEME.radii.xl,
                  overflow: 'hidden',
                  boxShadow: THEME.shadows.card
                }}
              >
                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th style={{ width: 80 }}>#</th>
                        <th>Customer</th>
                        <th>Service</th>
                        <th>Status</th>
                        <th>Wait Time</th>
                        <th style={{ textAlign: 'right' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredLiveQueue.map((entry) => {
                        const minsWait = entry.service?.avg_minutes || 20;
                        return (
                          <tr key={entry.id}>
                            {/* Token # */}
                            <td style={{ fontWeight: 800, color: THEME.colors.brandEspresso, fontSize: 15 }}>
                              #{entry.queue_number}
                            </td>

                            {/* Customer */}
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <span style={{ fontWeight: 700, color: THEME.colors.textPrimary }}>
                                  {entry.guest_name || 'App Customer'}
                                </span>
                                {entry.is_walkin && (
                                  <span
                                    style={{
                                      fontSize: 10,
                                      fontWeight: 600,
                                      color: THEME.colors.status.info,
                                      backgroundColor: THEME.colors.status.infoBg,
                                      padding: '2px 6px',
                                      borderRadius: THEME.radii.xs
                                    }}
                                  >
                                    Walk-in
                                  </span>
                                )}
                              </div>
                              <span style={{ fontSize: 11, color: THEME.colors.textMuted }}>
                                Joined {new Date(entry.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </td>

                            {/* Service */}
                            <td>
                              <p style={{ margin: 0, fontWeight: 600, color: THEME.colors.textPrimary }}>
                                {entry.service?.name || 'Custom Cut'}
                              </p>
                              <span style={{ fontSize: 12, color: THEME.colors.brandGoldHover, fontWeight: 700 }}>
                                ₹{entry.service?.price || 0}
                              </span>
                            </td>

                            {/* Status */}
                            <td>
                              <span className={`badge badge-${entry.status}`}>
                                {entry.status.replace('_', ' ')}
                              </span>
                            </td>

                            {/* Wait Time */}
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                                <IconClock size={14} color={THEME.colors.textMuted} />
                                <span style={{ color: THEME.colors.textPrimary, fontWeight: 600 }}>
                                  ~{minsWait} mins
                                </span>
                              </div>
                            </td>

                            {/* Actions */}
                            <td style={{ textAlign: 'right' }}>
                              <div style={{ display: 'inline-flex', gap: 8 }}>
                                {entry.status === 'waiting' && (
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateQueueStatus(entry.id, 'in_service')}
                                    style={{
                                      backgroundColor: THEME.colors.brandGold,
                                      color: THEME.colors.brandEspresso,
                                      padding: '6px 12px',
                                      borderRadius: THEME.radii.sm,
                                      fontSize: 12,
                                      fontWeight: 700
                                    }}
                                  >
                                    Seat / Start
                                  </button>
                                )}

                                {entry.status === 'in_service' && (
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateQueueStatus(entry.id, 'completed')}
                                    style={{
                                      backgroundColor: THEME.colors.status.success,
                                      color: '#FFFFFF',
                                      padding: '6px 12px',
                                      borderRadius: THEME.radii.sm,
                                      fontSize: 12,
                                      fontWeight: 700
                                    }}
                                  >
                                    Finish Cut
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleUpdateQueueStatus(entry.id, 'no_show')}
                                  style={{
                                    backgroundColor: 'transparent',
                                    border: `1px solid ${THEME.colors.border}`,
                                    color: THEME.colors.textSecondary,
                                    padding: '6px 10px',
                                    borderRadius: THEME.radii.sm,
                                    fontSize: 12,
                                    fontWeight: 600
                                  }}
                                  title="Mark as No-Show"
                                >
                                  No-Show
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}

                      {filteredLiveQueue.length === 0 && (
                        <tr>
                          <td colSpan={6} style={{ textAlign: 'center', padding: '48px 16px' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                              <div
                                style={{
                                  width: 48,
                                  height: 48,
                                  borderRadius: '50%',
                                  backgroundColor: '#F3ECE2',
                                  color: THEME.colors.brandEspresso,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center'
                                }}
                              >
                                <IconQueue size={24} />
                              </div>
                              <h4 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: THEME.colors.textPrimary }}>
                                No customers currently in queue
                              </h4>
                              <p style={{ margin: 0, fontSize: 13, color: THEME.colors.textSecondary }}>
                                When guests walk in or book online, their queue tickets will appear here in real-time.
                              </p>
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================== */}
          {/* TAB 3: SERVICES CATALOG SECTION */}
          {/* ========================================================== */}
          {activeTab === 'services' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: THEME.colors.textPrimary }}>
                    Shop Services & Pricing ({services.length})
                  </h3>
                  <p style={{ margin: '4px 0 0 0', fontSize: 13, color: THEME.colors.textSecondary }}>
                    Define the menu of haircuts, beard care, and grooming options available to customers.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setServiceToEdit(null);
                    setServiceModalOpen(true);
                  }}
                  style={{
                    backgroundColor: THEME.colors.brandGold,
                    color: THEME.colors.brandEspresso,
                    padding: '9px 18px',
                    borderRadius: THEME.radii.md,
                    fontSize: 13,
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6
                  }}
                >
                  <IconPlus size={16} />
                  <span>+ Add Service</span>
                </button>
              </div>

              {/* Grid of Service Cards */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
                  gap: 16
                }}
              >
                {services.map((svc) => (
                  <div
                    key={svc.id}
                    style={{
                      backgroundColor: THEME.colors.card,
                      border: `1px solid ${THEME.colors.border}`,
                      borderRadius: THEME.radii.xl,
                      padding: '20px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      boxShadow: THEME.shadows.card
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <h4 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: THEME.colors.textPrimary }}>
                          {svc.name}
                        </h4>
                        <span
                          className={`badge ${svc.is_active ? 'badge-approved' : 'badge-suspended'}`}
                          style={{ fontSize: 10 }}
                        >
                          {svc.is_active ? 'Active' : 'Disabled'}
                        </span>
                      </div>

                      <p style={{ fontSize: 26, fontWeight: 900, color: THEME.colors.brandEspresso, margin: '14px 0 6px 0' }}>
                        ₹{svc.price}
                      </p>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: THEME.colors.textSecondary }}>
                        <IconClock size={14} color={THEME.colors.textMuted} />
                        <span>Estimated duration: <strong>{svc.avg_minutes} mins</strong></span>
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        gap: 8,
                        marginTop: 20,
                        paddingTop: 14,
                        borderTop: `1px solid ${THEME.colors.border}`
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setServiceToEdit(svc);
                          setServiceModalOpen(true);
                        }}
                        style={{
                          flex: 1,
                          backgroundColor: '#FFFFFF',
                          border: `1px solid ${THEME.colors.border}`,
                          color: THEME.colors.textPrimary,
                          padding: '8px',
                          borderRadius: THEME.radii.sm,
                          fontSize: 12,
                          fontWeight: 600,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6
                        }}
                      >
                        <IconEdit size={14} />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setServiceToDelete(svc)}
                        style={{
                          backgroundColor: 'transparent',
                          border: '1px solid transparent',
                          color: THEME.colors.status.error,
                          padding: '8px 12px',
                          borderRadius: THEME.radii.sm,
                          fontSize: 12,
                          fontWeight: 600,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4
                        }}
                      >
                        <IconTrash size={14} />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ))}

                {services.length === 0 && (
                  <div
                    style={{
                      gridColumn: '1 / -1',
                      textAlign: 'center',
                      padding: '48px 16px',
                      backgroundColor: THEME.colors.card,
                      borderRadius: THEME.radii.xl,
                      border: `1px dashed ${THEME.colors.border}`
                    }}
                  >
                    <IconServices size={32} color={THEME.colors.textMuted} />
                    <h4 style={{ margin: '8px 0 4px 0', fontSize: 16, fontWeight: 700, color: THEME.colors.textPrimary }}>
                      No Services Created Yet
                    </h4>
                    <p style={{ margin: 0, fontSize: 13, color: THEME.colors.textSecondary }}>
                      Click &quot;+ Add Service&quot; above to add haircuts, beard trims, and styling packages.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========================================================== */}
          {/* TAB 4: STAFF SECTION */}
          {/* ========================================================== */}
          {activeTab === 'staff' && activeShop && (
            <StaffBarberManager
              shopId={activeShop.id}
              barbers={barbers}
              staff={staff}
              onReload={loadShopDetails}
            />
          )}

          {/* ========================================================== */}
          {/* TAB 5: SHOP SETTINGS SECTION */}
          {/* ========================================================== */}
          {activeTab === 'settings' && activeShop && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              {/* Shop Info Card */}
              <div
                style={{
                  backgroundColor: THEME.colors.card,
                  border: `1px solid ${THEME.colors.border}`,
                  borderRadius: THEME.radii.xl,
                  padding: '24px',
                  boxShadow: THEME.shadows.card
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: THEME.colors.textPrimary }}>
                      Shop Information & Profile
                    </h3>
                    <p style={{ margin: '4px 0 0 0', fontSize: 13, color: THEME.colors.textSecondary }}>
                      Public details visible to customers on the QuickCut mobile app.
                    </p>
                  </div>
                  <span className={`badge badge-${activeShop.status}`}>{activeShop.status}</span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: THEME.colors.textMuted, marginBottom: 4 }}>
                      Shop Name
                    </label>
                    <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: THEME.colors.textPrimary }}>
                      {activeShop.name}
                    </p>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: THEME.colors.textMuted, marginBottom: 4 }}>
                      Phone Contact
                    </label>
                    <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: THEME.colors.textPrimary }}>
                      {activeShop.phone || 'Not specified'}
                    </p>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: THEME.colors.textMuted, marginBottom: 4 }}>
                      Physical Address
                    </label>
                    <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: THEME.colors.textPrimary }}>
                      {activeShop.address}
                    </p>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: THEME.colors.textMuted, marginBottom: 4 }}>
                      Operating Hours
                    </label>
                    <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: THEME.colors.textPrimary }}>
                      {activeShop.opening_time} - {activeShop.closing_time}
                    </p>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: THEME.colors.textMuted, marginBottom: 4 }}>
                      GPS Coordinates
                    </label>
                    <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: THEME.colors.textPrimary }}>
                      Lat: {activeShop.latitude}, Long: {activeShop.longitude}
                    </p>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: THEME.colors.textMuted, marginBottom: 4 }}>
                      Shop Unique ID
                    </label>
                    <p style={{ margin: 0, fontSize: 12, fontWeight: 500, color: THEME.colors.textMuted }}>
                      {activeShop.id}
                    </p>
                  </div>
                </div>
              </div>

              {/* Actions & Multi-Shop */}
              <div
                style={{
                  backgroundColor: THEME.colors.card,
                  border: `1px solid ${THEME.colors.border}`,
                  borderRadius: THEME.radii.xl,
                  padding: '24px',
                  boxShadow: THEME.shadows.card
                }}
              >
                <h3 style={{ margin: '0 0 4px 0', fontSize: 17, fontWeight: 700, color: THEME.colors.textPrimary }}>
                  Manage Locations
                </h3>
                <p style={{ margin: '0 0 16px 0', fontSize: 13, color: THEME.colors.textSecondary }}>
                  Have another branch or franchise? Submit a new shop application for platform approval.
                </p>

                <button
                  type="button"
                  onClick={() => setSubmitShopModalOpen(true)}
                  style={{
                    backgroundColor: THEME.colors.brandEspresso,
                    color: '#FFFFFF',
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
          )}
        </main>
      </div>

      {/* Delete Service Confirmation Modal */}
      {serviceToDelete && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: 420 }}>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: THEME.colors.textPrimary, margin: 0 }}>
              Delete Service?
            </h3>
            <p style={{ fontSize: 13, color: THEME.colors.textSecondary, margin: '8px 0 20px 0', lineHeight: 1.5 }}>
              Are you sure you want to remove &quot;<strong>{serviceToDelete.name}</strong>&quot; from your shop catalog?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                onClick={() => setServiceToDelete(null)}
                style={{
                  backgroundColor: '#FFFFFF',
                  border: `1px solid ${THEME.colors.border}`,
                  color: THEME.colors.textSecondary,
                  padding: '8px 16px',
                  borderRadius: THEME.radii.md,
                  fontSize: 13,
                  fontWeight: 600
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteService}
                style={{
                  backgroundColor: THEME.colors.status.error,
                  color: '#FFFFFF',
                  padding: '8px 18px',
                  borderRadius: THEME.radii.md,
                  fontSize: 13,
                  fontWeight: 700
                }}
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {sessionUser && (
        <SubmitShopModal
          visible={submitShopModalOpen}
          ownerId={sessionUser.id}
          onClose={() => setSubmitShopModalOpen(false)}
          onShopSubmitted={(newShop) => {
            setShops((prev) => [...prev, newShop]);
            setActiveShopId(newShop.id);
            showToast(`Shop "${newShop.name}" submitted for approval.`);
          }}
        />
      )}

      {activeShop && (
        <ServiceModal
          visible={serviceModalOpen}
          shopId={activeShop.id}
          serviceToEdit={serviceToEdit}
          onClose={() => setServiceModalOpen(false)}
          onSaved={() => {
            loadShopDetails();
            showToast('Service catalog updated.');
          }}
        />
      )}
    </div>
  );
}
