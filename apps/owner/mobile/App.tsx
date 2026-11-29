import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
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
  QueueEntryWithDetails,
  Service,
  Shop,
  createIsolatedAuthClient,
  formatCommissionNoticeForApp,
  getSupabaseClient
} from '@quickcut/shared';
import { ownerTheme } from './src/theme';
import { OwnerUser, useOwnerData } from './src/hooks/useOwnerData';
import { FloatingTabBar, OwnerTabKey } from './src/components/FloatingTabBar';
import { ShopSwitcher } from './src/components/ShopSwitcher';
import { LatLngPoint, LocationPicker } from './src/components/LocationPicker';
import { ServiceModal } from './src/components/ServiceModal';
import { AddShopModal } from './src/components/AddShopModal';
import { EditShopModal } from './src/components/EditShopModal';
import {
  IssuedStaffCredentials,
  ProvisionableStaffRole,
  StaffAccountModal,
  StaffCredentialsReceiptModal
} from './src/components/StaffAccountModal';
import { AuthScreen, AuthSignUpPayload } from './src/screens/AuthScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { QueueScreen } from './src/screens/QueueScreen';
import { StaffScreen } from './src/screens/StaffScreen';
import { ServicesScreen } from './src/screens/ServicesScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';

interface OwnerMobileAppProps {
  onBack?: () => void;
}

interface SupabaseMutationError {
  message?: string;
  code?: string;
}

interface RpcClient {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: SupabaseMutationError | null }>;
}

interface TableClient<TRow> {
  insert: (
    values: Record<string, unknown> | Record<string, unknown>[]
  ) => {
    select: () => {
      single: () => Promise<{
        data: TRow | null;
        error: SupabaseMutationError | null;
      }>;
    };
  } & Promise<{ data: TRow[] | null; error: SupabaseMutationError | null }>;
  upsert: (
    values: Record<string, unknown>
  ) => Promise<{ error: SupabaseMutationError | null }>;
  update: (values: Record<string, unknown>) => {
    eq: (
      col: string,
      val: string
    ) => {
      eq: (
        col2: string,
        val2: string
      ) => {
        select: () => {
          single: () => Promise<{
            data: TRow | null;
            error: SupabaseMutationError | null;
          }>;
        };
      } & Promise<{ error: SupabaseMutationError | null }>;
      select: () => {
        single: () => Promise<{
          data: TRow | null;
          error: SupabaseMutationError | null;
        }>;
      };
    } & Promise<{ error: SupabaseMutationError | null }>;
  };
  delete: () => {
    eq: (col: string, val: string) => Promise<{
      error: SupabaseMutationError | null;
    }>;
  };
}

