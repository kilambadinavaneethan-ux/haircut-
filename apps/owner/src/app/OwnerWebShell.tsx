import { OWNER_APP_NAME } from '@quickcut/shared';
import React from 'react';
import type { LegalDocType } from '@quickcut/shared';
import { THEME } from '../theme';
import { useOwnerWebDashboard } from '../hooks/useOwnerWebDashboard';
import { WebStorageConsentBanner } from '../components/WebStorageConsentBanner';
import { OwnerAuthScreen } from '../screens/Auth/OwnerAuthScreen';
import { SidebarNav, SidebarNavItem } from '../screens/Dashboard/SidebarNav';
import { TopHeaderBar } from '../screens/Dashboard/TopHeaderBar';
import { OverviewTab } from '../screens/Dashboard/OverviewTab';
import { OwnerWalletWebTab } from '../screens/Dashboard/OwnerWalletWebTab';
import { QueueMonitorTab } from '../screens/Dashboard/QueueMonitorTab';
import { ServicesCatalogTab } from '../screens/Dashboard/ServicesCatalogTab';
import { ShopSettingsTab } from '../screens/Dashboard/ShopSettingsTab';
import { DeleteServiceConfirmModal } from '../screens/Dashboard/DeleteServiceConfirmModal';
import { SubmitShopModal } from '../components/Shop/SubmitShopModal';
import { ServiceModal } from '../components/ServiceModal';
import { AddWalkinWebModal } from '../components/Queue/AddWalkinWebModal';
import { StaffBarberManager } from '../components/Staff/StaffBarberManager';
import {
  IconAlertCircle,
  IconCheckCircle,
  IconClock,
  IconClose,
  IconDashboard,
  IconQueue,
  IconServices,
  IconSettings,
  IconStaff
} from '../components/Icons';

