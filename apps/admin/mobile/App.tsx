import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets
} from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  Barber,
  Profile,
  Shop,
  SupportTicket,
  UserRole,
  adminSetUserRole,
  createIsolatedAuthClient,
  getSupabaseClient
} from '@quickcut/shared';
import { adminTheme } from './src/theme';
import { AdminUser, useAdminData } from './src/hooks/useAdminData';
import { AdminTabKey, FloatingTabBar } from './src/components/FloatingTabBar';
import { AuthScreen } from './src/screens/AuthScreen';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { ShopFilterKey, ShopsScreen } from './src/screens/ShopsScreen';
import {
  AccountsScreen,
  ProvisionedAccountReceipt
} from './src/screens/AccountsScreen';
import { FeesScreen } from './src/screens/FeesScreen';
import { MoreScreen, MoreSubScreenKey } from './src/screens/MoreScreen';
import { StaffScreen } from './src/screens/StaffScreen';
import { AuditScreen } from './src/screens/AuditScreen';
import { TicketsScreen } from './src/screens/TicketsScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';

interface AdminMobileAppProps {
  onBack?: () => void;
}

interface SupabaseErr {
  message?: string;
}

interface RpcIsAdminClient {
  rpc: (
    fn: string
  ) => Promise<{ data: unknown; error: SupabaseErr | null }>;
}

interface TableMutationClient {
  insert: (
    row: Record<string, unknown>
  ) => Promise<{ error: SupabaseErr | null }>;
  upsert: (
    row: Record<string, unknown>
  ) => Promise<{ error: SupabaseErr | null }>;
  update: (values: Record<string, unknown>) => {
    eq: (
      col: string,
      val: string
    ) => Promise<{ error: SupabaseErr | null }>;
  };
}

