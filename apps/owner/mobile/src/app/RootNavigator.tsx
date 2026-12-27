import React, { useEffect } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Button, ErrorBanner, FloatingTabBar, TrimlyLogo, useTheme, WalkinCustomerModal } from '@quickcut/ui';
import { AddShopModal } from '../components/AddShopModal';
import { EditShopModal } from '../components/EditShopModal';
import { GenerateJoiningCodeSheet } from '../components/GenerateJoiningCodeSheet';
import { ServiceModal } from '../components/ServiceModal';
import { ShopSwitcher } from '../components/ShopSwitcher';
import { StaffAccountModal } from '../components/StaffAccountModal';
import { StaffCredentialsReceiptModal } from '../components/StaffCredentialsReceiptModal';
import { OWNER_TABS } from '../constants/owner';
import { useOwnerApp } from '../hooks/useOwnerApp';
import { AuthScreen } from '../screens/Auth/AuthScreen';
import { ExpensesScreen } from '../screens/Expenses/ExpensesScreen';
import { HomeScreen } from '../screens/Home/HomeScreen';
import { FirstShopScreen } from '../screens/Onboarding/FirstShopScreen';
import { EditOwnerProfileScreen } from '../screens/Profile/EditOwnerProfileScreen';
import { MySalonsScreen } from '../screens/Profile/MySalonsScreen';
import { ProfileScreen } from '../screens/Profile/ProfileScreen';
import { SalonSettingsScreen } from '../screens/Profile/SalonSettingsScreen';
import { QueueScreen } from '../screens/Queue/QueueScreen';
import { ReportsScreen } from '../screens/Reports/ReportsScreen';
import { StaffSalariesScreen } from '../screens/Salaries/StaffSalariesScreen';
import { ServicesScreen } from '../screens/Services/ServicesScreen';
import { SettlementsScreen } from '../screens/Settlements/SettlementsScreen';
import { OwnerWalletScreen } from '../screens/Wallet/OwnerWalletScreen';
import { InvitationHistoryScreen } from '../screens/Staff/InvitationHistoryScreen';
import { StaffScreen } from '../screens/Staff/StaffScreen';
import { ownerT } from '../utils/ownerI18n';

interface RootNavigatorProps {
  onBack?: () => void;
}

