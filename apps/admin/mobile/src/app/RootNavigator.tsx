import React, { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, FloatingTabBar, IconButton, useTheme } from '@quickcut/ui';
import { type SalonType } from '@quickcut/shared';
import { ADMIN_TABS, AdminTabKey, MoreSubScreenKey, ShopFilterKey } from '../constants/admin';
import { useAdminActions } from '../hooks/useAdminActions';
import { useAdminAuth } from '../hooks/useAdminAuth';
import { useAdminData } from '../hooks/useAdminData';
import { AccountsScreen } from '../screens/Accounts/AccountsScreen';
import { AuditScreen } from '../screens/Audit/AuditScreen';
import { AuthScreen } from '../screens/Auth/AuthScreen';
import { DashboardScreen } from '../screens/Dashboard/DashboardScreen';
import { FeesScreen } from '../screens/Fees/FeesScreen';
import { MoreScreen } from '../screens/More/MoreScreen';
import { ServiceCategoriesScreen } from '../screens/More/ServiceCategoriesScreen';
import { ProfileScreen } from '../screens/Profile/ProfileScreen';
import { ShopsScreen } from '../screens/Shops/ShopsScreen';
import { StaffScreen } from '../screens/Staff/StaffScreen';
import { TicketsScreen } from '../screens/Tickets/TicketsScreen';

interface RootNavigatorProps {
  onBack?: () => void;
}