function OwnerMobileAppContent({ onBack }: OwnerMobileAppProps) {
  const insets = useSafeAreaInsets();
  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as RpcClient;

  const [ownerUser, setOwnerUser] = useState<OwnerUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loggingIn, setLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<OwnerTabKey>('home');
  const [scrollToLocationSignal, setScrollToLocationSignal] = useState(0);

  // No-shop onboarding state (when logged-in owner has 0 shops)
  const [firstShopName, setFirstShopName] = useState('');
  const [firstShopAddress, setFirstShopAddress] = useState('');
  const [firstShopPhone, setFirstShopPhone] = useState('');
  const [firstShopLocation, setFirstShopLocation] =
    useState<LatLngPoint | null>(null);
  const [showFirstShopLocation, setShowFirstShopLocation] = useState(true);
  const [creatingFirstShop, setCreatingFirstShop] = useState(false);

  // Modals
  const [addShopVisible, setAddShopVisible] = useState(false);
  const [editingShop, setEditingShop] = useState<Shop | null>(null);
  const [serviceModalVisible, setServiceModalVisible] = useState(false);
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [staffModalVisible, setStaffModalVisible] = useState(false);
  const [issuedCredentials, setIssuedCredentials] =
    useState<IssuedStaffCredentials | null>(null);

  const {
    ownerProfile,
    setOwnerProfile,
    shops,
    setShops,
    activeShop,
    selectShop,
    setActiveShopId,
    services,
    setServices,
    activeQueueEntries,
    completedEntries30d,
    barbers,
    setBarbers,
    staffList,
    platformSettings,
    commissionThisMonth,
    loadingData,
    refreshing,
    dataError,
    isLive,
    loadOwnerData,
    handleRefresh,
    resetAllData
  } = useOwnerData(ownerUser);

  // 1. Initial Session Check
  useEffect(() => {
    const checkSession = async () => {
      try {
        setAuthLoading(true);
        const {
          data: { user }
        } = await supabase.auth.getUser();
        if (user) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .maybeSingle();

          const typedProfile = profile as unknown as Profile | null;
          const role = typedProfile?.role;
          const name =
            typedProfile?.full_name ||
            user.email?.split('@')[0] ||
            'Shop Owner';

          if (role === 'owner' || user.email?.includes('owner')) {
            setOwnerUser({ id: user.id, email: user.email || '', name });
          }
        }
      } catch {
        // Offline startup fallback stays safely on sign-in screen
      } finally {
        setAuthLoading(false);
      }
    };

    void checkSession();
  }, [supabase]);

  // 2. Auth Handlers (Sign In & Sign Up with Shop Creation)
  const handleSignIn = async (email: string, password: string) => {
    if (!email.trim() || !password.trim()) {
      setAuthError('Please fill in both email and password.');
      return;
    }

    setLoggingIn(true);
    setAuthError(null);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password
      });

      if (error) throw error;
      if (data.user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', data.user.id)
          .maybeSingle();

        const typedProfile = profile as unknown as Profile | null;
        const name = typedProfile?.full_name || 'Shop Owner';
        setActiveTab('home');
        setOwnerUser({ id: data.user.id, email: data.user.email || '', name });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Authentication failed';
      setAuthError(msg);
    } finally {
      setLoggingIn(false);
    }
  };

  const handleSignUp = async (payload: AuthSignUpPayload) => {
    if (!payload.email.trim() || !payload.password.trim()) {
      setAuthError('Please fill in both email and password.');
      return;
    }
    if (!payload.fullName.trim()) {
      setAuthError('Please enter your full name.');
      return;
    }
    if (!payload.shopName.trim()) {
      setAuthError('Please enter your barbershop name.');
      return;
    }
    if (!payload.shopAddress.trim()) {
      setAuthError('Please enter your barbershop address.');
      return;
    }
    if (payload.password.length < 6) {
      setAuthError('Password must be at least 6 characters.');
      return;
    }

    setLoggingIn(true);
    setAuthError(null);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: payload.email.trim(),
        password: payload.password,
        options: {
          data: {
            full_name: payload.fullName.trim(),
            phone: payload.phone.trim() || null,
            role: 'owner'
          }
        }
      });

      if (error) throw error;

      const userId = data.user?.id || data.session?.user?.id;
      if (!userId) {
        throw new Error('Registration failed. Please try again.');
      }

      const profilesTable = supabase.from(
        'profiles'
      ) as unknown as TableClient<Profile>;
      await profilesTable.upsert({
        id: userId,
        role: 'owner',
        full_name: payload.fullName.trim(),
        phone: payload.phone.trim() || null,
        updated_at: new Date().toISOString()
      });

      const shopsTable = supabase.from('shops') as unknown as TableClient<Shop>;
      const { data: createdShop, error: shopErr } = await shopsTable
        .insert({
          owner_id: userId,
          name: payload.shopName.trim(),
          address: payload.shopAddress.trim(),
          phone: payload.shopPhone.trim() || payload.phone.trim() || null,
          latitude: payload.location?.latitude ?? null,
          longitude: payload.location?.longitude ?? null,
          status: 'pending',
          is_queue_paused: false,
          opening_time: payload.openingTime || '09:00:00',
          closing_time: payload.closingTime || '21:00:00'
        })
        .select()
        .single();

      if (shopErr) throw new Error(shopErr.message || 'Could not create shop.');

      if (createdShop?.id) {
        try {
          const servicesTable = supabase.from(
            'services'
          ) as unknown as TableClient<Service>;
          await servicesTable.insert([
            {
              shop_id: createdShop.id,
              name: 'Classic Haircut',
              price: 250,
              avg_minutes: 25,
              is_active: true
            },
            {
              shop_id: createdShop.id,
              name: 'Beard Trim & Shape',
              price: 150,
              avg_minutes: 15,
              is_active: true
            },
            {
              shop_id: createdShop.id,
              name: 'Hair & Beard Combo',
              price: 350,
              avg_minutes: 35,
              is_active: true
            }
          ]);
        } catch {
          // Non-critical if starter service seed fails
        }
      }

      const { data: signInRes } = await supabase.auth.signInWithPassword({
        email: payload.email.trim(),
        password: payload.password
      });

      const activeUserId = signInRes?.user?.id || userId;
      setActiveTab('home');
      setOwnerUser({
        id: activeUserId,
        email: payload.email.trim(),
        name: payload.fullName.trim()
      });

      if (createdShop) {
        setShops([createdShop]);
        setActiveShopId(createdShop.id);
      }

      Alert.alert(
        'Account & Shop Created!',
        `Welcome, ${payload.fullName.trim()}! Your shop "${payload.shopName.trim()}" has been registered and submitted for admin approval.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Registration failed';
      setAuthError(msg);
    } finally {
      setLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setOwnerUser(null);
    resetAllData();
    setActiveTab('home');
  };

  // 3. Shop Creation & Shop Details Updates
  const createAdditionalShop = async (values: {
    name: string;
    address: string;
    phone: string | null;
    latitude: number | null;
    longitude: number | null;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!ownerUser) {
      return { ok: false, error: 'Not signed in.' };
    }

    try {
      const shopsTable = supabase.from('shops') as unknown as TableClient<Shop>;
      const { data, error } = await shopsTable
        .insert({
          owner_id: ownerUser.id,
          name: values.name,
          address: values.address,
          phone: values.phone,
          latitude: values.latitude,
          longitude: values.longitude,
          status: 'pending',
          is_queue_paused: false,
          opening_time: '09:00:00',
          closing_time: '21:00:00'
        })
        .select()
        .single();

      if (error || !data) {
        return {
          ok: false,
          error: error?.message || 'Failed to register shop.'
        };
      }

      const servicesTable = supabase.from(
        'services'
      ) as unknown as TableClient<Service>;
      await servicesTable.insert([
        {
          shop_id: data.id,
          name: 'Classic Haircut',
          price: 250,
          avg_minutes: 25,
          is_active: true
        },
        {
          shop_id: data.id,
          name: 'Beard Trim & Shape',
          price: 150,
          avg_minutes: 15,
          is_active: true
        }
      ]);

      setShops((prev) => [data, ...prev]);
      selectShop(data.id);
      setAddShopVisible(false);
      Alert.alert(
        'Shop Submitted',
        `"${values.name}" has been submitted for admin approval!`
      );
      return { ok: true };
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to register shop.'
      };
    }
  };

  const handleToggleQueuePause = async () => {
    if (!activeShop) return;
    const nextState = !activeShop.is_queue_paused;
    try {
      const shopsTable = supabase.from('shops') as unknown as TableClient<Shop>;
      const { error } = await shopsTable
        .update({
          is_queue_paused: nextState,
          updated_at: new Date().toISOString()
        })
        .eq('id', activeShop.id);

      if (error) throw new Error(error.message || 'Failed to toggle queue.');

      setShops((prev) =>
        prev.map((s) =>
          s.id === activeShop.id ? { ...s, is_queue_paused: nextState } : s
        )
      );
      Alert.alert(
        nextState ? 'Queue Paused' : 'Queue Resumed',
        `Live customer queue for "${activeShop.name}" is now ${nextState ? 'paused' : 'open'}.`
      );
    } catch (err: unknown) {
      Alert.alert(
        'Error',
        err instanceof Error ? err.message : 'Failed to toggle queue.'
      );
    }
  };

  const handleSaveShopDetails = async (values: {
    name: string;
    address: string;
    phone: string | null;
    opening_time: string;
    closing_time: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!editingShop || !ownerUser) {
      return { ok: false, error: 'No shop selected.' };
    }
    try {
      const shopsTable = supabase.from('shops') as unknown as TableClient<Shop>;
      const { data, error } = await shopsTable
        .update({
          name: values.name,
          address: values.address,
          phone: values.phone,
          opening_time: values.opening_time,
          closing_time: values.closing_time,
          updated_at: new Date().toISOString()
        })
        .eq('id', editingShop.id)
        .eq('owner_id', ownerUser.id)
        .select()
        .single();

      if (error || !data) {
        return {
          ok: false,
          error: error?.message || 'Could not update shop details.'
        };
      }

      setShops((prev) => prev.map((s) => (s.id === data.id ? data : s)));
      setEditingShop(null);
      return { ok: true };
    } catch (err: unknown) {
      return {
        ok: false,
        error:
          err instanceof Error ? err.message : 'Could not update shop details.'
      };
    }
  };

  const handleSaveShopLocation = async (
    shopId: string,
    coords: LatLngPoint
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!ownerUser) return { ok: false, error: 'Not signed in.' };
    try {
      const shopsTable = supabase.from('shops') as unknown as TableClient<Shop>;
      const { data, error } = await shopsTable
        .update({
          latitude: coords.latitude,
          longitude: coords.longitude,
          updated_at: new Date().toISOString()
        })
        .eq('id', shopId)
        .eq('owner_id', ownerUser.id)
        .select()
        .single();

      if (error || !data) {
        return {
          ok: false,
          error: error?.message || 'Could not save shop location.'
        };
      }

      setShops((prev) => prev.map((s) => (s.id === data.id ? data : s)));
      return { ok: true };
    } catch (err: unknown) {
      return {
        ok: false,
        error:
          err instanceof Error ? err.message : 'Could not save shop location.'
      };
    }
  };

  // 4. Personal Profile Save (ONLY full_name & phone on owner's own profiles row)
  const handleSavePersonalDetails = async (updates: {
    full_name: string;
    phone: string | null;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!ownerUser) return { ok: false, error: 'Not signed in.' };
    try {
      const profilesTable = supabase.from(
        'profiles'
      ) as unknown as TableClient<Profile>;
      const { data, error } = await profilesTable
        .update({
          full_name: updates.full_name,
          phone: updates.phone,
          updated_at: new Date().toISOString()
        })
        .eq('id', ownerUser.id)
        .select()
        .single();

      if (error || !data) {
        return {
          ok: false,
          error: error?.message || 'Could not save personal details.'
        };
      }

      setOwnerProfile(data);
      setOwnerUser((prev) =>
        prev ? { ...prev, name: data.full_name || updates.full_name } : prev
      );
      return { ok: true };
    } catch (err: unknown) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Could not save personal details.'
      };
    }
  };

  // 5. Queue Actions (exact existing RPCs & fallbacks preserved)
  const handleOwnerVerifyCheckIn = async (entry: QueueEntryWithDetails) => {
    try {
      const token = entry.qr_code_token || 'DIRECT_OWNER_VERIFIED';
      const { error: rpcErr } = await rpcClient.rpc('verify_qr_checkin', {
        p_entry_id: entry.id,
        p_qr_token: token
      });

      if (rpcErr) {
        const qeTable = supabase.from(
          'queue_entries'
        ) as unknown as TableClient<QueueEntryWithDetails>;
        const { error } = await qeTable
          .update({ checked_in_at: new Date().toISOString() })
          .eq('id', entry.id);
        if (error) throw new Error(error.message || 'Verification failed.');
      }

      Alert.alert(
        'Arrival Verified',
        `Customer #${entry.queue_number} (${
          entry.customer?.full_name || entry.guest_name || 'Customer'
        }) arrival has been verified in-store!`
      );
      await loadOwnerData();
    } catch (err: unknown) {
      Alert.alert(
        'Verification Error',
        err instanceof Error
          ? err.message
          : 'Could not verify customer arrival.'
      );
    }
  };

  const handleOwnerStartService = async (entry: QueueEntryWithDetails) => {
    try {
      const { error: rpcErr } = await rpcClient.rpc('start_service_atomic', {
        p_entry_id: entry.id,
        p_barber_id: entry.barber_id || null
      });

      if (rpcErr) {
        const qeTable = supabase.from(
          'queue_entries'
        ) as unknown as TableClient<QueueEntryWithDetails>;
        const { error } = await qeTable
          .update({
            status: 'in_service',
            called_at: new Date().toISOString()
          })
          .eq('id', entry.id);
        if (error) throw new Error(error.message || 'Could not start service.');
      }

      Alert.alert(
        'Service Started',
        `Customer #${entry.queue_number} (${
          entry.customer?.full_name || entry.guest_name || 'Customer'
        }) is now seated in the chair!`
      );
      await loadOwnerData();
    } catch (err: unknown) {
      Alert.alert(
        'Error',
        err instanceof Error ? err.message : 'Could not start service.'
      );
    }
  };

  const handleOwnerCompleteService = async (entry: QueueEntryWithDetails) => {
    try {
      const { error: rpcErr } = await rpcClient.rpc(
        'complete_service_atomic',
        {
          p_entry_id: entry.id
        }
      );

      if (rpcErr) {
        const qeTable = supabase.from(
          'queue_entries'
        ) as unknown as TableClient<QueueEntryWithDetails>;
        const { error } = await qeTable
          .update({
            status: 'completed',
            completed_at: new Date().toISOString()
          })
          .eq('id', entry.id);
        if (error) {
          throw new Error(error.message || 'Could not complete service.');
        }
      }

      Alert.alert(
        'Service Completed',
        platformSettings.commission_value > 0
          ? `Haircut for #${entry.queue_number} completed. ${formatCommissionNoticeForApp(
              platformSettings
            )}`
          : `Haircut for #${entry.queue_number} completed. Revenue added (Rs 0 platform fee).`
      );
      await loadOwnerData();
    } catch (err: unknown) {
      Alert.alert(
        'Error',
        err instanceof Error ? err.message : 'Could not complete service.'
      );
    }
  };

  const handleOwnerCancelTicket = (entry: QueueEntryWithDetails) => {
    Alert.alert(
      'Cancel Ticket',
      `Cancel ticket #${entry.queue_number} (${
        entry.customer?.full_name || entry.guest_name || 'Customer'
      })?`,
      [
        { text: 'Back', style: 'cancel' },
        {
          text: 'Cancel Ticket',
          style: 'destructive',
          onPress: async () => {
            try {
              const qeTable = supabase.from(
                'queue_entries'
              ) as unknown as TableClient<QueueEntryWithDetails>;
              const { error } = await qeTable
                .update({ status: 'cancelled' })
                .eq('id', entry.id);
              if (error) {
                throw new Error(error.message || 'Could not cancel ticket.');
              }
              await loadOwnerData();
            } catch (err: unknown) {
              Alert.alert(
                'Error',
                err instanceof Error ? err.message : 'Could not cancel ticket.'
              );
            }
          }
        }
      ]
    );
  };

  // 6. Staff Account Provisioning & Roster Actions
  const handleCreateStaffAccount = async (values: {
    name: string;
    email: string;
    password: string;
    phone: string | null;
    role: ProvisionableStaffRole;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!activeShop) {
      return { ok: false, error: 'Please register or select a shop first.' };
    }

    try {
      // Step 1: Isolated signup (keeps owner logged in)
      const isolatedAuth = createIsolatedAuthClient();
      const { data: authData, error: authErr } =
        await isolatedAuth.auth.signUp({
          email: values.email,
          password: values.password,
          options: {
            data: {
              full_name: values.name,
              role: 'staff',
              phone: values.phone
            }
          }
        });

      if (authErr) {
        return {
          ok: false,
          error: authErr.message || 'Could not create auth account.'
        };
      }

      const staffUserId = authData.user?.id || authData.session?.user?.id;
      if (!staffUserId) {
        return {
          ok: false,
          error: 'Staff user ID could not be generated. Please try again.'
        };
      }

      // Step 2: Best-effort profile upsert (DB rules protect profiles.role; ignore expected rejection)
      try {
        const profilesTable = supabase.from(
          'profiles'
        ) as unknown as TableClient<Profile>;
        await profilesTable.upsert({
          id: staffUserId,
          role: 'staff',
          full_name: values.name,
          phone: values.phone,
          avatar_url: null,
          updated_at: new Date().toISOString()
        });
      } catch {
        // Expected when protected role trigger blocks client role changes
      }

      // Step 3: Link staff to shop (must check error)
      const shopStaffTable = supabase.from(
        'shop_staff'
      ) as unknown as TableClient<Record<string, unknown>>;
      const { error: staffErr } = await shopStaffTable.upsert({
        shop_id: activeShop.id,
        user_id: staffUserId,
        role: values.role
      });
      if (staffErr) {
        return {
          ok: false,
          error:
            staffErr.message || 'Failed to assign staff membership to shop.'
        };
      }

      // Step 4: Create barber chair (must check error)
      const barbersTable = supabase.from(
        'barbers'
      ) as unknown as TableClient<Barber>;
      const { error: barberErr } = await barbersTable.insert({
        shop_id: activeShop.id,
        user_id: staffUserId,
        name: values.name,
        is_active: true
      });
      if (barberErr) {
        return {
          ok: false,
          error: barberErr.message || 'Failed to add barber chair to roster.'
        };
      }

      // Step 5: Audit log (must check error)
      if (ownerUser) {
        const auditTable = supabase.from(
          'audit_logs'
        ) as unknown as TableClient<Record<string, unknown>>;
        const { error: auditErr } = await auditTable.insert({
          user_id: ownerUser.id,
          action: 'STAFF_ACCOUNT_PROVISIONED_BY_OWNER',
          entity_type: 'shop_staff',
          entity_id: staffUserId,
          payload: {
            shop_id: activeShop.id,
            shop_name: activeShop.name,
            staff_name: values.name,
            staff_email: values.email,
            role: values.role
          }
        });
        if (auditErr) {
          return {
            ok: false,
            error:
              auditErr.message ||
              'Staff linked, but writing the audit log failed.'
          };
        }
      }

      setStaffModalVisible(false);
      setIssuedCredentials({
        name: values.name,
        email: values.email,
        password: values.password,
        role: values.role,
        shopName: activeShop.name
      });
      await loadOwnerData();
      return { ok: true };
    } catch (err: unknown) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Failed to create staff account.'
      };
    }
  };

  const handleToggleBarberActive = async (barber: Barber) => {
    try {
      const nextStatus = !barber.is_active;
      const barbersTable = supabase.from(
        'barbers'
      ) as unknown as TableClient<Barber>;
      const { error } = await barbersTable
        .update({ is_active: nextStatus })
        .eq('id', barber.id);

      if (error) {
        throw new Error(error.message || 'Could not update barber status.');
      }
      setBarbers((prev) =>
        prev.map((b) =>
          b.id === barber.id ? { ...b, is_active: nextStatus } : b
        )
      );
    } catch (err: unknown) {
      Alert.alert(
        'Error',
        err instanceof Error
          ? err.message
          : 'Could not update barber status.'
      );
    }
  };

  const handleDeleteBarber = (barberId: string, name: string) => {
    Alert.alert('Remove Barber', `Remove "${name}" from your shop roster?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            const barbersTable = supabase.from(
              'barbers'
            ) as unknown as TableClient<Barber>;
            const { error } = await barbersTable.delete().eq('id', barberId);
            if (error) {
              throw new Error(error.message || 'Could not remove barber.');
            }
            setBarbers((prev) => prev.filter((b) => b.id !== barberId));
            Alert.alert(
              'Removed',
              `Barber "${name}" has been removed from this shop.`
            );
          } catch (err: unknown) {
            Alert.alert(
              'Error',
              err instanceof Error ? err.message : 'Could not remove barber.'
            );
          }
        }
      }
    ]);
  };

  // 7. Service Add / Edit / Toggle / Delete
  const handleSaveService = async (values: {
    name: string;
    price: number;
    avg_minutes: number;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!activeShop) return { ok: false, error: 'No shop selected.' };

    const servicesTable = supabase.from(
      'services'
    ) as unknown as TableClient<Service>;

    try {
      if (editingService) {
        const { data, error } = await servicesTable
          .update({
            name: values.name,
            price: values.price,
            avg_minutes: values.avg_minutes
          })
          .eq('id', editingService.id)
          .eq('shop_id', activeShop.id)
          .select()
          .single();

        if (error || !data) {
          return {
            ok: false,
            error: error?.message || 'Could not update service.'
          };
        }

        setServices((prev) => prev.map((s) => (s.id === data.id ? data : s)));
        setServiceModalVisible(false);
        setEditingService(null);
        return { ok: true };
      }

      const { data, error } = await servicesTable
        .insert({
          shop_id: activeShop.id,
          name: values.name,
          price: values.price,
          avg_minutes: values.avg_minutes,
          is_active: true
        })
        .select()
        .single();

      if (error || !data) {
        return {
          ok: false,
          error: error?.message || 'Could not add service.'
        };
      }

      setServices((prev) => [...prev, data]);
      setServiceModalVisible(false);
      setEditingService(null);
      Alert.alert(
        'Service Added',
        `"${values.name}" is now available in your shop.`
      );
      return { ok: true };
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not save service.'
      };
    }
  };

  const handleToggleServiceActive = async (service: Service) => {
    try {
      const nextActive = !service.is_active;
      const servicesTable = supabase.from(
        'services'
      ) as unknown as TableClient<Service>;
      const { error } = await servicesTable
        .update({ is_active: nextActive })
        .eq('id', service.id);

      if (error) {
        throw new Error(error.message || 'Could not update service status.');
      }

      setServices((prev) =>
        prev.map((s) =>
          s.id === service.id ? { ...s, is_active: nextActive } : s
        )
      );
    } catch (err: unknown) {
      Alert.alert(
        'Error',
        err instanceof Error
          ? err.message
          : 'Could not update service status.'
      );
    }
  };

  const handleDeleteService = (service: Service) => {
    Alert.alert(
      'Delete Service',
      `Delete "${service.name}" from your shop menu?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const servicesTable = supabase.from(
                'services'
              ) as unknown as TableClient<Service>;
              const { error } = await servicesTable.delete().eq('id', service.id);

              if (error) {
                const msg = (error.message || '').toLowerCase();
                const isReferenced =
                  error.code === '23503' ||
                  msg.includes('foreign key') ||
                  msg.includes('referenced') ||
                  msg.includes('queue_entries');

                if (isReferenced) {
                  Alert.alert(
                    'Service Has History',
                    'This service is linked to past queue tickets and cannot be deleted. You can deactivate it instead so customers no longer see it.',
                    [
                      { text: 'OK', style: 'cancel' },
                      service.is_active
                        ? {
                            text: 'Deactivate',
                            onPress: () =>
                              void handleToggleServiceActive(service)
                          }
                        : { text: 'Already Inactive', style: 'cancel' }
                    ]
                  );
                  return;
                }

                throw new Error(error.message || 'Could not delete service.');
              }

              setServices((prev) => prev.filter((s) => s.id !== service.id));
            } catch (err: unknown) {
              Alert.alert(
                'Error',
                err instanceof Error ? err.message : 'Could not delete service.'
              );
            }
          }
        }
      ]
    );
  };

  const handleShareActiveReferral = async () => {
    if (!activeShop) return;
    const code =
      activeShop.referral_code ||
      ownerProfile?.referral_code ||
      `${activeShop.name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}2026`;
    try {
      await Share.share({
        message: `Join ${activeShop.name} on QuickCut! Use shop referral code ${code} during sign-up.`
      });
    } catch {
      Alert.alert('Share Failed', 'Could not open share dialog.');
    }
  };

  const waitingBadgeCount = useMemo(
    () => activeQueueEntries.filter((q) => q.status === 'waiting').length,
    [activeQueueEntries]
  );

  // ==========================================
  // RENDER: Loading
  // ==========================================
  if (authLoading) {
    return (
      <View style={styles.centerContainer}>
        <StatusBar style="light" />
        <ActivityIndicator size="large" color={ownerTheme.accent} />
        <Text style={styles.loadingText}>Loading QuickCut Owner App...</Text>
      </View>
    );
  }

  // ==========================================
  // RENDER: Auth Screen
  // ==========================================
  if (!ownerUser) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <AuthScreen
          loggingIn={loggingIn}
          authError={authError}
          onClearError={() => setAuthError(null)}
          onBack={onBack}
          onSignIn={handleSignIn}
          onSignUp={handleSignUp}
        />
      </SafeAreaView>
    );
  }

  // ==========================================
  // RENDER: Owner With Zero Shops Yet
  // ==========================================
  if (shops.length === 0 || !activeShop) {
    const handleCreateFirst = async () => {
      if (!firstShopName.trim() || !firstShopAddress.trim()) {
        Alert.alert(
          'Required Fields',
          'Please provide both shop name and address.'
        );
        return;
      }
      setCreatingFirstShop(true);
      const res = await createAdditionalShop({
        name: firstShopName.trim(),
        address: firstShopAddress.trim(),
        phone: firstShopPhone.trim() || null,
        latitude:
          showFirstShopLocation && firstShopLocation
            ? firstShopLocation.latitude
            : null,
        longitude:
          showFirstShopLocation && firstShopLocation
            ? firstShopLocation.longitude
            : null
      });
      setCreatingFirstShop(false);
      if (!res.ok) {
        Alert.alert('Error', res.error || 'Could not register shop.');
      }
    };

    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <View style={styles.noShopBar}>
          {onBack ? (
            <TouchableOpacity style={styles.noShopBackBtn} onPress={onBack}>
              <Ionicons
                name="arrow-back"
                size={16}
                color={ownerTheme.accent}
              />
              <Text style={styles.noShopBackText}>Apps</Text>
            </TouchableOpacity>
          ) : null}
          <Text style={styles.noShopBrand}>QuickCut Owner</Text>
          <TouchableOpacity
            style={styles.noShopSignOut}
            onPress={handleSignOut}
          >
            <Text style={styles.noShopSignOutText}>Sign Out</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={styles.noShopScroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.noShopCard}>
            <View style={styles.noShopIcon}>
              <Ionicons
                name="storefront-outline"
                size={28}
                color={ownerTheme.accent}
              />
            </View>
            <Text style={styles.noShopTitle}>Welcome, {ownerUser.name}!</Text>
            <Text style={styles.noShopSubtitle}>
              Register your barbershop below to open your live queue, staff roster, and analytics.
            </Text>

            <Text style={styles.noShopLabel}>BARBERSHOP NAME *</Text>
            <TextInput
              style={styles.noShopInput}
              placeholder="e.g. Royal Cuts Lounge"
              placeholderTextColor={ownerTheme.textMuted}
              value={firstShopName}
              onChangeText={setFirstShopName}
            />

            <Text style={styles.noShopLabel}>SHOP ADDRESS *</Text>
            <TextInput
              style={styles.noShopInput}
              placeholder="e.g. 15 CMH Road, Bengaluru"
              placeholderTextColor={ownerTheme.textMuted}
              value={firstShopAddress}
              onChangeText={setFirstShopAddress}
            />

            <Text style={styles.noShopLabel}>SHOP PHONE (OPTIONAL)</Text>
            <TextInput
              style={styles.noShopInput}
              placeholder="+91 98765 43210"
              placeholderTextColor={ownerTheme.textMuted}
              value={firstShopPhone}
              onChangeText={setFirstShopPhone}
              keyboardType="phone-pad"
            />

            <View style={styles.firstLocHeader}>
              <Text style={styles.noShopLabel}>SHOP MAP PIN (OPTIONAL)</Text>
              {!showFirstShopLocation ? (
                <TouchableOpacity
                  onPress={() => setShowFirstShopLocation(true)}
                >
                  <Text style={styles.reopenLocLink}>Set on map</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {showFirstShopLocation ? (
              <View style={styles.firstLocWrap}>
                <LocationPicker
                  value={firstShopLocation}
                  onChange={setFirstShopLocation}
                  allowSkip
                  onSkip={() => {
                    setFirstShopLocation(null);
                    setShowFirstShopLocation(false);
                  }}
                  mapHeight={170}
                />
              </View>
            ) : null}

            <TouchableOpacity
              style={[
                styles.noShopSubmitBtn,
                creatingFirstShop && styles.btnDisabled
              ]}
              onPress={handleCreateFirst}
              disabled={creatingFirstShop}
            >
              {creatingFirstShop ? (
                <ActivityIndicator
                  size="small"
                  color={ownerTheme.accentText}
                />
              ) : (
                <Text style={styles.noShopSubmitText}>
                  Register My Barbershop
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ==========================================
  // RENDER: 5-Tab Owner App
  // ==========================================
  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <StatusBar style="light" />

      <ShopSwitcher
        shops={shops}
        activeShop={activeShop}
        onSelectShop={selectShop}
        onOpenAddShop={() => setAddShopVisible(true)}
        onPressSetLocation={() => {
          setActiveTab('profile');
          setScrollToLocationSignal((n) => n + 1);
        }}
        onBack={onBack}
      />

      {activeTab === 'home' ? (
        <HomeScreen
          ownerName={ownerProfile?.full_name || ownerUser.name}
          activeShop={activeShop}
          activeQueueEntries={activeQueueEntries}
          completedEntries30d={completedEntries30d}
          barbers={barbers}
          platformSettings={platformSettings}
          commissionThisMonth={commissionThisMonth}
          loadingData={loadingData}
          refreshing={refreshing}
          dataError={dataError}
          bottomInset={insets.bottom}
          onRetry={() => void loadOwnerData()}
          onRefresh={handleRefresh}
          onToggleQueuePause={() => void handleToggleQueuePause()}
          onOpenAddService={() => {
            setEditingService(null);
            setServiceModalVisible(true);
          }}
          onOpenGiveStaffAccount={() => setStaffModalVisible(true)}
          onShareReferralCode={() => void handleShareActiveReferral()}
        />
      ) : null}

      {activeTab === 'queue' ? (
        <QueueScreen
          activeQueueEntries={activeQueueEntries}
          loadingData={loadingData}
          refreshing={refreshing}
          isLive={isLive}
          dataError={dataError}
          bottomInset={insets.bottom}
          onRetry={() => void loadOwnerData()}
          onRefresh={handleRefresh}
          onVerifyCheckIn={(e) => void handleOwnerVerifyCheckIn(e)}
          onStartService={(e) => void handleOwnerStartService(e)}
          onCompleteService={(e) => void handleOwnerCompleteService(e)}
          onCancelTicket={handleOwnerCancelTicket}
        />
      ) : null}

      {activeTab === 'staff' ? (
        <StaffScreen
          activeShop={activeShop}
          barbers={barbers}
          staffList={staffList}
          loadingData={loadingData}
          refreshing={refreshing}
          dataError={dataError}
          bottomInset={insets.bottom}
          onRetry={() => void loadOwnerData()}
          onRefresh={handleRefresh}
          onOpenGiveStaffAccount={() => setStaffModalVisible(true)}
          onToggleBarberActive={(b) => void handleToggleBarberActive(b)}
          onDeleteBarber={handleDeleteBarber}
        />
      ) : null}

      {activeTab === 'services' ? (
        <ServicesScreen
          services={services}
          loadingData={loadingData}
          refreshing={refreshing}
          dataError={dataError}
          bottomInset={insets.bottom}
          onRetry={() => void loadOwnerData()}
          onRefresh={handleRefresh}
          onOpenAddService={() => {
            setEditingService(null);
            setServiceModalVisible(true);
          }}
          onOpenEditService={(svc) => {
            setEditingService(svc);
            setServiceModalVisible(true);
          }}
          onToggleServiceActive={(svc) => void handleToggleServiceActive(svc)}
          onDeleteService={handleDeleteService}
        />
      ) : null}

      {activeTab === 'profile' ? (
        <ProfileScreen
          ownerEmail={ownerUser.email}
          ownerName={ownerUser.name}
          ownerProfile={ownerProfile}
          shops={shops}
          activeShop={activeShop}
          platformSettings={platformSettings}
          commissionThisMonth={commissionThisMonth}
          bottomInset={insets.bottom}
          scrollToLocationSignal={scrollToLocationSignal}
          onSelectShop={selectShop}
          onOpenAddShop={() => setAddShopVisible(true)}
          onOpenEditShop={(shop) => setEditingShop(shop)}
          onSavePersonalDetails={handleSavePersonalDetails}
          onSaveShopLocation={handleSaveShopLocation}
          onSignOut={() => void handleSignOut()}
        />
      ) : null}

      <FloatingTabBar
        activeTab={activeTab}
        waitingCount={waitingBadgeCount}
        bottomInset={insets.bottom}
        onSelectTab={setActiveTab}
      />

      <ServiceModal
        visible={serviceModalVisible}
        editingService={editingService}
        onClose={() => {
          setServiceModalVisible(false);
          setEditingService(null);
        }}
        onSave={handleSaveService}
      />

      <AddShopModal
        visible={addShopVisible}
        onClose={() => setAddShopVisible(false)}
        onSubmit={createAdditionalShop}
      />

      <EditShopModal
        visible={!!editingShop}
        shop={editingShop}
        onClose={() => setEditingShop(null)}
        onSave={handleSaveShopDetails}
      />

      <StaffAccountModal
        visible={staffModalVisible}
        shopName={activeShop.name}
        onClose={() => setStaffModalVisible(false)}
        onCreate={handleCreateStaffAccount}
      />

      <StaffCredentialsReceiptModal
        credentials={issuedCredentials}
        onClose={() => setIssuedCredentials(null)}
      />
    </SafeAreaView>
  );
}

export default function OwnerMobileApp({ onBack }: OwnerMobileAppProps) {
  return (
    <SafeAreaProvider>
      <OwnerMobileAppContent onBack={onBack} />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: ownerTheme.background
  },
  centerContainer: {
    flex: 1,
    backgroundColor: ownerTheme.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12
  },
  loadingText: {
    fontSize: 14,
    color: ownerTheme.textSecondary
  },
  noShopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: ownerTheme.surface,
    borderBottomWidth: 1,
    borderBottomColor: ownerTheme.border
  },
  noShopBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.accentSoft
  },
  noShopBackText: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.accent
  },
  noShopBrand: {
    fontSize: 16,
    fontWeight: '800',
    color: ownerTheme.accent
  },
  noShopSignOut: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.dangerBg
  },
  noShopSignOutText: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.danger
  },
  noShopScroll: {
    padding: 18
  },
  noShopCard: {
    backgroundColor: ownerTheme.surface,
    borderRadius: ownerTheme.radii.xl,
    borderWidth: 1,
    borderColor: ownerTheme.border,
    padding: 18
  },
  noShopIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: ownerTheme.background,
    borderWidth: 1,
    borderColor: ownerTheme.accentBorder,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10
  },
  noShopTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: ownerTheme.textPrimary,
    textAlign: 'center'
  },
  noShopSubtitle: {
    fontSize: 12,
    color: ownerTheme.textSecondary,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 16,
    lineHeight: 18
  },
  noShopLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: ownerTheme.textMuted,
    letterSpacing: 0.6,
    marginBottom: 5
  },
  noShopInput: {
    backgroundColor: ownerTheme.background,
    borderWidth: 1,
    borderColor: ownerTheme.borderStrong,
    borderRadius: ownerTheme.radii.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    color: ownerTheme.textPrimary,
    marginBottom: 12
  },
  firstLocHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  reopenLocLink: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.accent
  },
  firstLocWrap: {
    marginBottom: 14
  },
  noShopSubmitBtn: {
    backgroundColor: ownerTheme.accent,
    borderRadius: ownerTheme.radii.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8
  },
  noShopSubmitText: {
    fontSize: 15,
    fontWeight: '800',
    color: ownerTheme.accentText
  },
  btnDisabled: {
    opacity: 0.6
  }
});