export function RootNavigator({ onBack }: RootNavigatorProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const app = useOwnerApp();
  const [joiningCodeOpen, setJoiningCodeOpen] = React.useState(false);
  const [inviteRefreshSignal, setInviteRefreshSignal] = React.useState(0);

  // Android back: close open modal -> return to Home tab -> exit
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (joiningCodeOpen) {
        setJoiningCodeOpen(false);
        return true;
      }
      if (app.walkinModalVisible) {
        app.setWalkinModalVisible(false);
        return true;
      }
      if (app.issuedCredentials) {
        app.setIssuedCredentials(null);
        return true;
      }
      if (app.staffModalVisible) {
        app.setStaffModalVisible(false);
        return true;
      }
      if (app.serviceModalVisible) {
        app.setServiceModalVisible(false);
        app.setEditingService(null);
        return true;
      }
      if (app.editingShop) {
        app.setEditingShop(null);
        return true;
      }
      if (app.addShopVisible) {
        app.setAddShopVisible(false);
        return true;
      }
      if (app.subScreen) {
        app.setSubScreen(null);
        return true;
      }
      if (app.ownerUser && app.activeShop && app.activeTab !== 'home') {
        app.setActiveTab('home');
        return true;
      }
      if (onBack) {
        onBack();
        return true;
      }
      return false;
    });

    return () => sub.remove();
  }, [app, joiningCodeOpen, onBack]);

  if (app.authLoading || (app.ownerUser && !app.hasLoadedShops && !app.dataError)) {
    return (
      <View style={[styles.centerContainer, { backgroundColor: '#381B15' }]}>
        <StatusBar style="light" />
        <View
          style={[
            styles.logoCircle,
            { backgroundColor: '#381B15', borderColor: theme.colors.accent }
          ]}
        >
        <TrimlyLogo variant="transparent" size={44} accessibilityLabel="Trimly Partner" />
        </View>
        <ActivityIndicator size="small" color="#C9A968" style={{ marginTop: 12 }} />
        <AppText variant="caption" style={{ color: '#FAF8F3', marginTop: 8 }}>
          Loading Trimly Partner App...
        </AppText>
      </View>
    );
  }

  if (app.ownerUser && !app.hasLoadedShops && app.dataError) {
    return (
      <SafeAreaView
        style={[styles.centerContainer, { backgroundColor: theme.colors.background, padding: 20 }]}
        edges={['top', 'left', 'right']}
      >
        <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
        <ErrorBanner message={app.dataError} onRetry={() => void app.loadOwnerData()} />
        <Button label="Sign Out" variant="outline" onPress={() => void app.handleSignOut()} />
      </SafeAreaView>
    );
  }

  if (!app.ownerUser) {
    return (
      <AuthScreen
        loggingIn={app.loggingIn}
        authError={app.authError}
        onClearError={() => app.setAuthError(null)}
        onBack={onBack}
        onSignIn={app.handleSignIn}
        onSignUp={app.handleSignUp}
      />
    );
  }

  if (app.shops.length === 0 || !app.activeShop) {
    return (
      <FirstShopScreen
        ownerName={app.ownerUser.name}
        initialDraft={app.pendingShopRecovery?.draft}
        initialError={app.pendingShopRecovery?.error}
        onBack={onBack}
        onSignOut={() => void app.handleSignOut()}
        onCreateShop={app.createAdditionalShop}
      />
    );
  }

  const tabsWithBadge = OWNER_TABS.map(tab => ({
    ...tab,
    label: ownerT(tab.key, app.settings.language, tab.label),
    ...(tab.key === 'queue' && app.waitingBadgeCount > 0 ? { badge: app.waitingBadgeCount } : {})
  }));

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.colors.background }]}
      edges={['top', 'left', 'right']}
    >
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />

      <ShopSwitcher
        shops={app.shops}
        activeShop={app.activeShop}
        ownerName={app.ownerProfile?.full_name || app.ownerUser.name}
        onSelectShop={app.selectShop}
        onOpenAddShop={() => app.setAddShopVisible(true)}
        onPressSetLocation={() => {
          app.setActiveTab('profile');
          app.triggerScrollToLocation();
        }}
        onOpenProfile={() => app.setActiveTab('profile')}
        onBack={onBack}
      />

      {app.subScreen === 'wallet' ? (
        <OwnerWalletScreen
          shops={app.shops}
          activeShop={app.activeShop}
          onSelectShop={app.selectShop}
          onBack={() => app.setSubScreen(null)}
        />
      ) : app.subScreen === 'reports' ? (
        <ReportsScreen
          activeShop={app.activeShop}
          activeQueueEntries={app.activeQueueEntries}
          completedEntries30d={app.completedEntries30d}
          appointments={app.appointments}
          barbers={app.barbers}
          onBack={() => app.setSubScreen(null)}
        />
      ) : app.subScreen === 'expenses' ? (
        <ExpensesScreen activeShop={app.activeShop} onBack={() => app.setSubScreen(null)} />
      ) : app.subScreen === 'settlements' ? (
        <SettlementsScreen activeShop={app.activeShop} onBack={() => app.setSubScreen(null)} />
      ) : app.subScreen === 'salaries' ? (
        <StaffSalariesScreen
          activeShop={app.activeShop}
          barbers={app.barbers}
          staffList={app.staffList}
          onBack={() => app.setSubScreen(null)}
        />
      ) : app.subScreen === 'invitation_history' ? (
        <InvitationHistoryScreen
          activeShop={app.activeShop}
          refreshSignal={inviteRefreshSignal}
          onBack={() => app.setSubScreen(null)}
          onOpenGenerateCode={() => setJoiningCodeOpen(true)}
        />
      ) : app.subScreen === 'edit_profile' ? (
        <EditOwnerProfileScreen
          ownerId={app.ownerUser.id}
          ownerEmail={app.ownerUser.email}
          ownerName={app.ownerUser.name}
          ownerProfile={app.ownerProfile}
          onBack={() => app.setSubScreen(null)}
          onSave={app.handleSavePersonalDetails}
        />
      ) : app.subScreen === 'my_salons' ? (
        <MySalonsScreen
          shops={app.shops}
          activeShopId={app.activeShop.id}
          onBack={() => app.setSubScreen(null)}
          onSelectShop={app.selectShop}
          onOpenAddShop={() => app.setAddShopVisible(true)}
          onOpenEditShop={shop => app.setEditingShop(shop)}
          onOpenLocation={() => {
            app.setSubScreen(null);
            app.setActiveTab('profile');
            app.triggerScrollToLocation();
          }}
          onOpenHolidays={() => {
            app.setSubScreen(null);
            app.setActiveTab('profile');
            app.triggerOpenHolidays();
          }}
        />
      ) : app.subScreen === 'salon_settings' ? (
        <SalonSettingsScreen
          activeShop={app.activeShop}
          onBack={() => app.setSubScreen(null)}
          onOpenEditShop={shop => app.setEditingShop(shop)}
          onOpenLocation={() => {
            app.setSubScreen(null);
            app.setActiveTab('profile');
            app.triggerScrollToLocation();
          }}
          onOpenHolidays={() => {
            app.setSubScreen(null);
            app.setActiveTab('profile');
            app.triggerOpenHolidays();
          }}
        />
      ) : app.activeTab === 'home' ? (
        <HomeScreen
          ownerName={app.ownerProfile?.full_name || app.ownerUser.name}
          activeShop={app.activeShop}
          activeQueueEntries={app.activeQueueEntries}
          completedEntries30d={app.completedEntries30d}
          appointments={app.appointments}
          barbers={app.barbers}
          services={app.services}
          language={app.settings.language}
          loadingData={app.loadingData}
          refreshing={app.refreshing}
          dataError={app.dataError}
          onRetry={() => void app.loadOwnerData()}
          onRefresh={app.handleRefresh}
          onToggleQueuePause={() => void app.handleToggleQueuePause()}
          onOpenReports={() => app.setSubScreen('reports')}
          onOpenExpenses={() => app.setSubScreen('expenses')}
          onOpenSettlements={() => app.setSubScreen('settlements')}
          onOpenWallet={() => app.setSubScreen('wallet')}
          onOpenSalaries={() => app.setSubScreen('salaries')}
          onOpenQueue={() => app.setActiveTab('queue')}
          onOpenStaff={() => app.setActiveTab('staff')}
          onOpenSalonSettings={() => {
            app.setActiveTab('profile');
            app.setEditingShop(app.activeShop);
          }}
        />
      ) : null}

      {!app.subScreen && app.activeTab === 'queue' ? (
        <QueueScreen
          activeQueueEntries={app.activeQueueEntries}
          completedEntries30d={app.completedEntries30d}
          appointments={app.appointments}
          overdueAppointments={app.overdueAppointments}
          shopTimezone={app.activeShop?.timezone || 'Asia/Kolkata'}
          processingAppointmentId={app.processingAppointmentId}
          loadingData={app.loadingData}
          refreshing={app.refreshing}
          isLive={app.isLive}
          dataError={app.dataError}
          onRetry={() => void app.loadOwnerData()}
          onRefresh={app.handleRefresh}
          onVerifyCheckIn={e => void app.handleOwnerVerifyCheckIn(e)}
          onStartService={e => void app.handleOwnerStartService(e)}
          onCompleteService={e => void app.handleOwnerCompleteService(e)}
          onCancelTicket={app.handleOwnerCancelTicket}
          onUpdateAppointmentStatus={(id, status) =>
            void app.handleUpdateAppointmentStatus(id, status)
          }
          onOpenAddWalkin={() => app.setWalkinModalVisible(true)}
        />
      ) : null}

      {!app.subScreen && app.activeTab === 'staff' ? (
        <StaffScreen
          activeShop={app.activeShop}
          barbers={app.barbers}
          staffList={app.staffList}
          services={app.services}
          staffServices={app.staffServices}
          activeQueueEntries={app.activeQueueEntries}
          completedEntries30d={app.completedEntries30d}
          loadingData={app.loadingData}
          refreshing={app.refreshing}
          dataError={app.dataError}
          onRetry={() => void app.loadOwnerData()}
          onRefresh={app.handleRefresh}
          onOpenGiveStaffAccount={() => app.setStaffModalVisible(true)}
          onOpenGenerateJoiningCode={() => setJoiningCodeOpen(true)}
          onOpenInvitationHistory={() => app.setSubScreen('invitation_history')}
          onOpenSalaries={() => app.setSubScreen('salaries')}
          onGoToQueue={() => app.setActiveTab('queue')}
          onToggleBarberActive={b => void app.handleToggleBarberActive(b)}
          onLeaveBarber={app.handleLeaveBarber}
          onSaveBarberSkills={app.handleSaveBarberSkills}
        />
      ) : null}

      {!app.subScreen && app.activeTab === 'services' ? (
        <ServicesScreen
          services={app.services}
          loadingData={app.loadingData}
          refreshing={app.refreshing}
          dataError={app.dataError}
          onRetry={() => void app.loadOwnerData()}
          onRefresh={app.handleRefresh}
          onOpenAddService={() => {
            app.setEditingService(null);
            app.setServiceModalVisible(true);
          }}
          onOpenEditService={svc => {
            app.setEditingService(svc);
            app.setServiceModalVisible(true);
          }}
          onToggleServiceActive={svc => void app.handleToggleServiceActive(svc)}
          onDeleteService={app.handleDeleteService}
          onManageStylists={() => app.setActiveTab('staff')}
        />
      ) : null}

      {!app.subScreen && app.activeTab === 'profile' ? (
        <ProfileScreen
          ownerEmail={app.ownerUser.email}
          ownerName={app.ownerUser.name}
          ownerProfile={app.ownerProfile}
          shops={app.shops}
          activeShop={app.activeShop}
          scrollToLocationSignal={app.scrollToLocationSignal}
          openHolidaysSignal={app.openHolidaysSignal}
          onConsumeLocationSignal={app.clearScrollToLocation}
          onConsumeHolidaysSignal={app.clearOpenHolidays}
          language={app.settings.language}
          notificationsEnabled={app.settings.notificationsEnabled}
          autoRefreshQueue={app.settings.autoRefreshQueue}
          onChangeLanguage={language => app.handleUpdateSettings({ language })}
          onToggleNotifications={notificationsEnabled =>
            app.handleUpdateSettings({ notificationsEnabled })
          }
          onToggleAutoRefresh={autoRefreshQueue =>
            app.handleUpdateSettings({ autoRefreshQueue })
          }
          onOpenEditProfile={() => app.setSubScreen('edit_profile')}
          onOpenMySalons={() => app.setSubScreen('my_salons')}
          onOpenSalonSettings={() => app.setSubScreen('salon_settings')}
          onOpenSettlements={() => app.setSubScreen('settlements')}
          onOpenWallet={() => app.setSubScreen('wallet')}
          onOpenReports={() => app.setSubScreen('reports')}
          onSaveShopLocation={app.handleSaveShopLocation}
          onSignOut={() => void app.handleSignOut()}
        />
      ) : null}

      <View
        pointerEvents="box-none"
        style={[styles.tabBarWrap, { paddingBottom: Math.max(insets.bottom, 8) }]}
      >
        <FloatingTabBar
          tabs={tabsWithBadge}
          activeTab={app.activeTab}
          onSelectTab={app.setActiveTab}
          embedded
          compact
        />
      </View>

      <ServiceModal
        visible={app.serviceModalVisible}
        editingService={app.editingService}
        existingServices={app.services}
        salonType={app.activeShop.salon_type}
        onClose={() => {
          app.setServiceModalVisible(false);
          app.setEditingService(null);
        }}
        onManageStylists={() => app.setActiveTab('staff')}
        onSave={app.handleSaveService}
      />

      <AddShopModal
        visible={app.addShopVisible}
        onClose={() => app.setAddShopVisible(false)}
        onSubmit={app.createAdditionalShop}
      />

      <EditShopModal
        visible={!!app.editingShop}
        shop={app.editingShop}
        onClose={() => app.setEditingShop(null)}
        onLogoUpdated={() => void app.handleRefresh()}
        onSave={app.handleSaveShopDetails}
      />

      <StaffAccountModal
        visible={app.staffModalVisible}
        shopName={app.activeShop.name}
        onClose={() => app.setStaffModalVisible(false)}
        onCreate={app.handleCreateStaffAccount}
      />

      <StaffCredentialsReceiptModal
        credentials={app.issuedCredentials}
        onClose={() => app.setIssuedCredentials(null)}
      />

      <GenerateJoiningCodeSheet
        visible={joiningCodeOpen}
        shopId={app.activeShop.id}
        shopName={app.activeShop.name}
        onClose={() => setJoiningCodeOpen(false)}
        onGenerated={() => setInviteRefreshSignal(n => n + 1)}
      />

      <WalkinCustomerModal
        visible={app.walkinModalVisible}
        shopId={app.activeShop.id}
        services={app.services}
        onClose={() => app.setWalkinModalVisible(false)}
        onAddWalkin={app.handleOwnerAddWalkin}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12
  },
  logoCircle: {
    width: 64,
    height: 64,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center'
  },
  tabBarWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 0
  }
});