export function RootNavigator({ onBack }: RootNavigatorProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const {
    adminUser,
    authLoading,
    loggingIn,
    authError,
    authSuccess,
    clearAuthError,
    signIn,
    signUp,
    signOut
  } = useAdminAuth();

  const [activeTab, setActiveTab] = useState<AdminTabKey>('home');
  const [moreSubScreen, setMoreSubScreen] = useState<MoreSubScreenKey>('menu');
  const [shopFilter, setShopFilter] = useState<ShopFilterKey>('all');
  const [shopSalonTypeFilter, setShopSalonTypeFilter] = useState<
    'all' | SalonType | 'unclassified'
  >('all');

  const data = useAdminData(adminUser);
  const actions = useAdminActions({
    adminUser,
    setShops: data.setShops,
    setTickets: data.setTickets,
    loadCoreDashboardData: data.loadCoreDashboardData
  });

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!adminUser) {
        if (onBack) {
          onBack();
          return true;
        }
        return false;
      }

      if (activeTab === 'more' && moreSubScreen !== 'menu') {
        setMoreSubScreen('menu');
        return true;
      }

      if (activeTab !== 'home') {
        setActiveTab('home');
        return true;
      }

      if (onBack) {
        onBack();
        return true;
      }

      return false;
    });

    return () => subscription.remove();
  }, [activeTab, adminUser, moreSubScreen, onBack]);

  const handleSignIn = async (email: string, password: string) => {
    const ok = await signIn(email, password);
    if (ok) {
      setActiveTab('home');
      setMoreSubScreen('menu');
    }
  };

  const handleSignUp = async (params: Parameters<typeof signUp>[0]) => {
    const res = await signUp(params);
    if (res.signedIn) {
      setActiveTab('home');
      setMoreSubScreen('menu');
    }
    return res;
  };

  const handleSignOut = async () => {
    await signOut();
    data.resetAll();
    setActiveTab('home');
    setMoreSubScreen('menu');
  };

  if (authLoading) {
    return (
      <View style={[styles.centerContainer, { backgroundColor: theme.colors.background }]}>
        <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
        <ActivityIndicator size="large" color={theme.colors.ink} />
        <AppText variant="body" color="secondary">
          Loading QuickCut Admin...
        </AppText>
      </View>
    );
  }

  if (!adminUser) {
    return (
      <AuthScreen
        loggingIn={loggingIn}
        authError={authError}
        authSuccess={authSuccess}
        onClearError={clearAuthError}
        onBack={onBack}
        onSignIn={handleSignIn}
        onSignUp={handleSignUp}
      />
    );
  }

  const tabsWithBadges = ADMIN_TABS.map(tab => {
    if (tab.key === 'shops') {
      return { ...tab, badge: data.metrics.shopsPending };
    }
    if (tab.key === 'more') {
      return { ...tab, badge: data.metrics.openTicketsCount };
    }
    return tab;
  });

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.colors.background }]}
      edges={['top', 'left', 'right']}
    >
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />

      <View
        style={[
          styles.topBar,
          {
            backgroundColor: theme.colors.surface,
            borderBottomColor: theme.colors.border
          }
        ]}
      >
        {onBack ? (
          <IconButton
            icon="arrow-back"
            variant="subtle"
            onPress={onBack}
            accessibilityLabel="Back to All Apps"
          />
        ) : null}

        <View style={styles.topBrandCol}>
          <AppText variant="subheading" weight="800" color="ink">
            QuickCut Admin
          </AppText>
        </View>

        <IconButton
          icon="notifications-outline"
          variant="surface"
          onPress={() => {
            setActiveTab('more');
            setMoreSubScreen('tickets');
          }}
          accessibilityLabel="Open notifications and support tickets"
        />

        <IconButton
          icon="person-outline"
          variant="surface"
          onPress={() => {
            setActiveTab('more');
            setMoreSubScreen('profile');
          }}
          accessibilityLabel="Open my profile"
        />
      </View>

      {activeTab === 'home' ? (
        <DashboardScreen
          adminName={adminUser.name}
          metrics={data.metrics}
          shops={data.shops}
          mappableAccounts={data.accountMap.mappableAccounts}
          missingLocationCount={data.accountMap.missingLocationCount}
          mapLoading={data.accountMap.loadingMapProfiles}
          isLive={!data.dataError && data.metrics.lastSyncedAt > 0}
          loading={data.loadingCore}
          refreshing={data.refreshing}
          dataError={data.dataError}
          bottomInset={insets.bottom}
          onRetry={() => void data.loadCoreDashboardData()}
          onRefresh={data.handleRefreshAll}
          onOpenPendingShops={() => {
            setShopSalonTypeFilter('all');
            setShopFilter('pending');
            setActiveTab('shops');
          }}
          onOpenShopsByType={salonType => {
            setShopFilter('all');
            setShopSalonTypeFilter(salonType);
            setActiveTab('shops');
          }}
          onOpenAccountsByRole={role => {
            data.accountMap.setRoleFilter(role);
            setActiveTab('accounts');
          }}
          onOpenSupportDesk={() => {
            setActiveTab('more');
            setMoreSubScreen('tickets');
          }}
          onOpenFees={() => setActiveTab('fees')}
        />
      ) : null}

      {activeTab === 'shops' ? (
        <ShopsScreen
          shops={data.shops}
          filter={shopFilter}
          initialSalonTypeFilter={shopSalonTypeFilter}
          onChangeFilter={setShopFilter}
          loading={data.loadingCore}
          refreshing={data.refreshing}
          dataError={data.dataError}
          bottomInset={insets.bottom}
          onRetry={() => void data.loadCoreDashboardData()}
          onRefresh={data.handleRefreshAll}
          onLoadShopDetail={actions.loadShopDetail}
          onApproveShop={actions.handleApproveShop}
          onSuspendShop={actions.handleSuspendShop}
          onToggleEmergencyPause={actions.handleToggleEmergencyPause}
        />
      ) : null}

      {activeTab === 'accounts' ? (
        <AccountsScreen
          currentAdminId={adminUser.id}
          accounts={data.accounts}
          hasMore={data.accountsHasMore}
          loading={data.loadingAccounts}
          loadingMore={data.loadingMoreAccounts}
          refreshing={data.refreshing}
          dataError={data.dataError}
          barbers={data.barbers}
          shopStaff={data.shopStaff}
          shops={data.shops}
          referralCounts={data.referralCounts}
          roleCounts={{
            customers: data.metrics.customersCount,
            owners: data.metrics.ownersCount,
            staff: data.metrics.staffCount,
            admins: data.metrics.adminsCount
          }}
          bottomInset={insets.bottom}
          onLoadPage={data.loadAccountsPage}
          onProvisionAccount={data.provisionAccount}
          onChangeRole={data.changeUserRole}
          accountMap={data.accountMap}
        />
      ) : null}

      {activeTab === 'fees' ? <FeesScreen shops={data.shops} bottomInset={insets.bottom} /> : null}

      {activeTab === 'more' && moreSubScreen === 'menu' ? (
        <MoreScreen
          adminName={adminUser.name}
          adminEmail={adminUser.email}
          barbersCount={data.barbers.length}
          openTicketsCount={data.metrics.openTicketsCount}
          bottomInset={insets.bottom}
          onNavigateSubScreen={setMoreSubScreen}
          onSignOut={() => void handleSignOut()}
        />
      ) : null}

      {activeTab === 'more' && moreSubScreen === 'fees' ? (
        <FeesScreen
          shops={data.shops}
          bottomInset={insets.bottom}
          onBack={() => setMoreSubScreen('menu')}
        />
      ) : null}

      {activeTab === 'more' && moreSubScreen === 'categories' ? (
        <ServiceCategoriesScreen
          bottomInset={insets.bottom}
          onBack={() => setMoreSubScreen('menu')}
        />
      ) : null}

      {activeTab === 'more' && moreSubScreen === 'staff' ? (
        <StaffScreen
          barbers={data.barbers}
          shopStaff={data.shopStaff}
          shops={data.shops}
          referralCounts={data.referralCounts}
          loading={data.loadingCore}
          refreshing={data.refreshing}
          dataError={data.dataError}
          bottomInset={insets.bottom}
          onBack={() => setMoreSubScreen('menu')}
          onRetry={() => void data.loadCoreDashboardData()}
          onRefresh={data.handleRefreshAll}
          onToggleBarberActive={actions.handleToggleBarberActive}
        />
      ) : null}

      {activeTab === 'more' && moreSubScreen === 'audit' ? (
        <AuditScreen
          auditLogs={data.auditLogs}
          hasMore={data.auditHasMore}
          loading={data.loadingAudit}
          loadingMore={data.loadingMoreAudit}
          dataError={data.dataError}
          bottomInset={insets.bottom}
          onBack={() => setMoreSubScreen('menu')}
          onLoadPage={data.loadAuditLogsPage}
        />
      ) : null}

      {activeTab === 'more' && moreSubScreen === 'tickets' ? (
        <TicketsScreen
          tickets={data.tickets}
          loading={data.loadingCore}
          refreshing={data.refreshing}
          dataError={data.dataError}
          bottomInset={insets.bottom}
          onBack={() => setMoreSubScreen('menu')}
          onRetry={() => void data.loadCoreDashboardData()}
          onRefresh={data.handleRefreshAll}
          onResolveTicket={actions.handleResolveTicket}
        />
      ) : null}

      {activeTab === 'more' && moreSubScreen === 'profile' ? (
        <ProfileScreen
          adminUser={adminUser}
          bottomInset={insets.bottom}
          onBack={() => setMoreSubScreen('menu')}
          onSignOut={() => void handleSignOut()}
        />
      ) : null}

      <FloatingTabBar
        tabs={tabsWithBadges}
        activeTab={activeTab}
        compact
        onSelectTab={nextTab => {
          setActiveTab(nextTab);
          if (nextTab === 'more') {
            setMoreSubScreen('menu');
          }
        }}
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1
  },
  topBrandCol: {
    flex: 1,
    minWidth: 0
  }
});
