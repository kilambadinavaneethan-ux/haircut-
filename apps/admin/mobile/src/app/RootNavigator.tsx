import React, { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AppText,
  EmptyState,
  FloatingTabBar,
  type FloatingTabItem,
  IconButton,
  TrimlyLogo,
  useTheme
} from '@quickcut/ui';
import {
  getAdminTabsForRole,
  hasAdminPermission,
  isStaging,
  isTestingAllowed,
  type SalonType
} from '@quickcut/shared';
import { AdminRoleBadge } from '../components/AdminRoleBadge';
import { AdminTabKey, MoreSubScreenKey, ShopFilterKey } from '../constants/admin';
import { useAdminActions } from '../hooks/useAdminActions';
import { useAdminAuth } from '../hooks/useAdminAuth';
import { useAdminData } from '../hooks/useAdminData';
import { AccountsScreen } from '../screens/Accounts/AccountsScreen';
import { AuditScreen } from '../screens/Audit/AuditScreen';
import { AuthScreen } from '../screens/Auth/AuthScreen';
import { DashboardScreen } from '../screens/Dashboard/DashboardScreen';
import { FeesScreen } from '../screens/Fees/FeesScreen';
import { AdminManagementScreen } from '../screens/More/AdminManagementScreen';
import { CustomerAnalyticsScreen } from '../screens/More/CustomerAnalyticsScreen';
import { TrustAndRewardsScreen } from '../screens/More/TrustAndRewardsScreen';
import { WorkforceControlScreen } from '../screens/More/WorkforceControlScreen';
import { SystemHealthScreen } from '../screens/More/SystemHealthScreen';
import { LegalComplianceScreen } from '../screens/More/LegalComplianceScreen';
import { TestingCenterScreen } from '../screens/More/TestingCenterScreen';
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
  const [feesInitialTab, setFeesInitialTab] = useState<
    'overview' | 'settlements' | 'wallets' | 'settings'
  >('overview');
  const [moreSubScreen, setMoreSubScreen] = useState<MoreSubScreenKey>('menu');
  const [shopFilter, setShopFilter] = useState<ShopFilterKey>('all');
  const [shopSalonTypeFilter, setShopSalonTypeFilter] = useState<
    'all' | SalonType | 'unclassified'
  >('all');
  const [accountGenderPreset, setAccountGenderPreset] = useState<{
    gender: 'male' | 'female' | 'unspecified';
    token: number;
  } | null>(null);

  const data = useAdminData(adminUser, activeTab === 'accounts');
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
      <View style={[styles.centerContainer, { backgroundColor: '#381B15' }]}>
        <StatusBar style="light" />
        <TrimlyLogo variant="transparent" size={76} accessibilityLabel="Trimmly Admin" />
        <ActivityIndicator size="small" color="#C9A968" />
        <AppText variant="body" style={{ color: '#FAF8F3' }}>
          Loading Trimmly Admin...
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

  const roleTabs = getAdminTabsForRole(adminUser.adminScope);
  const tabsWithBadges: FloatingTabItem<AdminTabKey>[] = roleTabs.map(tab => {
    if (tab.key === 'shops') {
      return {
        key: tab.key,
        label: tab.label,
        icon: tab.icon as FloatingTabItem<AdminTabKey>['icon'],
        activeIcon: tab.activeIcon as FloatingTabItem<AdminTabKey>['activeIcon'],
        badge: data.metrics.shopsPending
      };
    }
    if (tab.key === 'more' || tab.key === 'tickets') {
      return {
        key: tab.key,
        label: tab.label,
        icon: tab.icon as FloatingTabItem<AdminTabKey>['icon'],
        activeIcon: tab.activeIcon as FloatingTabItem<AdminTabKey>['activeIcon'],
        badge: data.metrics.openTicketsCount
      };
    }
    return {
      key: tab.key,
      label: tab.label,
      icon: tab.icon as FloatingTabItem<AdminTabKey>['icon'],
      activeIcon: tab.activeIcon as FloatingTabItem<AdminTabKey>['activeIcon']
    };
  });

  const canShops = hasAdminPermission(adminUser.adminScope, 'shops.view');
  const canAccounts = hasAdminPermission(adminUser.adminScope, 'accounts.view');
  const canPayments =
    hasAdminPermission(adminUser.adminScope, 'payments.view') ||
    hasAdminPermission(adminUser.adminScope, 'fees.configure');
  const canSupport = hasAdminPermission(adminUser.adminScope, 'support.manage');
  const canAudit = hasAdminPermission(adminUser.adminScope, 'audit.view');
  const canAnalytics = hasAdminPermission(adminUser.adminScope, 'analytics.view');
  const canAdmins = hasAdminPermission(adminUser.adminScope, 'admins.manage');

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
            Trimmly Admin
          </AppText>
          <AdminRoleBadge scope={adminUser.adminScope} compact />
        </View>

        {canSupport ? (
          <IconButton
            icon="notifications-outline"
            variant="surface"
            onPress={() => {
              if (adminUser.adminScope === 'super_admin') {
                setActiveTab('more');
                setMoreSubScreen('tickets');
              } else {
                setActiveTab('tickets');
              }
            }}
            accessibilityLabel="Open notifications and support tickets"
          />
        ) : null}

        {activeTab !== 'profile' && !(activeTab === 'more' && moreSubScreen === 'profile') ? (
          <IconButton
            icon="person-outline"
            variant="surface"
            onPress={() => {
              if (adminUser.adminScope === 'super_admin') {
                setActiveTab('more');
                setMoreSubScreen('profile');
              } else {
                setActiveTab('profile');
              }
            }}
            accessibilityLabel="Open my profile"
          />
        ) : null}
      </View>

      {activeTab === 'home' ? (
        <DashboardScreen
          adminName={adminUser.name}
          adminScope={adminUser.adminScope}
          metrics={data.metrics}
          isLive={!data.dataError && data.metrics.lastSyncedAt > 0}
          loading={data.loadingCore}
          refreshing={data.refreshing}
          dataError={data.dataError}
          bottomInset={insets.bottom}
          pendingLogoApprovalsCount={
            data.shops.filter(s => s.logo_status === 'pending' || Boolean(s.pending_logo_path))
              .length
          }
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
          onOpenAccountsByGender={gender => {
            setAccountGenderPreset({ gender, token: Date.now() });
            setActiveTab('accounts');
          }}
          onOpenSupportDesk={() => {
            setActiveTab('more');
            setMoreSubScreen('tickets');
          }}
          onOpenFees={() => setActiveTab('fees')}
          onOpenCustomerAnalytics={() => {
            setActiveTab('more');
            setMoreSubScreen('customer_analytics');
          }}
          onOpenSystemHealth={() => {
            setActiveTab('more');
            setMoreSubScreen('system_health');
          }}
        />
      ) : null}

      {activeTab === 'shops' ? (
        canShops ? (
          <ShopsScreen
            shops={data.shops}
            ownerMap={data.ownerMap}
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
            onApproveShop={actions.executeApproveShop}
            onSuspendShop={actions.executeSuspendShop}
            onToggleEmergencyPause={actions.handleToggleEmergencyPause}
          />
        ) : (
          <PermissionDeniedView />
        )
      ) : null}

      {activeTab === 'queues' ? (
        hasAdminPermission(adminUser.adminScope, 'queues.manage') ? (
          <StaffScreen
            barbers={data.barbers}
            shopStaff={data.shopStaff}
            shops={data.shops}
            referralCounts={data.referralCounts}
            loading={data.loadingCore}
            refreshing={data.refreshing}
            dataError={data.dataError}
            bottomInset={insets.bottom}
            onRetry={() => void data.loadCoreDashboardData()}
            onRefresh={data.handleRefreshAll}
            onToggleBarberActive={actions.handleToggleBarberActive}
          />
        ) : (
          <PermissionDeniedView />
        )
      ) : null}

      {activeTab === 'accounts' ? (
        canAccounts ? (
          <AccountsScreen
            currentAdminId={adminUser.id}
            currentAdminScope={adminUser.adminScope}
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
            initialGenderPreset={accountGenderPreset}
            bottomInset={insets.bottom}
            onLoadPage={data.loadAccountsPage}
            onProvisionAccount={data.provisionAccount}
            onChangeRole={data.changeUserRole}
            accountMap={data.accountMap}
            onViewWalletDetails={() => {
              setFeesInitialTab('wallets');
              setActiveTab('fees');
            }}
          />
        ) : (
          <PermissionDeniedView />
        )
      ) : null}

      {activeTab === 'fees' || activeTab === 'payments' || activeTab === 'settlements' ? (
        canPayments ? (
          <FeesScreen
            shops={data.shops}
            bottomInset={insets.bottom}
            initialTab={activeTab === 'settlements' ? 'settlements' : feesInitialTab}
            adminScope={adminUser.adminScope}
          />
        ) : (
          <PermissionDeniedView />
        )
      ) : null}

      {activeTab === 'tickets' ? (
        canSupport ? (
          <TicketsScreen
            tickets={data.tickets}
            loading={data.loadingCore}
            refreshing={data.refreshing}
            dataError={data.dataError}
            bottomInset={insets.bottom}
            onRetry={() => void data.loadCoreDashboardData()}
            onRefresh={data.handleRefreshAll}
            onResolveTicket={actions.handleResolveTicket}
          />
        ) : (
          <PermissionDeniedView />
        )
      ) : null}

      {activeTab === 'history' || activeTab === 'activity' ? (
        canAudit ? (
          <AuditScreen
            auditLogs={data.auditLogs}
            hasMore={data.auditHasMore}
            loading={data.loadingAudit}
            loadingMore={data.loadingMoreAudit}
            dataError={data.dataError}
            bottomInset={insets.bottom}
            onLoadPage={data.loadAuditLogsPage}
          />
        ) : (
          <PermissionDeniedView />
        )
      ) : null}

      {activeTab === 'analytics' || activeTab === 'reports' ? (
        canAnalytics || canPayments ? (
          <CustomerAnalyticsScreen
            bottomInset={insets.bottom}
            onBack={() => setActiveTab('home')}
          />
        ) : (
          <PermissionDeniedView />
        )
      ) : null}

      {activeTab === 'profile' ? (
        <ProfileScreen
          adminUser={adminUser}
          bottomInset={insets.bottom}
          onSignOut={() => void handleSignOut()}
        />
      ) : null}

      {activeTab === 'more' && moreSubScreen === 'menu' ? (
        <MoreScreen
          adminName={adminUser.name}
          adminEmail={adminUser.email}
          adminScope={adminUser.adminScope}
          barbersCount={data.barbers.length}
          openTicketsCount={data.metrics.openTicketsCount}
          bottomInset={insets.bottom}
          onNavigateSubScreen={setMoreSubScreen}
          onSignOut={() => void handleSignOut()}
        />
      ) : null}

      {activeTab === 'more' && moreSubScreen === 'admin_management' ? (
        canAdmins ? (
          <AdminManagementScreen
            currentAdminId={adminUser.id}
            currentAdminScope={adminUser.adminScope}
            bottomInset={insets.bottom}
            onBack={() => setMoreSubScreen('menu')}
            onCreateAdmin={() => setActiveTab('accounts')}
            onViewAuditForAdmin={() => setMoreSubScreen('audit')}
          />
        ) : (
          <PermissionDeniedView />
        )
      ) : null}

      {activeTab === 'more' && moreSubScreen === 'customer_analytics' ? (
        <CustomerAnalyticsScreen
          bottomInset={insets.bottom}
          onBack={() => setMoreSubScreen('menu')}
        />
      ) : null}

      {activeTab === 'more' && moreSubScreen === 'trust_rewards' ? (
        <TrustAndRewardsScreen
          adminScope={adminUser.adminScope}
          bottomInset={insets.bottom}
          onBack={() => setMoreSubScreen('menu')}
        />
      ) : null}

      {activeTab === 'more' && moreSubScreen === 'workforce_control' ? (
        hasAdminPermission(adminUser.adminScope, 'workforce.view') ||
        hasAdminPermission(adminUser.adminScope, 'workforce.analytics') ? (
          <WorkforceControlScreen
            adminScope={adminUser.adminScope}
            bottomInset={insets.bottom}
            onBack={() => setMoreSubScreen('menu')}
          />
        ) : (
          <PermissionDeniedView />
        )
      ) : null}

      {activeTab === 'more' && moreSubScreen === 'system_health' ? (
        hasAdminPermission(adminUser.adminScope, 'health.view') ? (
          <SystemHealthScreen
            adminScope={adminUser.adminScope}
            bottomInset={insets.bottom}
            onBack={() => setMoreSubScreen('menu')}
          />
        ) : (
          <PermissionDeniedView />
        )
      ) : null}

      {activeTab === 'more' && moreSubScreen === 'legal_compliance' ? (
        hasAdminPermission(adminUser.adminScope, 'legal.view') ? (
          <LegalComplianceScreen
            adminScope={adminUser.adminScope}
            bottomInset={insets.bottom}
            onBack={() => setMoreSubScreen('menu')}
          />
        ) : (
          <PermissionDeniedView />
        )
      ) : null}

      {activeTab === 'more' &&
      moreSubScreen === 'testing_center' &&
      isStaging() &&
      isTestingAllowed() ? (
        <TestingCenterScreen
          adminScope={adminUser.adminScope}
          bottomInset={insets.bottom}
          onOpenSystemHealth={() => setMoreSubScreen('system_health')}
          onBack={() => setMoreSubScreen('menu')}
        />
      ) : null}

      {activeTab === 'more' && moreSubScreen === 'fees' ? (
        <FeesScreen
          shops={data.shops}
          bottomInset={insets.bottom}
          adminScope={adminUser.adminScope}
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
    minWidth: 0,
    gap: 2
  }
});

function PermissionDeniedView() {
  return (
    <View style={styles.centerContainer}>
      <EmptyState
        icon="lock-closed-outline"
        title="Permission Denied"
        subtitle="Your administrator role does not have access to this section."
      />
    </View>
  );
}
