import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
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
  Profile,
  QueueEntryWithDetails,
  RedeemShopJoinCodeResult,
  Service,
  Shop,
  calculateShopCurrentWait,
  formatEstimatedWaitDisplay,
  getSupabaseClient,
  parseQueueQRPayload
} from '@quickcut/shared';
import { StaffAuthScreen } from './src/screens/StaffAuthScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { ProfileScreen, StaffNumbers } from './src/screens/ProfileScreen';
import { StaffQRScannerModal } from './src/components/StaffQRScannerModal';
import { AddWalkinModal } from './src/components/AddWalkinModal';
import {
  JoinShopCodeForm,
  JoinShopCodeModal
} from './src/components/JoinShopCodeModal';
import { FloatingTabBar, StaffTabKey } from './src/components/FloatingTabBar';
import { staffTheme } from './src/theme';

interface StaffAppProps {
  onBack?: () => void;
}

interface StaffMembershipRow {
  shop_id: string;
  role: string;
  created_at?: string | null;
  shop: Shop | null;
}

interface BarberMembershipRow {
  id: string;
  shop_id: string;
  name: string;
  referral_code?: string | null;
  is_active?: boolean | null;
  created_at?: string | null;
  shop?: Shop | null;
}

interface RpcClient {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
}

function getLocalMidnightIso(): string {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
}

function getLocalWeekStartIso(): string {
  const now = new Date();
  const day = now.getDay();
  const diffToMonday = day === 0 ? 6 : day - 1;
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - diffToMonday
  ).toISOString();
}

