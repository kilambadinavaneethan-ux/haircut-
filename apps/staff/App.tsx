import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Alert,
  Modal,
  Platform
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  Shop,
  Service,
  QueueEntryWithDetails,
  parseQueueQRPayload,
  getSupabaseClient
} from '@quickcut/shared';
import { StaffAuthScreen } from './src/screens/StaffAuthScreen';
import { StaffQRScannerModal } from './src/components/StaffQRScannerModal';
import { AddWalkinModal } from './src/components/AddWalkinModal';
import { QueueItemCard } from './src/components/QueueItemCard';

interface StaffAppProps {
  onBack?: () => void;
}

export default function StaffApp({ onBack }: StaffAppProps) {
  const [sessionUser, setSessionUser] = useState<{ id: string; email: string } | null>(null);
  const [assignedShop, setAssignedShop] = useState<Shop | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [authLoading, setAuthLoading] = useState(true);

  // Queue state
  const [queue, setQueue] = useState<QueueEntryWithDetails[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [isQueuePaused, setIsQueuePaused] = useState(false);

  // Modals & Panels
  const [scannerVisible, setScannerVisible] = useState(false);
  const [walkinModalVisible, setWalkinModalVisible] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [targetEntryForQR, setTargetEntryForQR] = useState<QueueEntryWithDetails | null>(null);

  // Referral state
  const [staffReferralCode, setStaffReferralCode] = useState<string>('STF-BARBER');
  const [referralCount, setReferralCount] = useState<number>(0);

  const supabase = getSupabaseClient();

  // Helper to log all state transitions to audit_logs
  const logAudit = async (action: string, entityId: string, payload: Record<string, unknown>) => {
    if (!sessionUser) return;
    try {
      // 1. Try secure staff audit RPC first
      const { error: rpcError } = await (supabase.rpc as any)('log_staff_audit_event', {
        p_action: action,
        p_entity_id: entityId,
        p_payload: payload
      });

      if (!rpcError) return;

      // 2. Direct insert fallback with error checking
      const { error } = await (supabase.from('audit_logs') as any).insert({
        user_id: sessionUser.id,
        action,
        entity_type: 'queue_entries',
        entity_id: entityId,
        payload
      });
      if (error) {
        console.warn('Audit logging failed with error:', error.message || error);
      }
    } catch (e) {
      console.warn('Audit logging exception:', e);
    }
  };

  // 1. Check Session & Auth Listener
  useEffect(() => {
    const checkSession = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          setSessionUser({
            id: session.user.id,
            email: session.user.email || ''
          });
          await loadStaffShop(session.user.id);
        } else {
          setSessionUser(null);
          setAssignedShop(null);
        }
      } catch (err) {
        console.warn('Session error:', err);
      } finally {
        setAuthLoading(false);
      }
    };

    checkSession();

    const { data: authListener } = supabase.auth.onAuthStateChange(
      async (_event: string, session: { user?: { id: string; email?: string } | null } | null) => {
        if (session?.user) {
          setSessionUser({
            id: session.user.id,
            email: session.user.email || ''
          });
          await loadStaffShop(session.user.id);
        } else {
          setSessionUser(null);
          setAssignedShop(null);
        }
        setAuthLoading(false);
      }
    );

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, []);

  // 2. Fetch Assigned Shop (Only sees assigned shop under RLS)
  const loadStaffShop = async (userId: string) => {
    try {
      // Find staff mapping
      const { data: staffData, error } = await supabase
        .from('shop_staff')
        .select('shop_id, role, shop:shops(*)')
        .eq('user_id', userId)
        .maybeSingle();

      if (error) throw error;

      if (staffData && (staffData as any).shop) {
        const shop = (staffData as any).shop as Shop;
        setAssignedShop(shop);
        setIsQueuePaused(!!shop.is_queue_paused);
        await loadShopServices(shop.id);
      } else {
        // Fallback: check barbers table if linked there
        const { data: barberData } = await supabase
          .from('barbers')
          .select('shop_id, shop:shops(*)')
          .eq('user_id', userId)
          .maybeSingle();

        if (barberData && (barberData as any).shop) {
          const shop = (barberData as any).shop as Shop;
          setAssignedShop(shop);
          setIsQueuePaused(!!shop.is_queue_paused);
          await loadShopServices(shop.id);
        } else {
          setAssignedShop(null);
        }
      }

      // Load barber's personal referral code and stats
      try {
        const { data: bData } = await supabase
          .from('barbers')
          .select('id, name, referral_code')
          .eq('user_id', userId)
          .maybeSingle();

        const { data: profData } = await supabase
          .from('profiles')
          .select('full_name, referral_code')
          .eq('id', userId)
          .maybeSingle();

        let code = (bData as any)?.referral_code || (profData as any)?.referral_code;
        if (!code && (bData as any)?.name) {
          code = `STF-${(bData as any).name.split(' ')[0].toUpperCase()}`;
        }
        if (!code && (profData as any)?.full_name) {
          code = `STF-${(profData as any).full_name.split(' ')[0].toUpperCase()}`;
        }
        if (!code) {
          code = `STF-${userId.slice(0, 4).toUpperCase()}`;
        }
        setStaffReferralCode(code);

        // Fetch total referrals attributed
        const { count } = await supabase
          .from('referrals')
          .select('*', { count: 'exact', head: true })
          .or(`referrer_user_id.eq.${userId},referral_code.eq.${code}`);
        setReferralCount(count || 0);
      } catch (refErr) {
        console.warn('Error loading referral stats:', refErr);
      }
    } catch (err) {
      console.warn('Error loading staff shop:', err);
      setAssignedShop(null);
    }
  };

  const loadShopServices = async (shopId: string) => {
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
  };

  // 3. Load Today's Queue for Assigned Shop
  const loadTodayQueue = useCallback(async () => {
    if (!assignedShop) return;
    setLoadingQueue(true);

    try {
      const { data, error } = await supabase
        .from('queue_entries')
        .select(`
          *,
          service:services(*),
          barber:barbers(*)
        `)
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
  }, [assignedShop]);

  useEffect(() => {
    if (assignedShop) {
      loadTodayQueue();

      // Realtime subscription for live updates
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
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [assignedShop, loadTodayQueue]);

  const onRefresh = () => {
    setRefreshing(true);
    loadTodayQueue();
  };

  // Queue Item Actions
  const inChairEntry = useMemo(
    () => queue.find((e: QueueEntryWithDetails) => e.status === 'in_service'),
    [queue]
  );
  const waitingEntries = useMemo(
    () => queue.filter((e: QueueEntryWithDetails) => e.status === 'waiting'),
    [queue]
  );

  // Action: Start Service (Atomic database verification)
  const handleStartService = async (entry: QueueEntryWithDetails) => {
    try {
      const { error } = await (supabase.rpc as any)('start_service_atomic', {
        p_entry_id: entry.id,
        p_barber_id: entry.barber_id || null
      });

      if (error) throw error;

      await logAudit('SERVICE_STARTED', entry.id, {
        queue_number: entry.queue_number,
        previous_status: entry.status,
        new_status: 'in_service'
      });

      await loadTodayQueue();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not start service';
      Alert.alert('Cannot Start Service', msg);
    }
  };

  // Action: Complete Service
  const handleCompleteService = (entry: QueueEntryWithDetails) => {
    const isCheckedIn = !!entry.checked_in_at;
    const isOnlineCustomer = !entry.is_walkin;

    const performComplete = async () => {
      try {
        const { error: rpcError } = await (supabase.rpc as any)('complete_service_atomic', {
          p_entry_id: entry.id
        });

        if (rpcError) {
          const completionTime = new Date().toISOString();
          const { error } = await (supabase.from('queue_entries') as any)
            .update({
              status: 'completed',
              completed_at: completionTime
            })
            .eq('id', entry.id);

          if (error) throw error;
        }

        await logAudit('SERVICE_COMPLETED', entry.id, {
          queue_number: entry.queue_number,
          is_walkin: entry.is_walkin,
          has_checked_in: isCheckedIn
        });

        await loadTodayQueue();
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

  // Action: Mark Cancelled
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
              const { error } = await (supabase.from('queue_entries') as any)
                .update({ status: 'cancelled' })
                .eq('id', entry.id);

              if (error) throw error;

              await logAudit('QUEUE_ENTRY_CANCELLED_BY_STAFF', entry.id, {
                queue_number: entry.queue_number
              });

              await loadTodayQueue();
            } catch {
              Alert.alert('Error', 'Could not cancel ticket');
            }
          }
        }
      ]
    );
  };

  // Action: Mark No-Show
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
              const { error } = await (supabase.from('queue_entries') as any)
                .update({ status: 'no_show' })
                .eq('id', entry.id);

              if (error) throw error;

              await logAudit('CUSTOMER_MARKED_NO_SHOW', entry.id, {
                queue_number: entry.queue_number
              });

              await loadTodayQueue();
            } catch {
              Alert.alert('Error', 'Could not mark no-show');
            }
          }
        }
      ]
    );
  };

  // Action: Add Walk-in Guest
  const handleAddWalkin = async (guestName: string, serviceId: string) => {
    if (!assignedShop) return;

    const { data, error } = await (supabase.from('queue_entries') as any)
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

    if (error) throw error;

    await logAudit('WALKIN_CUSTOMER_ADDED', data.id, {
      queue_number: data.queue_number,
      guest_name: guestName,
      is_walkin: true,
      is_billable: false
    });

    await loadTodayQueue();
  };

  // Action: Verify QR Check-in Code
  const handleVerifyQRScan = async (codeOrToken: string) => {
    const trimmed = codeOrToken.trim();
    const parsedQR = parseQueueQRPayload(trimmed);

    if (parsedQR && assignedShop && parsedQR.shopId !== assignedShop.id) {
      throw new Error('This QR pass belongs to another barber shop.');
    }

    const target =
      targetEntryForQR ||
      (parsedQR
        ? queue.find((e: QueueEntryWithDetails) => e.id === parsedQR.entryId)
        : queue.find(
            (e: QueueEntryWithDetails) =>
              e.qr_code_token.toLowerCase() === trimmed.toLowerCase()
          ));

    if (!target) {
      throw new Error('No waiting ticket matched the provided QR pass.');
    }

    if (assignedShop && target.shop_id !== assignedShop.id) {
      throw new Error('Ticket does not belong to your shop.');
    }

    try {
      const { error } = await (supabase.rpc as any)('verify_qr_checkin', {
        p_entry_id: target.id,
        p_qr_token: trimmed
      });

      if (error) throw error;

      await logAudit('CUSTOMER_QR_CHECKED_IN', target.id, {
        queue_number: target.queue_number,
        verified_by_staff: true
      });

      setTargetEntryForQR(null);
      await loadTodayQueue();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not verify check-in';
      throw new Error(msg);
    }
  };

  // Action: Pause / Resume Queue
  const handleTogglePauseQueue = async () => {
    if (!assignedShop) return;
    const nextState = !isQueuePaused;

    try {
      const { error } = await (supabase.from('shops') as any)
        .update({ is_queue_paused: nextState, updated_at: new Date().toISOString() })
        .eq('id', assignedShop.id);

      if (error) throw error;

      setIsQueuePaused(nextState);

      await logAudit(nextState ? 'QUEUE_PAUSED' : 'QUEUE_RESUMED', assignedShop.id, {
        paused: nextState,
        timestamp: new Date().toISOString()
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update pause state';
      Alert.alert('Error', msg);
    }
  };

  // Sign out
  const handleSignOut = async () => {
    setSettingsVisible(false);
    await supabase.auth.signOut();
    setSessionUser(null);
    setAssignedShop(null);
  };

  // 1. Auth Loading Skeleton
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
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.user) {
              setSessionUser({ id: session.user.id, email: session.user.email || '' });
              await loadStaffShop(session.user.id);
            }
          }}
        />
      </SafeAreaView>
    );
  }

  // 3. Unassigned Staff View
  if (!assignedShop) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <View style={styles.unassignedContainer}>
          {onBack && (
            <TouchableOpacity
              style={styles.unassignedBackBtn}
              onPress={onBack}
              activeOpacity={0.8}
            >
              <Ionicons name="arrow-back" size={16} color="#C8A96E" />
              <Text style={styles.unassignedBackBtnText}>Back to All Apps</Text>
            </TouchableOpacity>
          )}

          <View style={styles.unassignedIconWrapper}>
            <Ionicons name="storefront-outline" size={32} color="#FACC15" />
          </View>
          <Text style={styles.unassignedTitle}>No Assigned Barber Shop</Text>
          <Text style={styles.unassignedSubtitle}>
            Your staff account ({sessionUser.email}) is not linked to an active barber shop yet.
          </Text>
          <View style={styles.userIdCard}>
            <Text style={styles.userIdLabel}>YOUR USER ID</Text>
            <Text style={styles.userIdValue} selectable>
              {sessionUser.id}
            </Text>
            <Text style={styles.userIdHint}>
              Share this with your shop owner to link your station
            </Text>
          </View>
          <TouchableOpacity
            style={styles.unassignedSignOutBtn}
            onPress={handleSignOut}
            activeOpacity={0.8}
          >
            <Ionicons name="log-out-outline" size={18} color="#A0A0A0" />
            <Text style={styles.unassignedSignOutText}>Sign Out</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // Header Component for FlatList
  const renderListHeader = () => (
    <View style={styles.listHeaderWrapper}>
      {/* Queue Paused Notification Banner */}
      {isQueuePaused && (
        <View style={styles.pausedBanner}>
          <Ionicons name="pause-circle" size={18} color="#EF4444" />
          <Text style={styles.pausedBannerText}>
            Queue is paused for incoming bookings
          </Text>
          <TouchableOpacity
            style={styles.resumeBannerBtn}
            onPress={handleTogglePauseQueue}
          >
            <Text style={styles.resumeBannerBtnText}>Resume</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* In Chair Section */}
      {inChairEntry && (
        <View style={styles.sectionContainer}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <View style={styles.greenDot} />
              <Text style={styles.sectionTitle}>CURRENTLY IN CHAIR</Text>
            </View>
          </View>
          <QueueItemCard
            entry={inChairEntry}
            isNextUp={false}
            isInChair={true}
            onStartService={handleStartService}
            onCompleteService={handleCompleteService}
            onMarkCancelled={handleMarkCancelled}
            onMarkNoShow={handleMarkNoShow}
            onOpenQRCheckIn={(entry: QueueEntryWithDetails) => {
              setTargetEntryForQR(entry);
              setScannerVisible(true);
            }}
          />
        </View>
      )}

      {/* Waiting Section Header */}
      <View style={styles.sectionHeader}>
        <View style={styles.sectionTitleRow}>
          <View style={styles.goldDot} />
          <Text style={styles.sectionTitle}>WAITING QUEUE</Text>
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>{waitingEntries.length}</Text>
          </View>
        </View>
      </View>
    </View>
  );

  // Empty Queue Component
  const renderEmptyComponent = () => {
    if (loadingQueue && queue.length === 0) {
      return (
        <View style={styles.skeletonContainer}>
          <View style={styles.skeletonCard}>
            <View style={styles.skeletonHeader} />
            <View style={styles.skeletonLineShort} />
            <View style={styles.skeletonLineLong} />
          </View>
          <View style={styles.skeletonCard}>
            <View style={styles.skeletonHeader} />
            <View style={styles.skeletonLineShort} />
            <View style={styles.skeletonLineLong} />
          </View>
          <Text style={styles.skeletonText}>Loading station queue...</Text>
        </View>
      );
    }

    if (!inChairEntry) {
      return (
        <View style={styles.emptyContainer}>
          <View style={styles.emptyIconCircle}>
            <Ionicons name="people-outline" size={36} color="#6B7280" />
          </View>
          <Text style={styles.emptyTitle}>No customers waiting</Text>
          <Text style={styles.emptySubtitle}>
            Queue is clear. Add walk-ins or wait for incoming online bookings.
          </Text>
          <TouchableOpacity
            style={styles.emptyAddBtn}
            onPress={() => setWalkinModalVisible(true)}
            activeOpacity={0.85}
          >
            <Ionicons name="person-add-outline" size={16} color="#C8A96E" />
            <Text style={styles.emptyAddBtnText}>Add Walk-in</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return null;
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />

      {/* Top Header */}
      <View style={styles.header}>
        <View style={styles.headerLeftRow}>
          {onBack && (
            <TouchableOpacity
              style={styles.headerBackBtn}
              onPress={onBack}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="arrow-back" size={18} color="#C8A96E" />
              <Text style={styles.headerBackBtnText}>Apps</Text>
            </TouchableOpacity>
          )}
          <View style={styles.headerLeft}>
            <Text style={styles.shopName} numberOfLines={1}>
              {assignedShop.name}
            </Text>
            <View style={styles.stationBadge}>
              <Text style={styles.stationBadgeText}>STAFF STATION</Text>
            </View>
          </View>
        </View>

        <View style={styles.headerRight}>
          {/* Status Pill (Open / Paused) */}
          <TouchableOpacity
            style={[
              styles.statusPill,
              isQueuePaused ? styles.statusPillPaused : styles.statusPillOpen
            ]}
            onPress={handleTogglePauseQueue}
            activeOpacity={0.8}
          >
            <View
              style={[
                styles.statusIndicatorDot,
                isQueuePaused ? styles.dotPaused : styles.dotOpen
              ]}
            />
            <Text
              style={[
                styles.statusPillText,
                isQueuePaused ? styles.statusPillTextPaused : styles.statusPillTextOpen
              ]}
            >
              {isQueuePaused ? 'Paused' : 'Open'}
            </Text>
          </TouchableOpacity>

          {/* Settings Icon */}
          <TouchableOpacity
            style={styles.settingsBtn}
            onPress={() => setSettingsVisible(true)}
            activeOpacity={0.7}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="settings-outline" size={20} color="#F5F5F5" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Queue FlatList */}
      <FlatList
        data={waitingEntries}
        keyExtractor={(item: QueueEntryWithDetails) => item.id}
        renderItem={({ item, index }: { item: QueueEntryWithDetails; index: number }) => (
          <QueueItemCard
            entry={item}
            isNextUp={index === 0 && !inChairEntry}
            isInChair={false}
            onStartService={handleStartService}
            onCompleteService={handleCompleteService}
            onMarkCancelled={handleMarkCancelled}
            onMarkNoShow={handleMarkNoShow}
            onOpenQRCheckIn={(entry: QueueEntryWithDetails) => {
              setTargetEntryForQR(entry);
              setScannerVisible(true);
            }}
          />
        )}
        ListHeaderComponent={renderListHeader}
        ListEmptyComponent={renderEmptyComponent}
        ListFooterComponent={<View style={styles.listFooterPadding} />}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#C8A96E"
            colors={['#C8A96E']}
          />
        }
        showsVerticalScrollIndicator={false}
      />

      {/* Stacked Vertical Circular FABs */}
      <View style={styles.fabContainer}>
        {/* Secondary FAB: Scan QR */}
        <TouchableOpacity
          style={styles.fabSecondary}
          onPress={() => {
            setTargetEntryForQR(null);
            setScannerVisible(true);
          }}
          activeOpacity={0.85}
        >
          <Ionicons name="qr-code-outline" size={22} color="#C8A96E" />
        </TouchableOpacity>

        {/* Primary FAB: Add Walk-in */}
        <TouchableOpacity
          style={styles.fabPrimary}
          onPress={() => setWalkinModalVisible(true)}
          activeOpacity={0.85}
        >
          <Ionicons name="person-add-outline" size={22} color="#0F0F0F" />
        </TouchableOpacity>
      </View>

      {/* Staff QR Scanner Modal */}
      <StaffQRScannerModal
        visible={scannerVisible}
        onClose={() => {
          setScannerVisible(false);
          setTargetEntryForQR(null);
        }}
        onVerifyCode={handleVerifyQRScan}
      />

      {/* Add Walk-in Modal */}
      <AddWalkinModal
        visible={walkinModalVisible}
        services={services}
        onClose={() => setWalkinModalVisible(false)}
        onAddWalkin={handleAddWalkin}
      />

      {/* Settings / Station Bottom Sheet Modal */}
      <Modal
        visible={settingsVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setSettingsVisible(false)}
      >
        <View style={styles.sheetOverlay}>
          <TouchableOpacity
            style={styles.sheetBackdrop}
            activeOpacity={1}
            onPress={() => setSettingsVisible(false)}
          />
          <View style={styles.sheetContainer}>
            <View style={styles.dragHandle} />

            {/* Sheet Header */}
            <View style={styles.sheetHeader}>
              <TouchableOpacity
                onPress={() => setSettingsVisible(false)}
                style={styles.sheetBackBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                activeOpacity={0.7}
              >
                <Ionicons name="arrow-back" size={18} color="#C8A96E" />
                <Text style={styles.sheetBackBtnText}>Back</Text>
              </TouchableOpacity>
              <View style={{ flex: 1, marginLeft: 8 }}>
                <Text style={styles.sheetTitle}>Station Settings</Text>
                <Text style={styles.sheetSubtitle}>{assignedShop.name}</Text>
              </View>
              <TouchableOpacity
                onPress={() => setSettingsVisible(false)}
                style={styles.sheetCloseBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close" size={22} color="#A0A0A0" />
              </TouchableOpacity>
            </View>

            {/* Queue State Toggle */}
            <View style={styles.settingsSection}>
              <Text style={styles.settingsSectionTitle}>QUEUE STATUS</Text>
              <TouchableOpacity
                style={styles.queueToggleRow}
                onPress={handleTogglePauseQueue}
                activeOpacity={0.8}
              >
                <View style={styles.queueToggleInfo}>
                  <Text style={styles.queueToggleMainText}>
                    {isQueuePaused ? 'Queue is Paused' : 'Queue is Open'}
                  </Text>
                  <Text style={styles.queueToggleSubText}>
                    {isQueuePaused
                      ? 'Customers cannot join from app right now'
                      : 'Accepting online bookings & walk-ins'}
                  </Text>
                </View>
                <View
                  style={[
                    styles.toggleBadge,
                    isQueuePaused ? styles.toggleBadgePaused : styles.toggleBadgeOpen
                  ]}
                >
                  <Text
                    style={[
                      styles.toggleBadgeText,
                      isQueuePaused ? styles.toggleTextPaused : styles.toggleTextOpen
                    ]}
                  >
                    {isQueuePaused ? 'Resume' : 'Pause'}
                  </Text>
                </View>
              </TouchableOpacity>
            </View>

            {/* Staff Referral Code Section */}
            <View style={styles.settingsSection}>
              <Text style={styles.settingsSectionTitle}>BARBER REFERRAL CODE</Text>
              <View style={styles.referralCard}>
                <View style={styles.referralTop}>
                  <View>
                    <Text style={styles.referralCodeText}>{staffReferralCode}</Text>
                    <Text style={styles.referralAttributedText}>
                      {referralCount} customer{referralCount === 1 ? '' : 's'} registered
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.shareBtn}
                    onPress={() => {
                      Alert.alert(
                        'Barber Referral Code',
                        `Share this code with arriving guests:\n\n${staffReferralCode}\n\nGuests enter this code in their QuickCut app during signup to link with you.`
                      );
                    }}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="share-outline" size={16} color="#C8A96E" />
                    <Text style={styles.shareBtnText}>Share</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            {/* Account Details */}
            <View style={styles.settingsSection}>
              <Text style={styles.settingsSectionTitle}>ACCOUNT</Text>
              <View style={styles.accountRow}>
                <Ionicons name="person-outline" size={16} color="#A0A0A0" />
                <Text style={styles.accountEmail}>{sessionUser.email}</Text>
              </View>
            </View>

            {/* Sign Out Button */}
            <TouchableOpacity
              style={styles.signOutBtn}
              onPress={handleSignOut}
              activeOpacity={0.8}
            >
              <Ionicons name="log-out-outline" size={18} color="#EF4444" />
              <Text style={styles.signOutBtnText}>Log Out from Station</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F0F0F'
  },
  loadingScreen: {
    flex: 1,
    backgroundColor: '#0F0F0F',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8
  },
  skeletonBrandCircle: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: '#1A1A1A',
    borderWidth: 1,
    borderColor: '#C8A96E',
    marginBottom: 8
  },
  skeletonBrandText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#F5F5F5'
  },
  skeletonSubText: {
    fontSize: 13,
    color: '#A0A0A0'
  },
  unassignedContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28
  },
  unassignedIconWrapper: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: '#1A1A1A',
    borderWidth: 1,
    borderColor: 'rgba(250, 204, 21, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16
  },
  unassignedTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#F5F5F5',
    textAlign: 'center'
  },
  unassignedSubtitle: {
    fontSize: 14,
    color: '#A0A0A0',
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20
  },
  userIdCard: {
    backgroundColor: '#1A1A1A',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#242424',
    padding: 16,
    marginTop: 20,
    width: '100%',
    alignItems: 'center'
  },
  userIdLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#C8A96E',
    letterSpacing: 1,
    marginBottom: 6
  },
  userIdValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#F5F5F5'
  },
  userIdHint: {
    fontSize: 11,
    color: '#6B7280',
    marginTop: 6,
    textAlign: 'center'
  },
  unassignedSignOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 32,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#1A1A1A',
    borderWidth: 1,
    borderColor: '#242424'
  },
  unassignedSignOutText: {
    color: '#A0A0A0',
    fontSize: 14,
    fontWeight: '600'
  },
  unassignedBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(200, 169, 110, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 110, 0.25)',
    gap: 6,
    marginBottom: 20
  },
  unassignedBackBtnText: {
    color: '#C8A96E',
    fontSize: 13,
    fontWeight: '600'
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#1A1A1A',
    borderBottomWidth: 1,
    borderBottomColor: '#242424'
  },
  headerLeftRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginRight: 12
  },
  headerBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(200, 169, 110, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 110, 0.25)',
    gap: 4
  },
  headerBackBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#C8A96E'
  },
  sheetBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 6,
    backgroundColor: 'rgba(200, 169, 110, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 110, 0.25)',
    gap: 4
  },
  sheetBackBtnText: {
    color: '#C8A96E',
    fontSize: 12,
    fontWeight: '600'
  },
  headerLeft: {
    flex: 1,
    marginRight: 12
  },
  shopName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#F5F5F5'
  },
  stationBadge: {
    alignSelf: 'flex-start',
    marginTop: 3
  },
  stationBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#C8A96E',
    letterSpacing: 1
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    gap: 6
  },
  statusPillOpen: {
    backgroundColor: 'rgba(34, 197, 94, 0.12)',
    borderColor: 'rgba(34, 197, 94, 0.3)'
  },
  statusPillPaused: {
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderColor: 'rgba(239, 68, 68, 0.3)'
  },
  statusIndicatorDot: {
    width: 6,
    height: 6,
    borderRadius: 3
  },
  dotOpen: {
    backgroundColor: '#22C55E'
  },
  dotPaused: {
    backgroundColor: '#EF4444'
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '700'
  },
  statusPillTextOpen: {
    color: '#22C55E'
  },
  statusPillTextPaused: {
    color: '#EF4444'
  },
  settingsBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#242424',
    alignItems: 'center',
    justifyContent: 'center'
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 12
  },
  listHeaderWrapper: {
    marginBottom: 4
  },
  pausedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
    gap: 8
  },
  pausedBannerText: {
    flex: 1,
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '600'
  },
  resumeBannerBtn: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6
  },
  resumeBannerBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700'
  },
  sectionContainer: {
    marginBottom: 16
  },
  sectionHeader: {
    marginBottom: 10,
    marginTop: 6
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  greenDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#22C55E'
  },
  goldDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#C8A96E'
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#A0A0A0',
    letterSpacing: 1.2
  },
  countBadge: {
    backgroundColor: '#242424',
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 10
  },
  countBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#C8A96E'
  },
  listFooterPadding: {
    height: 90
  },
  emptyContainer: {
    backgroundColor: '#1A1A1A',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#242424',
    padding: 32,
    alignItems: 'center',
    marginTop: 8
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#242424',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#F5F5F5'
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#A0A0A0',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
    maxWidth: 260
  },
  emptyAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(200, 169, 110, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 110, 0.3)',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 18,
    gap: 6
  },
  emptyAddBtnText: {
    color: '#C8A96E',
    fontSize: 13,
    fontWeight: '700'
  },
  skeletonContainer: {
    gap: 12,
    marginTop: 8,
    alignItems: 'center'
  },
  skeletonCard: {
    width: '100%',
    backgroundColor: '#1A1A1A',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#242424',
    gap: 10
  },
  skeletonHeader: {
    width: '40%',
    height: 16,
    backgroundColor: '#242424',
    borderRadius: 4
  },
  skeletonLineShort: {
    width: '60%',
    height: 12,
    backgroundColor: '#242424',
    borderRadius: 4
  },
  skeletonLineLong: {
    width: '100%',
    height: 36,
    backgroundColor: '#242424',
    borderRadius: 8,
    marginTop: 6
  },
  skeletonText: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 10
  },
  fabContainer: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    alignItems: 'center',
    gap: 12
  },
  fabSecondary: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#1A1A1A',
    borderWidth: 1.5,
    borderColor: '#C8A96E',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 4
  },
  fabPrimary: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#C8A96E',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#C8A96E',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6
  },
  sheetOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.75)'
  },
  sheetBackdrop: {
    flex: 1
  },
  sheetContainer: {
    backgroundColor: '#1A1A1A',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 40 : 28,
    borderTopWidth: 1,
    borderColor: '#242424'
  },
  dragHandle: {
    width: 36,
    height: 4,
    backgroundColor: '#333333',
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 16
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#F5F5F5'
  },
  sheetSubtitle: {
    fontSize: 13,
    color: '#A0A0A0',
    marginTop: 2
  },
  sheetCloseBtn: {
    padding: 6
  },
  settingsSection: {
    marginBottom: 18
  },
  settingsSectionTitle: {
    fontSize: 11,
    fontWeight: '600',
    color: '#A0A0A0',
    letterSpacing: 1,
    marginBottom: 8
  },
  queueToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0F0F0F',
    borderRadius: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: '#242424'
  },
  queueToggleInfo: {
    flex: 1,
    marginRight: 12
  },
  queueToggleMainText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#F5F5F5'
  },
  queueToggleSubText: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2
  },
  toggleBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6
  },
  toggleBadgeOpen: {
    backgroundColor: 'rgba(239, 68, 68, 0.12)'
  },
  toggleBadgePaused: {
    backgroundColor: 'rgba(34, 197, 94, 0.12)'
  },
  toggleBadgeText: {
    fontSize: 12,
    fontWeight: '700'
  },
  toggleTextOpen: {
    color: '#EF4444'
  },
  toggleTextPaused: {
    color: '#22C55E'
  },
  referralCard: {
    backgroundColor: '#0F0F0F',
    borderRadius: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: '#242424'
  },
  referralTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  referralCodeText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#F5F5F5',
    letterSpacing: 1
  },
  referralAttributedText: {
    fontSize: 12,
    color: '#C8A96E',
    marginTop: 2,
    fontWeight: '500'
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(200, 169, 110, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 110, 0.3)'
  },
  shareBtnText: {
    color: '#C8A96E',
    fontSize: 12,
    fontWeight: '600'
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F0F0F',
    borderRadius: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: '#242424',
    gap: 10
  },
  accountEmail: {
    fontSize: 14,
    color: '#F5F5F5',
    fontWeight: '500'
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderRadius: 10,
    paddingVertical: 14,
    marginTop: 8,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)'
  },
  signOutBtnText: {
    color: '#EF4444',
    fontSize: 14,
    fontWeight: '700'
  }
});
