import React, { useEffect } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, FloatingTabBar, LoadingState, useTheme, WalkinCustomerModal } from '@quickcut/ui';
import { AddShopModal } from '../components/AddShopModal';
import { EditShopModal } from '../components/EditShopModal';
import { ServiceModal } from '../components/ServiceModal';
import { ShopSwitcher } from '../components/ShopSwitcher';
import { StaffAccountModal } from '../components/StaffAccountModal';
import { StaffCredentialsReceiptModal } from '../components/StaffCredentialsReceiptModal';
import { OWNER_TABS } from '../constants/owner';
import { useOwnerApp } from '../hooks/useOwnerApp';
import { AuthScreen } from '../screens/Auth/AuthScreen';
import { HomeScreen } from '../screens/Home/HomeScreen';
import { FirstShopScreen } from '../screens/Onboarding/FirstShopScreen';
import { ProfileScreen } from '../screens/Profile/ProfileScreen';
import { QueueScreen } from '../screens/Queue/QueueScreen';
import { ServicesScreen } from '../screens/Services/ServicesScreen';
import { StaffScreen } from '../screens/Staff/StaffScreen';

interface RootNavigatorProps {
  onBack?: () => void;
}

export function RootNavigator({ onBack }: RootNavigatorProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const app = useOwnerApp();

  // Android back: close open modal -> return to Home tab -> exit
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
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
  }, [app, onBack]);

  if (app.authLoading) {
    return (
      <View style={[styles.centerContainer, { backgroundColor: theme.colors.background }]}>
        <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
        <View
          style={[
            styles.logoCircle,
            { backgroundColor: theme.colors.ink, borderColor: theme.colors.accent }
          ]}
        >
          <AppText variant="heading" color="accent" weight="800">
            QO
          </AppText>
        </View>
        <LoadingState message="Loading QuickCut Owner App..." />
      </View>
    );
  }

  if (!app.ownerUser) {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.colors.background }]}
        edges={['top', 'left', 'right']}
      >
        <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
        <AuthScreen
          loggingIn={app.loggingIn}
          authError={app.authError}
          onClearError={() => app.setAuthError(null)}
          onBack={onBack}
          onSignIn={app.handleSignIn}
          onSignUp={app.handleSignUp}
        />
      </SafeAreaView>
    );
  }

  if (app.shops.length === 0 || !app.activeShop) {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.colors.background }]}
        edges={['top', 'left', 'right']}
      >
        <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
        <FirstShopScreen
          ownerName={app.ownerUser.name}
          onBack={onBack}
          onSignOut={() => void app.handleSignOut()}
          onCreateShop={app.createAdditionalShop}
        />
      </SafeAreaView>
    );
  }

  const tabsWithBadge = OWNER_TABS.map(tab =>
    tab.key === 'queue' && app.waitingBadgeCount > 0
      ? { ...tab, badge: app.waitingBadgeCount }
      : tab
  );

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.colors.background }]}
      edges={['top', 'left', 'right']}
    >
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />

      <ShopSwitcher
        shops={app.shops}
        activeShop={app.activeShop}
        onSelectShop={app.selectShop}
        onOpenAddShop={() => app.setAddShopVisible(true)}
        onPressSetLocation={() => {
          app.setActiveTab('profile');
          app.triggerScrollToLocation();
        }}
        onBack={onBack}
      />

      {app.activeTab === 'home' ? (
        <HomeScreen
          ownerName={app.ownerProfile?.full_name || app.ownerUser.name}
          activeShop={app.activeShop}
          activeQueueEntries={app.activeQueueEntries}
          completedEntries30d={app.completedEntries30d}
          barbers={app.barbers}
          loadingData={app.loadingData}
          refreshing={app.refreshing}
          dataError={app.dataError}
          onRetry={() => void app.loadOwnerData()}
          onRefresh={app.handleRefresh}
          onToggleQueuePause={() => void app.handleToggleQueuePause()}
          onOpenEditShop={() => app.setEditingShop(app.activeShop)}
          onOpenAddService={() => {
            app.setEditingService(null);
            app.setServiceModalVisible(true);
          }}
          onOpenGiveStaffAccount={() => app.setStaffModalVisible(true)}
          onShareReferralCode={() => void app.handleShareActiveReferral()}
        />
      ) : null}

      {app.activeTab === 'queue' ? (
        <QueueScreen
          activeQueueEntries={app.activeQueueEntries}
          appointments={app.appointments}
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

      {app.activeTab === 'staff' ? (
        <StaffScreen
          activeShop={app.activeShop}
          barbers={app.barbers}
          staffList={app.staffList}
          services={app.services}
          staffServices={app.staffServices}
          loadingData={app.loadingData}
          refreshing={app.refreshing}
          dataError={app.dataError}
          onRetry={() => void app.loadOwnerData()}
          onRefresh={app.handleRefresh}
          onOpenGiveStaffAccount={() => app.setStaffModalVisible(true)}
          onToggleBarberActive={b => void app.handleToggleBarberActive(b)}
          onLeaveBarber={app.handleLeaveBarber}
          onSaveBarberSkills={app.handleSaveBarberSkills}
        />
      ) : null}

      {app.activeTab === 'services' ? (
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
        />
      ) : null}

      {app.activeTab === 'profile' ? (
        <ProfileScreen
          ownerEmail={app.ownerUser.email}
          ownerName={app.ownerUser.name}
          ownerProfile={app.ownerProfile}
          shops={app.shops}
          activeShop={app.activeShop}
          scrollToLocationSignal={app.scrollToLocationSignal}
          onSelectShop={app.selectShop}
          onOpenAddShop={() => app.setAddShopVisible(true)}
          onOpenEditShop={shop => app.setEditingShop(shop)}
          onSavePersonalDetails={app.handleSavePersonalDetails}
          onSaveShopLocation={app.handleSaveShopLocation}
          onSignOut={() => void app.handleSignOut()}
        />
      ) : null}

      <View
        pointerEvents="box-none"
        style={[styles.tabBarWrap, { paddingBottom: Math.max(insets.bottom, 10) }]}
      >
        <FloatingTabBar
          tabs={tabsWithBadge}
          activeTab={app.activeTab}
          onSelectTab={app.setActiveTab}
          embedded
        />
      </View>

      <ServiceModal
        visible={app.serviceModalVisible}
        editingService={app.editingService}
        salonType={app.activeShop.salon_type}
        onClose={() => {
          app.setServiceModalVisible(false);
          app.setEditingService(null);
        }}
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