function StaffAppContent({ onBack }: StaffAppProps) {
  const insets = useSafeAreaInsets();
  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as RpcClient;

  const [sessionUser, setSessionUser] = useState<{ id: string; email: string } | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [assignedShop, setAssignedShop] = useState<Shop | null>(null);
  const [staffRole, setStaffRole] = useState<string>('barber');
  const [myBarberId, setMyBarberId] = useState<string | null>(null);
  const [myBarberIsActive, setMyBarberIsActive] = useState<boolean>(true);
  const [shopStaffCreatedAt, setShopStaffCreatedAt] = useState<string | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [authLoading, setAuthLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<StaffTabKey>('home');

  // Queue & live dashboard stats
  const [queue, setQueue] = useState<QueueEntryWithDetails[]>([]);
  const [activeBarbersCount, setActiveBarbersCount] = useState<number>(1);
  const [servedTodayCount, setServedTodayCount] = useState<number>(0);
  const [staffNumbers, setStaffNumbers] = useState<StaffNumbers>({
    servedToday: 0,
    servedThisWeek: 0,
    isShopTotal: true
  });
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [isQueuePaused, setIsQueuePaused] = useState(false);

  // Modals
  const [scannerVisible, setScannerVisible] = useState(false);
  const [walkinModalVisible, setWalkinModalVisible] = useState(false);
  const [joinShopModalVisible, setJoinShopModalVisible] = useState(false);
  const [targetEntryForQR, setTargetEntryForQR] = useState<QueueEntryWithDetails | null>(null);

  // Referral state
  const [staffReferralCode, setStaffReferralCode] = useState<string | null>(null);
  const [referralCount, setReferralCount] = useState<number>(0);

  const clearShopScopedState = useCallback(() => {
    setAssignedShop(null);
    setMyBarberId(null);
    setMyBarberIsActive(true);
    setShopStaffCreatedAt(null);
    setServices([]);
    setQueue([]);
    setServedTodayCount(0);
    setStaffNumbers({
      servedToday: 0,
      servedThisWeek: 0,
      isShopTotal: true
    });
    setActiveBarbersCount(1);
    setIsQueuePaused(false);
    setStaffReferralCode(null);
    setReferralCount(0);
    setTargetEntryForQR(null);
    setScannerVisible(false);
    setWalkinModalVisible(false);
    setJoinShopModalVisible(false);
  }, []);

  const logAudit = useCallback(
    async (action: string, entityId: string, payload: Record<string, unknown>) => {
      if (!sessionUser) return;
      try {
        const { error: rpcError } = await rpcClient.rpc('log_staff_audit_event', {
          p_action: action,
          p_entity_id: entityId,
          p_payload: payload
        });
        if (!rpcError) return;

        const { error } = await (supabase.from('audit_logs') as unknown as {
          insert: (row: Record<string, unknown>) => Promise<{ error: { message?: string } | null }>;
        }).insert({
          user_id: sessionUser.id,
          action,
          entity_type: 'queue_entries',
          entity_id: entityId,
          payload
        });
        if (error) {
          console.warn('Audit logging failed:', error.message || error);
        }
      } catch (err) {
        console.warn('Audit logging exception:', err);
      }
    },
    [rpcClient, sessionUser, supabase]
  );

  const loadShopServices = useCallback(
    async (shopId: string) => {
      try {
        const { data } = await supabase
          .from('services')
          .select('*')
          .eq('shop_id', shopId)
          .eq('is_active', true);

        setServices((data as unknown as Service[]) || []);
      } catch (err) {
        console.warn('Error loading services:', err);
      }
    },
    [supabase]
  );

  const loadShopStats = useCallback(
    async (shop: Shop, barberIdOverride?: string | null) => {
      try {
        const todayIso = getLocalMidnightIso();
        const weekIso = getLocalWeekStartIso();
        const activeBarberId =
          barberIdOverride !== undefined ? barberIdOverride : myBarberId;

        const [barbersRes, shopTodayRes, shopWeekRes] = await Promise.all([
          supabase
            .from('barbers')
            .select('id', { count: 'exact', head: true })
            .eq('shop_id', shop.id)
            .eq('is_active', true),
          supabase
            .from('queue_entries')
            .select('id', { count: 'exact', head: true })
            .eq('shop_id', shop.id)
            .eq('status', 'completed')
            .gte('completed_at', todayIso),
          supabase
            .from('queue_entries')
            .select('id', { count: 'exact', head: true })
            .eq('shop_id', shop.id)
            .eq('status', 'completed')
            .gte('completed_at', weekIso)
        ]);

        const shopTodayCount = shopTodayRes.count ?? 0;
        const shopWeekCount = shopWeekRes.count ?? 0;

        setActiveBarbersCount(barbersRes.count ?? 0);
        setServedTodayCount(shopTodayCount);

        if (activeBarberId) {
          const [barberTodayRes, barberWeekRes] = await Promise.all([
            supabase
              .from('queue_entries')
              .select('id', { count: 'exact', head: true })
              .eq('shop_id', shop.id)
              .eq('barber_id', activeBarberId)
              .eq('status', 'completed')
              .gte('completed_at', todayIso),
            supabase
              .from('queue_entries')
              .select('id', { count: 'exact', head: true })
              .eq('shop_id', shop.id)
              .eq('barber_id', activeBarberId)
              .eq('status', 'completed')
              .gte('completed_at', weekIso)
          ]);

          const barberToday = barberTodayRes.count ?? 0;
          const barberWeek = barberWeekRes.count ?? 0;
          if (barberWeek > 0) {
            setStaffNumbers({
              servedToday: barberToday,
              servedThisWeek: barberWeek,
              isShopTotal: false
            });
            return;
          }
        }

        setStaffNumbers({
          servedToday: shopTodayCount,
          servedThisWeek: shopWeekCount,
          isShopTotal: true
        });
      } catch (err) {
        console.warn('Error loading shop stats:', err);
      }
    },
    [myBarberId, supabase]
  );

  const loadStaffShop = useCallback(
    async (userId: string) => {
      try {
        const { data: staffRows, error } = await supabase
          .from('shop_staff')
          .select('shop_id, role, created_at, shop:shops(*)')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(1);

        if (error) throw error;

        const membership =
          ((staffRows as unknown as StaffMembershipRow[] | null) ?? [])[0] ??
          null;
        let resolvedShop: Shop | null = membership?.shop ?? null;
        const resolvedRole = membership?.role || 'barber';
        let resolvedSince: string | null = membership?.created_at ?? null;

        if (!resolvedShop) {
          const { data: barberRows } = await supabase
            .from('barbers')
            .select('id, shop_id, name, created_at, shop:shops(*)')
            .eq('user_id', userId)
            .eq('is_active', true)
            .order('created_at', { ascending: false })
            .limit(1);

          const barberRow =
            ((barberRows as unknown as BarberMembershipRow[] | null) ?? [])[0] ??
            null;
          if (barberRow?.shop) {
            resolvedShop = barberRow.shop;
            if (!resolvedSince) {
              resolvedSince = barberRow.created_at ?? null;
            }
          }
        }

        setStaffRole(resolvedRole);
        setShopStaffCreatedAt(resolvedSince);

        let bData: BarberMembershipRow | null = null;
        try {
          const barberQuery = resolvedShop
            ? supabase
              .from('barbers')
              .select('id, shop_id, name, referral_code, is_active, created_at')
              .eq('user_id', userId)
              .eq('shop_id', resolvedShop.id)
              .order('created_at', { ascending: false })
              .limit(1)
            : supabase
              .from('barbers')
              .select('id, shop_id, name, referral_code, is_active, created_at')
              .eq('user_id', userId)
              .order('created_at', { ascending: false })
              .limit(1);

          const [bRes, profRes] = await Promise.all([
            barberQuery,
            supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
          ]);

          bData =
            ((bRes.data as unknown as BarberMembershipRow[] | null) ?? [])[0] ??
            null;
          const profData = profRes.data as unknown as Profile | null;

          if (profData) {
            setProfile(profData);
          }

          setMyBarberId(bData?.id ?? null);
          setMyBarberIsActive(bData ? bData.is_active !== false : true);

          const code = bData?.referral_code || profData?.referral_code || null;
          setStaffReferralCode(code);

          const refQuery = supabase
            .from('referrals')
            .select('*', { count: 'exact', head: true });
          const { count } = code
            ? await refQuery.or(`referrer_user_id.eq.${userId},referral_code.eq.${code}`)
            : await refQuery.eq('referrer_user_id', userId);
          setReferralCount(count || 0);
        } catch (refErr) {
          console.warn('Error loading staff profile/referrals:', refErr);
        }

        if (resolvedShop) {
          setAssignedShop(resolvedShop);
          setIsQueuePaused(!!resolvedShop.is_queue_paused);
          await Promise.all([
            loadShopServices(resolvedShop.id),
            loadShopStats(resolvedShop, bData?.id ?? null)
          ]);
        } else {
          clearShopScopedState();
        }
      } catch (err) {
        console.warn('Error loading staff shop:', err);
        clearShopScopedState();
      }
    },
    [clearShopScopedState, loadShopServices, loadShopStats, supabase]
  );

  // 1. Check Session & Auth Listener
  useEffect(() => {
    const checkSession = async () => {
      try {
        const {
          data: { session }
        } = await supabase.auth.getSession();
        if (session?.user) {
          setSessionUser({
            id: session.user.id,
            email: session.user.email || ''
          });
          await loadStaffShop(session.user.id);
        } else {
          setSessionUser(null);
          setProfile(null);
          clearShopScopedState();
        }
      } catch (err) {
        console.warn('Session error:', err);
      } finally {
        setAuthLoading(false);
      }
    };

    checkSession();

    const { data: authListener } = supabase.auth.onAuthStateChange(
      async (_event, session) => {
        if (session?.user) {
          setSessionUser({
            id: session.user.id,
            email: session.user.email || ''
          });
          setActiveTab('home');
          await loadStaffShop(session.user.id);
        } else {
          setSessionUser(null);
          setProfile(null);
          clearShopScopedState();
        }
        setAuthLoading(false);
      }
    );

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, [clearShopScopedState, loadStaffShop, supabase]);

  // 2. Load Today's Queue for Assigned Shop
  const loadTodayQueue = useCallback(async () => {
    if (!assignedShop) return;
    setLoadingQueue(true);

    try {
      const { data, error } = await supabase
        .from('queue_entries')
        .select(
          `
          *,
          service:services(*),
          barber:barbers(*)
        `
        )
        .eq('shop_id', assignedShop.id)
        .in('status', ['waiting', 'in_service'])
        .order('queue_number', { ascending: true });

      if (error) throw error;
      setQueue((data as unknown as QueueEntryWithDetails[]) || []);
    } catch (err) {
      console.warn('Error loading queue:', err);
    } finally {
      setLoadingQueue(false);
      setRefreshing(false);
    }
  }, [assignedShop, supabase]);

  // Realtime subscription scoped strictly to current assignedShop.id
  useEffect(() => {
    if (!assignedShop) return;

    loadTodayQueue();

    const channel = supabase
      .channel(`staff-realtime-${assignedShop.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'queue_entries',
          filter: `shop_id=eq.${assignedShop.id}`
        },
        () => {
          loadTodayQueue();
          loadShopStats(assignedShop);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [assignedShop, loadShopStats, loadTodayQueue, supabase]);

  const handleRefresh = useCallback(async () => {
    if (!assignedShop) return;
    setRefreshing(true);
    await Promise.all([loadTodayQueue(), loadShopStats(assignedShop)]);
    setRefreshing(false);
  }, [assignedShop, loadShopStats, loadTodayQueue]);

  // Queue slices & estimated wait calculation
  const inChairEntry = useMemo(
    () => queue.find((e) => e.status === 'in_service'),
    [queue]
  );
  const waitingEntries = useMemo(
    () => queue.filter((e) => e.status === 'waiting'),
    [queue]
  );

  const estimatedWaitLabel = useMemo(() => {
    const servicesMap: Record<string, Pick<Service, 'id' | 'avg_minutes'>> = {};
    services.forEach((svc) => {
      servicesMap[svc.id] = { id: svc.id, avg_minutes: svc.avg_minutes };
    });
    const calc = calculateShopCurrentWait(queue, servicesMap, activeBarbersCount);
    return formatEstimatedWaitDisplay(calc.estimatedMinutes);
  }, [activeBarbersCount, queue, services]);

  // Queue actions (preserving existing RPCs, transitions, and audit logs)
  const handleStartService = async (entry: QueueEntryWithDetails) => {
    try {
      const { error } = await rpcClient.rpc('start_service_atomic', {
        p_entry_id: entry.id,
        p_barber_id: entry.barber_id || null
      });

      if (error) throw new Error(error.message || 'Could not start service');

      await logAudit('SERVICE_STARTED', entry.id, {
        queue_number: entry.queue_number,
        previous_status: entry.status,
        new_status: 'in_service'
      });

      await handleRefresh();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not start service';
      Alert.alert('Cannot Start Service', msg);
    }
  };

  const handleCompleteService = (entry: QueueEntryWithDetails) => {
    const isCheckedIn = !!entry.checked_in_at;
    const isOnlineCustomer = !entry.is_walkin;

    const performComplete = async () => {
      try {
        const { error: rpcError } = await rpcClient.rpc('complete_service_atomic', {
          p_entry_id: entry.id
        });

        if (rpcError) {
          const completionTime = new Date().toISOString();
          const { error } = await (supabase.from('queue_entries') as unknown as {
            update: (values: Record<string, unknown>) => {
              eq: (col: string, val: string) => Promise<{ error: { message?: string } | null }>;
            };
          })
            .update({
              status: 'completed',
              completed_at: completionTime
            })
            .eq('id', entry.id);

          if (error) throw new Error(error.message || 'Could not complete service');
        }

        await logAudit('SERVICE_COMPLETED', entry.id, {
          queue_number: entry.queue_number,
          is_walkin: entry.is_walkin,
          has_checked_in: isCheckedIn
        });

        await handleRefresh();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Could not complete service';
        Alert.alert('Error', msg);
      }
    };

    if (isOnlineCustomer && !isCheckedIn) {
      Alert.alert(
        'Arrival Unverified',
        `Customer #${entry.queue_number} has not scanned their arrival QR pass. Verify arrival now?`,
        [
          {
            text: 'Verify QR Now',
            onPress: () => {
              setTargetEntryForQR(entry);
              setScannerVisible(true);
            }
          },
          {
            text: 'Complete Service',
            style: 'destructive',
            onPress: performComplete
          },
          { text: 'Cancel', style: 'cancel' }
        ]
      );
    } else {
      performComplete();
    }
  };

  const handleMarkCancelled = (entry: QueueEntryWithDetails) => {
    Alert.alert(
      'Cancel Ticket',
      `Cancel ticket #${entry.queue_number} (${entry.guest_name || 'Customer'})?`,
      [
        { text: 'Back', style: 'cancel' },
        {
          text: 'Confirm Cancel',
          style: 'destructive',
          onPress: async () => {
            try {
              const { error } = await (supabase.from('queue_entries') as unknown as {
                update: (values: Record<string, unknown>) => {
                  eq: (col: string, val: string) => Promise<{ error: { message?: string } | null }>;
                };
              })
                .update({ status: 'cancelled' })
                .eq('id', entry.id);

              if (error) throw new Error(error.message || 'Could not cancel ticket');

              await logAudit('QUEUE_ENTRY_CANCELLED_BY_STAFF', entry.id, {
                queue_number: entry.queue_number
              });

              await handleRefresh();
            } catch {
              Alert.alert('Error', 'Could not cancel ticket');
            }
          }
        }
      ]
    );
  };

  const handleMarkNoShow = (entry: QueueEntryWithDetails) => {
    Alert.alert(
      'Mark Customer No-Show',
      `Customer #${entry.queue_number} did not show up?`,
      [
        { text: 'Back', style: 'cancel' },
        {
          text: 'Mark No-Show',
          style: 'destructive',
          onPress: async () => {
            try {
              const { error } = await (supabase.from('queue_entries') as unknown as {
                update: (values: Record<string, unknown>) => {
                  eq: (col: string, val: string) => Promise<{ error: { message?: string } | null }>;
                };
              })
                .update({ status: 'no_show' })
                .eq('id', entry.id);

              if (error) throw new Error(error.message || 'Could not mark no-show');

              await logAudit('CUSTOMER_MARKED_NO_SHOW', entry.id, {
                queue_number: entry.queue_number
              });

              await handleRefresh();
            } catch {
              Alert.alert('Error', 'Could not mark no-show');
            }
          }
        }
      ]
    );
  };

  const handleAddWalkin = async (guestName: string, serviceId: string) => {
    if (!assignedShop) return;

    const { data, error } = await (supabase.from('queue_entries') as unknown as {
      insert: (row: Record<string, unknown>) => {
        select: (cols: string) => {
          single: () => Promise<{
            data: { id: string; queue_number: number } | null;
            error: { message?: string } | null;
          }>;
        };
      };
    })
      .insert({
        shop_id: assignedShop.id,
        guest_name: `${guestName} (Walk-in)`,
        service_id: serviceId,
        is_walkin: true,
        is_billable: false,
        checked_in_at: new Date().toISOString(),
        status: 'waiting'
      })
      .select('id, queue_number')
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Could not add walk-in');
    }

    await logAudit('WALKIN_CUSTOMER_ADDED', data.id, {
      queue_number: data.queue_number,
      guest_name: guestName,
      is_walkin: true,
      is_billable: false
    });

    await handleRefresh();
  };

  const handleVerifyQRScan = async (codeOrToken: string) => {
    const trimmed = codeOrToken.trim();
    const parsedQR = parseQueueQRPayload(trimmed);

    if (parsedQR && assignedShop && parsedQR.shopId !== assignedShop.id) {
      throw new Error('This QR pass belongs to another barber shop.');
    }

    const target =
      targetEntryForQR ||
      (parsedQR
        ? queue.find((e) => e.id === parsedQR.entryId)
        : queue.find((e) => e.qr_code_token.toLowerCase() === trimmed.toLowerCase()));

    if (!target) {
      throw new Error('No waiting ticket matched the provided QR pass.');
    }

    if (assignedShop && target.shop_id !== assignedShop.id) {
      throw new Error('Ticket does not belong to your shop.');
    }

    const { error } = await rpcClient.rpc('verify_qr_checkin', {
      p_entry_id: target.id,
      p_qr_token: trimmed
    });

    if (error) {
      throw new Error(error.message || 'Could not verify check-in');
    }

    await logAudit('CUSTOMER_QR_CHECKED_IN', target.id, {
      queue_number: target.queue_number,
      verified_by_staff: true
    });

    setTargetEntryForQR(null);
    await handleRefresh();
  };

  const handleTogglePauseQueue = async () => {
    if (!assignedShop) return;
    const nextState = !isQueuePaused;

    try {
      const { error } = await (supabase.from('shops') as unknown as {
        update: (values: Record<string, unknown>) => {
          eq: (col: string, val: string) => Promise<{ error: { message?: string } | null }>;
        };
      })
        .update({ is_queue_paused: nextState, updated_at: new Date().toISOString() })
        .eq('id', assignedShop.id);

      if (error) throw new Error(error.message || 'Failed to update pause state');

      setIsQueuePaused(nextState);
      setAssignedShop((prev) => (prev ? { ...prev, is_queue_paused: nextState } : prev));

      await logAudit(nextState ? 'QUEUE_PAUSED' : 'QUEUE_RESUMED', assignedShop.id, {
        paused: nextState,
        timestamp: new Date().toISOString()
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update pause state';
      Alert.alert('Error', msg);
    }
  };

  // Profile self-update (ONLY full_name and phone on logged-in user's own profile)
  const handleUpdateProfile = async (updates: {
    full_name: string;
    phone: string | null;
  }): Promise<boolean> => {
    if (!sessionUser) return false;
    try {
      const { data, error } = await (supabase.from('profiles') as unknown as {
        update: (values: Record<string, unknown>) => {
          eq: (col: string, val: string) => {
            select: () => {
              single: () => Promise<{ data: Profile | null; error: { message?: string } | null }>;
            };
          };
        };
      })
        .update({
          full_name: updates.full_name,
          phone: updates.phone,
          updated_at: new Date().toISOString()
        })
        .eq('id', sessionUser.id)
        .select()
        .single();

      if (error || !data) {
        return false;
      }

      setProfile(data);
      return true;
    } catch {
      return false;
    }
  };

  // Shop switch completion: clear old shop state, reload new shop, navigate to Home
  const handleShopSwitchSuccess = async (result: RedeemShopJoinCodeResult) => {
    if (!sessionUser) return;
    setJoinShopModalVisible(false);
    clearShopScopedState();
    await loadStaffShop(sessionUser.id);
    setActiveTab('home');
    Alert.alert(
      'Shop Updated',
      `You're now at ${result.shop_name || 'your new shop'}`
    );
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setSessionUser(null);
    setProfile(null);
    clearShopScopedState();
    setActiveTab('home');
  };

  // 1. Loading Screen
  if (authLoading) {
    return (
      <View style={styles.loadingScreen}>
        <StatusBar style="light" />
        <View style={styles.skeletonBrandCircle} />
        <Text style={styles.skeletonBrandText}>QuickCut</Text>
        <Text style={styles.skeletonSubText}>Loading Staff Station...</Text>
      </View>
    );
  }

  // 2. Auth Screen
  if (!sessionUser) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <StaffAuthScreen
          onBack={onBack}
          onLoginSuccess={async () => {
            const {
              data: { session }
            } = await supabase.auth.getSession();
            if (session?.user) {
              setSessionUser({ id: session.user.id, email: session.user.email || '' });
              setActiveTab('home');
              await loadStaffShop(session.user.id);
            }
          }}
        />
      </SafeAreaView>
    );
  }

  // 3. Unassigned Staff View ("Join Your Shop")
  if (!assignedShop) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <KeyboardAvoidingView
          style={styles.container}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.unassignedScrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {onBack && (
              <TouchableOpacity
                style={styles.unassignedBackBtn}
                onPress={onBack}
                activeOpacity={0.8}
              >
                <Ionicons name="arrow-back" size={16} color={staffTheme.accent} />
                <Text style={styles.unassignedBackBtnText}>Back to All Apps</Text>
              </TouchableOpacity>
            )}

            <View style={styles.unassignedIconWrapper}>
              <Ionicons name="storefront-outline" size={30} color={staffTheme.accent} />
            </View>
            <Text style={styles.unassignedTitle}>Join your shop</Text>
            <Text style={styles.unassignedSubtitle}>
              Your account ({sessionUser.email}) isn't linked to a barbershop yet. Enter the one-time code from your shop owner.
            </Text>

            <View style={styles.joinShopCard}>
              <JoinShopCodeForm
                hasCurrentShop={false}
                onSuccess={handleShopSwitchSuccess}
              />
            </View>

            <View style={styles.userIdCard}>
              <Text style={styles.userIdLabel}>YOUR STAFF USER ID (FALLBACK)</Text>
              <Text style={styles.userIdValue} selectable>
                {sessionUser.id}
              </Text>
              <Text style={styles.userIdHint}>
                Or share this User ID with your shop owner to link your chair manually
              </Text>
            </View>

            <TouchableOpacity
              style={styles.unassignedSignOutBtn}
              onPress={handleSignOut}
              activeOpacity={0.8}
            >
              <Ionicons name="log-out-outline" size={18} color={staffTheme.textSecondary} />
              <Text style={styles.unassignedSignOutText}>Log Out</Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  const staffName =
    profile?.full_name?.trim() || sessionUser.email.split('@')[0] || 'Barber';

  // 4. Main Authenticated Staff App (Home + Profile Tabs)
  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <StatusBar style="light" />

      {activeTab === 'home' ? (
        <HomeScreen
          staffName={staffName}
          assignedShop={assignedShop}
          inChairEntry={inChairEntry ?? null}
          waitingEntries={waitingEntries}
          estimatedWaitLabel={estimatedWaitLabel}
          servedTodayCount={servedTodayCount}
          isQueuePaused={isQueuePaused}
          loadingQueue={loadingQueue}
          refreshing={refreshing}
          bottomInset={insets.bottom}
          onBack={onBack}
          onRefresh={handleRefresh}
          onTogglePauseQueue={handleTogglePauseQueue}
          onOpenQRScanner={(entry) => {
            setTargetEntryForQR(entry);
            setScannerVisible(true);
          }}
          onOpenWalkinModal={() => setWalkinModalVisible(true)}
          onStartService={handleStartService}
          onCompleteService={handleCompleteService}
          onMarkCancelled={handleMarkCancelled}
          onMarkNoShow={handleMarkNoShow}
        />
      ) : (
        <ProfileScreen
          userId={sessionUser.id}
          email={sessionUser.email}
          profile={profile}
          assignedShop={assignedShop}
          staffRole={staffRole}
          myBarberIsActive={myBarberIsActive}
          shopStaffCreatedAt={shopStaffCreatedAt}
          isQueuePaused={isQueuePaused}
          staffReferralCode={staffReferralCode}
          referralCount={referralCount}
          staffNumbers={staffNumbers}
          bottomInset={insets.bottom}
          onUpdateProfile={handleUpdateProfile}
          onOpenSwitchShop={() => setJoinShopModalVisible(true)}
          onSignOut={handleSignOut}
        />
      )}

      <FloatingTabBar
        activeTab={activeTab}
        bottomInset={insets.bottom}
        onSelectTab={setActiveTab}
      />

      <StaffQRScannerModal
        visible={scannerVisible}
        onClose={() => {
          setScannerVisible(false);
          setTargetEntryForQR(null);
        }}
        onVerifyCode={handleVerifyQRScan}
      />

      <AddWalkinModal
        visible={walkinModalVisible}
        services={services}
        onClose={() => setWalkinModalVisible(false)}
        onAddWalkin={handleAddWalkin}
      />

      <JoinShopCodeModal
        visible={joinShopModalVisible}
        hasCurrentShop={true}
        currentShopName={assignedShop.name}
        onClose={() => setJoinShopModalVisible(false)}
        onSuccess={handleShopSwitchSuccess}
      />
    </SafeAreaView>
  );
}