function AdminMobileAppContent({ onBack }: AdminMobileAppProps) {
  const insets = useSafeAreaInsets();
  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as RpcIsAdminClient;

  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loggingIn, setLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTabKey>('home');
  const [moreSubScreen, setMoreSubScreen] =
    useState<MoreSubScreenKey>('menu');
  const [shopFilter, setShopFilter] = useState<ShopFilterKey>('all');

  const {
    metrics,
    platformSettings,
    setPlatformSettings,
    shops,
    setShops,
    barbers,
    shopStaff,
    referralCounts,
    tickets,
    setTickets,
    accounts,
    setAccounts,
    accountsHasMore,
    loadingAccounts,
    loadingMoreAccounts,
    auditLogs,
    auditHasMore,
    loadingAudit,
    loadingMoreAudit,
    commissionHistory,
    selectedStatementMonth,
    setSelectedStatementMonth,
    feeStatements,
    statementSummary,
    loadingFees,
    feesError,
    loadingCore,
    refreshing,
    dataError,
    loadCoreDashboardData,
    loadAccountsPage,
    loadAuditLogsPage,
    loadFeesData,
    loadShopDetail,
    handleRefreshAll,
    resetAll
  } = useAdminData(adminUser);

  // Server-only admin check (never relies on email string matching)
  const checkServerIsAdmin = async (
    userId: string
  ): Promise<{ authorized: boolean; name: string; role: UserRole }> => {
    const [profileRes, rpcRes] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
      rpcClient.rpc('is_admin')
    ]);

    const profile = profileRes.data as unknown as Profile | null;
    const role = (profile?.role || 'customer') as UserRole;
    const authorized = role === 'admin' || rpcRes.data === true;
    const name = profile?.full_name?.trim() || 'Super Admin';

    return { authorized, name, role };
  };

  // 1. Initial Session Check
  useEffect(() => {
    const verifyInitialSession = async () => {
      try {
        setAuthLoading(true);
        const {
          data: { user }
        } = await supabase.auth.getUser();
        if (user) {
          const check = await checkServerIsAdmin(user.id);
          if (check.authorized) {
            setAdminUser({
              id: user.id,
              email: user.email || '',
              name: check.name,
              role: check.role
            });
          } else {
            await supabase.auth.signOut();
          }
        }
      } catch {
        // Stay on sign-in screen safely
      } finally {
        setAuthLoading(false);
      }
    };

    void verifyInitialSession();
  }, [supabase]);

  // 2. Sign In (Sign-In Only; no public admin sign-up or passcode bypass)
  const handleSignIn = async (email: string, password: string) => {
    setAuthError(null);
    if (!email.trim() || !password.trim()) {
      setAuthError('Please enter admin email and password.');
      return;
    }

    setLoggingIn(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password
      });

      if (error) throw error;
      if (!data.user) {
        throw new Error('Could not complete sign in.');
      }

      const check = await checkServerIsAdmin(data.user.id);
      if (!check.authorized) {
        await supabase.auth.signOut();
        setAuthError('This account is not an administrator');
        return;
      }

      setActiveTab('home');
      setMoreSubScreen('menu');
      setAdminUser({
        id: data.user.id,
        email: data.user.email || '',
        name: check.name,
        role: check.role
      });
    } catch (err: unknown) {
      setAuthError(
        err instanceof Error ? err.message : 'Authentication failed'
      );
    } finally {
      setLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setAdminUser(null);
    resetAll();
    setActiveTab('home');
    setMoreSubScreen('menu');
  };

  // 3. Shop Actions
  const executeApproveShop = async (shop: Shop) => {
    try {
      const shopsTable = supabase.from('shops') as unknown as TableMutationClient;
      const { error } = await shopsTable
        .update({
          status: 'approved',
          updated_at: new Date().toISOString()
        })
        .eq('id', shop.id);

      if (error) throw new Error(error.message || 'Failed to approve shop.');

      const auditTable = supabase.from(
        'audit_logs'
      ) as unknown as TableMutationClient;
      await auditTable.insert({
        user_id: adminUser?.id,
        action: 'SHOP_APPROVED',
        entity_type: 'shops',
        entity_id: shop.id,
        payload: { shop_name: shop.name, status: 'approved' }
      });

      setShops((prev) =>
        prev.map((s) => (s.id === shop.id ? { ...s, status: 'approved' } : s))
      );
      void loadCoreDashboardData();
      Alert.alert(
        'Shop Approved',
        `"${shop.name}" is now live and accepting customer queues.`
      );
    } catch (err: unknown) {
      Alert.alert(
        'Error',
        err instanceof Error ? err.message : 'Failed to approve shop.'
      );
    }
  };

  const handleApproveShop = async (shop: Shop) => {
    const missingCoords = shop.latitude == null || shop.longitude == null;
    Alert.alert(
      missingCoords ? 'Approve Without Map Location?' : 'Approve Shop',
      missingCoords
        ? 'It will not appear on the customer map until the owner sets a location. Approve anyway?'
        : `Approve "${shop.name}" so customers can view and join its queue?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Approve',
          onPress: () => void executeApproveShop(shop)
        }
      ]
    );
  };

  const handleSuspendShop = (shop: Shop) => {
    Alert.alert(
      'Suspend Shop',
      `Are you sure you want to suspend "${shop.name}"? Customer queue access will be halted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Suspend',
          style: 'destructive',
          onPress: async () => {
            try {
              const shopsTable = supabase.from(
                'shops'
              ) as unknown as TableMutationClient;
              const { error } = await shopsTable
                .update({
                  status: 'suspended',
                  updated_at: new Date().toISOString()
                })
                .eq('id', shop.id);

              if (error) {
                throw new Error(error.message || 'Failed to suspend shop.');
              }

              const auditTable = supabase.from(
                'audit_logs'
              ) as unknown as TableMutationClient;
              await auditTable.insert({
                user_id: adminUser?.id,
                action: 'SHOP_SUSPENDED',
                entity_type: 'shops',
                entity_id: shop.id,
                payload: { shop_name: shop.name, status: 'suspended' }
              });

              setShops((prev) =>
                prev.map((s) =>
                  s.id === shop.id ? { ...s, status: 'suspended' } : s
                )
              );
              void loadCoreDashboardData();
              Alert.alert(
                'Shop Suspended',
                `"${shop.name}" has been suspended.`
              );
            } catch (err: unknown) {
              Alert.alert(
                'Error',
                err instanceof Error ? err.message : 'Failed to suspend shop.'
              );
            }
          }
        }
      ]
    );
  };

  const handleToggleEmergencyPause = async (shop: Shop) => {
    const nextState = !shop.is_queue_paused;
    try {
      const shopsTable = supabase.from('shops') as unknown as TableMutationClient;
      const { error } = await shopsTable
        .update({
          is_queue_paused: nextState,
          updated_at: new Date().toISOString()
        })
        .eq('id', shop.id);

      if (error) throw new Error(error.message || 'Failed to toggle queue.');

      setShops((prev) =>
        prev.map((s) =>
          s.id === shop.id ? { ...s, is_queue_paused: nextState } : s
        )
      );
      Alert.alert(
        nextState ? 'Queue Paused' : 'Queue Resumed',
        `Queue for "${shop.name}" is now ${nextState ? 'paused' : 'active'}.`
      );
    } catch (err: unknown) {
      Alert.alert(
        'Error',
        err instanceof Error ? err.message : 'Failed to toggle queue.'
      );
    }
  };

  // 4. Provision New Account & Role Changes
  const handleProvisionAccount = async (values: {
    role: UserRole;
    name: string;
    email: string;
    phone: string | null;
    password: string;
  }): Promise<{
    ok: boolean;
    error?: string;
    receipt?: ProvisionedAccountReceipt;
  }> => {
    try {
      // Isolated auth client keeps current admin session intact
      const isolatedAuth = createIsolatedAuthClient();
      const { data, error } = await isolatedAuth.auth.signUp({
        email: values.email,
        password: values.password,
        options: {
          data: {
            full_name: values.name,
            phone: values.phone,
            role: 'customer'
          }
        }
      });

      if (error) {
        return {
          ok: false,
          error: error.message || 'Could not create auth user.'
        };
      }

      const createdUserId = data.user?.id || data.session?.user?.id;
      if (!createdUserId) {
        return { ok: false, error: 'User ID was not returned after signup.' };
      }

      // Ensure name & phone exist on profile (role defaults to customer cleanly)
      try {
        const profilesTable = supabase.from(
          'profiles'
        ) as unknown as TableMutationClient;
        await profilesTable
          .update({
            full_name: values.name,
            phone: values.phone,
            updated_at: new Date().toISOString()
          })
          .eq('id', createdUserId);
      } catch {
        // Trigger already sets full_name/phone on auth signup
      }

      if (values.role !== 'customer') {
        const roleRes = await adminSetUserRole(createdUserId, values.role);
        if (!roleRes.success) {
          return {
            ok: false,
            error:
              roleRes.message ||
              'Auth account created, but assigning privileged role failed.'
          };
        }
      }

      const auditTable = supabase.from(
        'audit_logs'
      ) as unknown as TableMutationClient;
      await auditTable.insert({
        user_id: adminUser?.id,
        action: 'ACCOUNT_PROVISIONED_BY_ADMIN',
        entity_type: 'profiles',
        entity_id: createdUserId,
        payload: {
          user_name: values.name,
          email: values.email,
          role: values.role
        }
      });

      void loadCoreDashboardData();

      return {
        ok: true,
        receipt: {
          name: values.name,
          email: values.email,
          password: values.password,
          role: values.role
        }
      };
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to create account.'
      };
    }
  };

  const handleChangeUserRole = async (
    profile: Profile,
    newRole: UserRole
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await adminSetUserRole(profile.id, newRole);
    if (!res.success) {
      return {
        ok: false,
        error: res.message || 'Could not update user role.'
      };
    }

    setAccounts((prev) =>
      prev.map((p) => (p.id === profile.id ? { ...p, role: newRole } : p))
    );
    void loadCoreDashboardData();
    return { ok: true };
  };

  // 5. Staff Duty Toggle & Ticket Resolve
  const handleToggleBarberActive = async (barber: Barber) => {
    try {
      const nextActive = !barber.is_active;
      const barbersTable = supabase.from(
        'barbers'
      ) as unknown as TableMutationClient;
      const { error } = await barbersTable
        .update({ is_active: nextActive })
        .eq('id', barber.id);

      if (error) {
        throw new Error(error.message || 'Could not update barber status.');
      }

      Alert.alert(
        'Duty Status Updated',
        `${barber.name} status is now ${nextActive ? 'Serving' : 'On Break'}.`
      );
      await loadCoreDashboardData();
    } catch (err: unknown) {
      Alert.alert(
        'Error',
        err instanceof Error
          ? err.message
          : 'Could not update barber status.'
      );
    }
  };

  const handleResolveTicket = async (ticketId: string) => {
    try {
      const ticketsTable = supabase.from(
        'support_tickets'
      ) as unknown as TableMutationClient;
      const { error } = await ticketsTable
        .update({
          status: 'resolved',
          updated_at: new Date().toISOString()
        })
        .eq('id', ticketId);

      if (error) {
        throw new Error(error.message || 'Failed to resolve ticket.');
      }

      setTickets((prev) =>
        prev.map((t: SupportTicket) =>
          t.id === ticketId ? { ...t, status: 'resolved' } : t
        )
      );
      void loadCoreDashboardData();
      Alert.alert(
        'Ticket Resolved',
        'The support ticket has been marked as resolved.'
      );
    } catch (err: unknown) {
      Alert.alert(
        'Error',
        err instanceof Error ? err.message : 'Could not resolve ticket.'
      );
    }
  };

  // ==========================================
  // RENDER: Loading
  // ==========================================
  if (authLoading) {
    return (
      <View style={styles.centerContainer}>
        <StatusBar style="light" />
        <ActivityIndicator size="large" color={adminTheme.accent} />
        <Text style={styles.loadingText}>Loading QuickCut Admin...</Text>
      </View>
    );
  }

  // ==========================================
  // RENDER: Sign-In Only Auth Screen
  // ==========================================
  if (!adminUser) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <AuthScreen
          loggingIn={loggingIn}
          authError={authError}
          onClearError={() => setAuthError(null)}
          onBack={onBack}
          onSignIn={handleSignIn}
        />
      </SafeAreaView>
    );
  }

  // ==========================================
  // RENDER: 5-Tab Admin Console
  // ==========================================
  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <StatusBar style="light" />

      {/* Slim Header Bar */}
      <View style={styles.topBar}>
        {onBack ? (
          <TouchableOpacity
            style={styles.backAppsBtn}
            onPress={onBack}
            activeOpacity={0.8}
          >
            <Ionicons name="arrow-back" size={16} color={adminTheme.accent} />
          </TouchableOpacity>
        ) : null}

        <View style={styles.topBrandCol}>
          <Text style={styles.topBrand}>QuickCut Admin</Text>
          <Text style={styles.topSub} numberOfLines={1}>
            {adminUser.name} • {adminUser.email}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.topProfileChip}
          onPress={() => {
            setActiveTab('more');
            setMoreSubScreen('profile');
          }}
        >
          <Ionicons name="person-outline" size={15} color={adminTheme.accent} />
        </TouchableOpacity>
      </View>

      {activeTab === 'home' ? (
        <DashboardScreen
          adminName={adminUser.name}
          metrics={metrics}
          platformSettings={platformSettings}
          loading={loadingCore}
          refreshing={refreshing}
          dataError={dataError}
          bottomInset={insets.bottom}
          onRetry={() => void loadCoreDashboardData()}
          onRefresh={handleRefreshAll}
          onOpenPendingShops={() => {
            setShopFilter('pending');
            setActiveTab('shops');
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
          shops={shops}
          filter={shopFilter}
          onChangeFilter={setShopFilter}
          loading={loadingCore}
          refreshing={refreshing}
          dataError={dataError}
          bottomInset={insets.bottom}
          onRetry={() => void loadCoreDashboardData()}
          onRefresh={handleRefreshAll}
          onLoadShopDetail={loadShopDetail}
          onApproveShop={handleApproveShop}
          onSuspendShop={handleSuspendShop}
          onToggleEmergencyPause={handleToggleEmergencyPause}
        />
      ) : null}

      {activeTab === 'accounts' ? (
        <AccountsScreen
          currentAdminId={adminUser.id}
          accounts={accounts}
          hasMore={accountsHasMore}
          loading={loadingAccounts}
          loadingMore={loadingMoreAccounts}
          refreshing={refreshing}
          dataError={dataError}
          barbers={barbers}
          shopStaff={shopStaff}
          shops={shops}
          referralCounts={referralCounts}
          roleCounts={{
            customers: metrics.customersCount,
            owners: metrics.ownersCount,
            staff: metrics.staffCount,
            admins: metrics.adminsCount
          }}
          bottomInset={insets.bottom}
          onLoadPage={loadAccountsPage}
          onProvisionAccount={handleProvisionAccount}
          onChangeRole={handleChangeUserRole}
        />
      ) : null}

      {activeTab === 'fees' ? (
        <FeesScreen
          platformSettings={platformSettings}
          commissionHistory={commissionHistory}
          selectedMonth={selectedStatementMonth}
          onChangeMonth={setSelectedStatementMonth}
          feeStatements={feeStatements}
          statementSummary={statementSummary}
          loading={loadingFees}
          feesError={feesError}
          bottomInset={insets.bottom}
          onRefresh={() => loadFeesData(selectedStatementMonth)}
          onSettingsUpdated={(next) => {
            setPlatformSettings(next);
            void loadCoreDashboardData();
          }}
        />
      ) : null}

      {activeTab === 'more' && moreSubScreen === 'menu' ? (
        <MoreScreen
          adminName={adminUser.name}
          adminEmail={adminUser.email}
          barbersCount={barbers.length}
          openTicketsCount={metrics.openTicketsCount}
          bottomInset={insets.bottom}
          onNavigateSubScreen={setMoreSubScreen}
          onSignOut={() => void handleSignOut()}
        />
      ) : null}

      {activeTab === 'more' && moreSubScreen === 'staff' ? (
        <StaffScreen
          barbers={barbers}
          shopStaff={shopStaff}
          shops={shops}
          referralCounts={referralCounts}
          loading={loadingCore}
          refreshing={refreshing}
          dataError={dataError}
          bottomInset={insets.bottom}
          onBack={() => setMoreSubScreen('menu')}
          onRetry={() => void loadCoreDashboardData()}
          onRefresh={handleRefreshAll}
          onToggleBarberActive={handleToggleBarberActive}
        />
      ) : null}

      {activeTab === 'more' && moreSubScreen === 'audit' ? (
        <AuditScreen
          auditLogs={auditLogs}
          hasMore={auditHasMore}
          loading={loadingAudit}
          loadingMore={loadingMoreAudit}
          dataError={dataError}
          bottomInset={insets.bottom}
          onBack={() => setMoreSubScreen('menu')}
          onLoadPage={loadAuditLogsPage}
        />
      ) : null}

      {activeTab === 'more' && moreSubScreen === 'tickets' ? (
        <TicketsScreen
          tickets={tickets}
          loading={loadingCore}
          refreshing={refreshing}
          dataError={dataError}
          bottomInset={insets.bottom}
          onBack={() => setMoreSubScreen('menu')}
          onRetry={() => void loadCoreDashboardData()}
          onRefresh={handleRefreshAll}
          onResolveTicket={handleResolveTicket}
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
        activeTab={activeTab}
        pendingShopsCount={metrics.shopsPending}
        openTicketsCount={metrics.openTicketsCount}
        bottomInset={insets.bottom}
        onSelectTab={(nextTab) => {
          setActiveTab(nextTab);
          if (nextTab === 'more') {
            setMoreSubScreen('menu');
          }
        }}
      />
    </SafeAreaView>
  );
}

export default function AdminMobileApp({ onBack }: AdminMobileAppProps) {
  return (
    <SafeAreaProvider>
      <AdminMobileAppContent onBack={onBack} />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: adminTheme.background
  },
  centerContainer: {
    flex: 1,
    backgroundColor: adminTheme.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12
  },
  loadingText: {
    fontSize: 14,
    color: adminTheme.textSecondary
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: adminTheme.background,
    borderBottomWidth: 1,
    borderBottomColor: adminTheme.borderSubtle
  },
  backAppsBtn: {
    width: 32,
    height: 32,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.accentSoft,
    borderWidth: 1,
    borderColor: adminTheme.accentBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  topBrandCol: {
    flex: 1,
    minWidth: 0
  },
  topBrand: {
    fontSize: 16,
    fontWeight: '800',
    color: adminTheme.accent
  },
  topSub: {
    fontSize: 11,
    color: adminTheme.textSecondary,
    marginTop: 1
  },
  topProfileChip: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: adminTheme.surface,
    borderWidth: 1,
    borderColor: adminTheme.border,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