export function OwnerWebShell() {
  const {
    sessionUser,
    authLoading,
    activeTab,
    setActiveTab,
    mobileSidebarOpen,
    setMobileSidebarOpen,
    shops,
    activeShopId,
    setActiveShopId,
    activeShop,
    services,
    barbers,
    staff,
    staffServices,
    appointments,
    overdueAppointments,
    processingAppointmentId,
    liveQueue,
    filteredLiveQueue,
    isQueuePaused,
    setIsQueuePaused,
    queueFilter,
    setQueueFilter,
    submitShopModalOpen,
    setSubmitShopModalOpen,
    walkinModalOpen,
    setWalkinModalOpen,
    serviceModalOpen,
    setServiceModalOpen,
    serviceToEdit,
    setServiceToEdit,
    serviceToDelete,
    setServiceToDelete,
    toastMessage,
    statistics,
    period,
    setPeriod,
    showToast,
    clearToast,
    loadOwnerShops,
    loadShopDetails,
    handleUpdateQueueStatus,
    handleUpdateAppointmentStatus,
    handleAddWalkin,
    handleConfirmDeleteService,
    handleUpdateShopDetails,
    handleSignOut
  } = useOwnerWebDashboard();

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
      overview: 'Dashboard',
      queue: 'Live Queue',
      wallet: 'Business Wallet',
      services: 'Services',
      staff: 'Staff & Barbers',
      settings: 'Shop Settings'
    };
    const label = titles[activeTab] ?? 'Dashboard';
    document.title = `${label} | ${OWNER_APP_NAME}`;
  }, [activeTab]);

  React.useEffect(() => {
    if (!mobileSidebarOpen) return;
    const desktop = window.matchMedia('(min-width: 1024px)');
    const dismiss = () => setMobileSidebarOpen(false);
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
  }, [mobileSidebarOpen, setMobileSidebarOpen]);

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
            backgroundColor: '#381B15',
            border: `1px solid ${THEME.colors.brandGold}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
            fontSize: 18,
            marginBottom: 16
          }}
        >
          <img
            src="/trimly-logo-transparent.png"
            alt="Trimmly Owner"
            style={{ width: 32, height: 32, objectFit: 'contain' }}
          />
        </div>
        <p style={{ color: THEME.colors.textSecondary, fontSize: 14, fontWeight: 500 }}>
          Initializing Trimmly Owner Portal...
        </p>
      </div>
    );
  }

  if (!sessionUser) {
    return <OwnerAuthScreen onAuthSuccess={loadOwnerShops} />;
  }

  const navItems: SidebarNavItem[] = [
    { id: 'overview', label: 'Dashboard', icon: IconDashboard },
    { id: 'queue', label: 'Live Queue', icon: IconQueue, count: liveQueue.length },
    { id: 'wallet', label: 'Business Wallet', icon: IconDashboard },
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
      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            maxWidth: 'calc(100vw - 40px)',
            top: 20,
            right: 20,
            zIndex: 1200,
            backgroundColor:
              toastMessage.type === 'success'
                ? THEME.colors.status.successBg
                : THEME.colors.status.errorBg,
            border: `1px solid ${
              toastMessage.type === 'success'
                ? THEME.colors.status.successBorder
                : THEME.colors.status.errorBorder
            }`,
            color:
              toastMessage.type === 'success'
                ? THEME.colors.status.success
                : THEME.colors.status.error,
            padding: '12px 18px',
            borderRadius: THEME.radii.md,
            boxShadow: THEME.shadows.lg,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 13,
            fontWeight: 600,
            animation: 'fadeIn 0.2s ease-out'
          }}
        >
          {toastMessage.type === 'success' ? (
            <IconCheckCircle size={18} />
          ) : (
            <IconAlertCircle size={18} />
          )}
          <span>{toastMessage.text}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={clearToast}
            style={{ background: 'none', color: 'inherit', padding: 2, display: 'flex' }}
          >
            <IconClose size={14} />
          </button>
        </div>
      )}

      {mobileSidebarOpen && (
        <div
          className="nav-backdrop"
          aria-hidden="true"
          onClick={() => setMobileSidebarOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: THEME.colors.overlay,
            zIndex: 80,
            display: 'block'
          }}
        />
      )}

      <SidebarNav
        navItems={navItems}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        shops={shops}
        activeShop={activeShop}
        activeShopId={activeShopId}
        onSelectShop={setActiveShopId}
        onOpenNewShop={() => {
          setMobileSidebarOpen(false);
          setSubmitShopModalOpen(true);
        }}
        userEmail={sessionUser.email}
        onSignOut={handleSignOut}
      />

      <div
        inert={mobileSidebarOpen}
        style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}
      >
        <TopHeaderBar
          menuOpen={mobileSidebarOpen}
          activeTab={activeTab}
          shopName={activeShop?.name}
          isQueuePaused={isQueuePaused}
          onOpenMobileMenu={() => setMobileSidebarOpen(true)}
          onBackToOverview={() => setActiveTab('overview')}
          onAddService={() => {
            setServiceToEdit(null);
            setServiceModalOpen(true);
          }}
          onToggleQueuePaused={() => setIsQueuePaused(!isQueuePaused)}
          onRefresh={() => loadShopDetails()}
        />

        {!isOnline && (
          <div
            role="status"
            aria-live="polite"
            style={{
              backgroundColor: THEME.colors.status.warningBg,
              borderBottom: `1px solid ${THEME.colors.status.warningBorder}`,
              color: THEME.colors.status.warning,
              padding: '10px 24px',
              fontSize: 13,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: 8
            }}
          >
            <IconAlertCircle size={16} />
            <span>
              You are offline. Changes may not sync until your internet connection returns.
            </span>
          </div>
        )}

        <main
          className="owner-main"
          style={{
            maxWidth: 1200,
            width: '100%',
            margin: '0 auto',
            padding: '24px',
            boxSizing: 'border-box',
            flex: 1
          }}
        >
          {activeShop && (!activeShop.salon_type || !activeShop.salon_type_confirmed) && (
            <div
              style={{
                backgroundColor: THEME.colors.brandGoldLight,
                border: `1px solid ${THEME.colors.brandGoldBorder}`,
                borderRadius: THEME.radii.lg,
                padding: '14px 20px',
                marginBottom: 20,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 12
              }}
            >
              <div>
                <h4
                  style={{
                    margin: 0,
                    fontSize: 14,
                    fontWeight: 700,
                    color: THEME.colors.brandEspresso
                  }}
                >
                  Complete your salon profile
                </h4>
                <p style={{ margin: '4px 0 0 0', fontSize: 12, color: THEME.colors.textSecondary }}>
                  Confirm whether this salon serves Men, Women, or Unisex clients and enable
                  facilities.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                style={{
                  backgroundColor: THEME.colors.brandGold,
                  color: THEME.colors.brandEspresso,
                  padding: '8px 14px',
                  borderRadius: THEME.radii.md,
                  fontSize: 12,
                  fontWeight: 700
                }}
              >
                Select Salon Type
              </button>
            </div>
          )}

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
              <IconClock
                size={20}
                color={THEME.colors.status.warning}
                style={{ flexShrink: 0, marginTop: 2 }}
              />
              <div>
                <h4
                  style={{
                    margin: 0,
                    fontSize: 14,
                    fontWeight: 700,
                    color: THEME.colors.status.warning
                  }}
                >
                  Shop Pending Platform Approval
                </h4>
                <p
                  style={{
                    margin: '4px 0 0 0',
                    fontSize: 13,
                    color: THEME.colors.textSecondary,
                    lineHeight: 1.4
                  }}
                >
                  &quot;{activeShop.name}&quot; has been submitted and is currently being reviewed
                  by platform admins. Customers will be able to discover and join your live queue
                  once approved.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'overview' && (
            <OverviewTab
              activeShop={activeShop}
              liveQueueCount={liveQueue.length}
              staff={staff}
              services={services}
              statistics={statistics}
              period={period}
              setPeriod={setPeriod}
              onViewLiveQueue={() => setActiveTab('queue')}
            />
          )}

          {activeTab === 'queue' && (
            <QueueMonitorTab
              entries={filteredLiveQueue}
              allLiveEntries={liveQueue}
              appointments={appointments}
              overdueAppointments={overdueAppointments}
              shopTimezone={activeShop?.timezone || 'Asia/Kolkata'}
              processingAppointmentId={processingAppointmentId}
              services={services}
              activeBarberIds={barbers.filter(b => b.is_active).map(b => b.id)}
              queueFilter={queueFilter}
              isQueuePaused={isQueuePaused}
              onSelectFilter={setQueueFilter}
              onToggleQueuePaused={() => setIsQueuePaused(!isQueuePaused)}
              onOpenAddWalkin={() => setWalkinModalOpen(true)}
              onUpdateStatus={handleUpdateQueueStatus}
              onUpdateAppointmentStatus={(id, status) =>
                void handleUpdateAppointmentStatus(id, status)
              }
            />
          )}

          {activeTab === 'wallet' && activeShop && (
            <OwnerWalletWebTab activeShop={activeShop} shops={shops} />
          )}

          {activeTab === 'services' && (
            <ServicesCatalogTab
              services={services}
              onAddService={() => {
                setServiceToEdit(null);
                setServiceModalOpen(true);
              }}
              onEditService={svc => {
                setServiceToEdit(svc);
                setServiceModalOpen(true);
              }}
              onDeleteService={setServiceToDelete}
            />
          )}

          {activeTab === 'staff' && activeShop && (
            <StaffBarberManager
              shopId={activeShop.id}
              barbers={barbers}
              staff={staff}
              services={services}
              staffServices={staffServices}
              onReload={loadShopDetails}
            />
          )}

          {activeTab === 'settings' && activeShop && (
            <ShopSettingsTab
              activeShop={activeShop}
              onSaveShopSettings={handleUpdateShopDetails}
              onOpenSubmitShop={() => setSubmitShopModalOpen(true)}
            />
          )}
        </main>

        <footer
          style={{
            padding: '14px 24px',
            borderTop: '1px solid var(--border-subtle)',
            textAlign: 'center',
            fontSize: 12,
            color: THEME.colors.textMuted,
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 12
          }}
        >
          <span>
            © {new Date().getFullYear()} {OWNER_APP_NAME}. All rights reserved.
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
                  color: THEME.colors.textSecondary,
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
        portalName="Trimmly Owner Portal"
        openDocSignal={legalDocOpen}
        onClearDocSignal={() => setLegalDocOpen(null)}
      />

      <DeleteServiceConfirmModal
        service={serviceToDelete}
        onCancel={() => setServiceToDelete(null)}
        onConfirm={handleConfirmDeleteService}
      />

      <SubmitShopModal
        visible={submitShopModalOpen}
        ownerId={sessionUser.id}
        onClose={() => setSubmitShopModalOpen(false)}
        onShopSubmitted={newShop => {
          loadOwnerShops();
          setActiveShopId(newShop.id);
          showToast(`Shop "${newShop.name}" submitted for approval.`);
        }}
      />

      {activeShop && (
        <ServiceModal
          visible={serviceModalOpen}
          shopId={activeShop.id}
          salonType={activeShop.salon_type}
          serviceToEdit={serviceToEdit}
          onClose={() => setServiceModalOpen(false)}
          onSaved={() => {
            loadShopDetails();
            showToast('Service catalog updated.');
          }}
        />
      )}

      {activeShop && (
        <AddWalkinWebModal
          visible={walkinModalOpen}
          shopId={activeShop.id}
          services={services}
          onClose={() => setWalkinModalOpen(false)}
          onAddWalkin={handleAddWalkin}
        />
      )}
    </div>
  );
}