export default function StaffApp({ onBack }: StaffAppProps) {
  return (
    <SafeAreaProvider>
      <StaffAppContent onBack={onBack} />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: staffTheme.background
  },
  loadingScreen: {
    flex: 1,
    backgroundColor: staffTheme.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8
  },
  skeletonBrandCircle: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: staffTheme.surface,
    borderWidth: 1,
    borderColor: staffTheme.accent,
    marginBottom: 8
  },
  skeletonBrandText: {
    fontSize: 22,
    fontWeight: '800',
    color: staffTheme.textPrimary
  },
  skeletonSubText: {
    fontSize: 13,
    color: staffTheme.textSecondary
  },
  unassignedScrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 28
  },
  unassignedBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: staffTheme.accentSoft,
    borderWidth: 1,
    borderColor: staffTheme.accentBorder,
    gap: 6,
    marginBottom: 20
  },
  unassignedBackBtnText: {
    color: staffTheme.accent,
    fontSize: 13,
    fontWeight: '600'
  },
  unassignedIconWrapper: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: staffTheme.surface,
    borderWidth: 1,
    borderColor: staffTheme.accentBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16
  },
  unassignedTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: staffTheme.textPrimary,
    textAlign: 'center'
  },
  unassignedSubtitle: {
    fontSize: 14,
    color: staffTheme.textSecondary,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20,
    marginBottom: 20
  },
  joinShopCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: staffTheme.surface,
    borderRadius: staffTheme.radii.xl,
    borderWidth: 1,
    borderColor: staffTheme.borderStrong,
    padding: 18
  },
  userIdCard: {
    backgroundColor: staffTheme.surface,
    borderRadius: staffTheme.radii.lg,
    borderWidth: 1,
    borderColor: staffTheme.border,
    padding: 16,
    marginTop: 16,
    width: '100%',
    maxWidth: 420,
    alignItems: 'center'
  },
  userIdLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: staffTheme.accent,
    letterSpacing: 1,
    marginBottom: 6
  },
  userIdValue: {
    fontSize: 13,
    fontWeight: '600',
    color: staffTheme.textPrimary
  },
  userIdHint: {
    fontSize: 11,
    color: staffTheme.textMuted,
    marginTop: 6,
    textAlign: 'center'
  },
  unassignedSignOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 24,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: staffTheme.surface,
    borderWidth: 1,
    borderColor: staffTheme.border
  },
  unassignedSignOutText: {
    color: staffTheme.textSecondary,
    fontSize: 14,
    fontWeight: '600'
  }
});
