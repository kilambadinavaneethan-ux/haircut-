import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  RefreshControl
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  QueueEntryWithDetails,
  formatEstimatedWaitDisplay,
  getSupabaseClient,
  generateQueueQRPayload,
  calculateEstimatedWaitTime,
  COLORS,
  TYPOGRAPHY,
  SPACING,
  RADIUS,
  SHADOWS
} from '@quickcut/shared';
import { notifyTwoAhead } from '../services/notifications';
import { QRCodeDisplay } from '../components/QRCodeDisplay';

interface LiveQueueScreenProps {
  activeEntry: QueueEntryWithDetails | null;
  customerId: string;
  onRefresh: () => Promise<void>;
  onNavigateToShops: () => void;
}

export function LiveQueueScreen({
  activeEntry,
  customerId,
  onRefresh,
  onNavigateToShops
}: LiveQueueScreenProps) {
  const [peopleAhead, setPeopleAhead] = useState(0);
  const [estimatedMinutes, setEstimatedMinutes] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  // Prevent multiple duplicate push notifications for the same ticket
  const notifiedTwoAheadRef = useRef<boolean>(false);

  const supabase = getSupabaseClient();

  useEffect(() => {
    notifiedTwoAheadRef.current = false;
  }, [activeEntry?.id]);

  // Compute live position & estimated wait time from queue
  const calculateLiveQueueStatus = async () => {
    if (!activeEntry || activeEntry.status !== 'waiting') {
      return;
    }

    try {
      // 1. Try secure database RPC first
      const { data: rpcData, error: rpcError } = await (supabase.rpc as any)(
        'get_estimated_wait_time',
        { target_queue_entry_id: activeEntry.id }
      );

      if (!rpcError && rpcData) {
        const ahead = rpcData.people_ahead || 0;
        const mins = rpcData.estimated_minutes ?? 0;
        setPeopleAhead(ahead);
        setEstimatedMinutes(mins);

        if (ahead === 2 && !notifiedTwoAheadRef.current) {
          notifiedTwoAheadRef.current = true;
          await notifyTwoAhead(
            activeEntry.shop?.name || 'the Barbershop',
            activeEntry.queue_number
          );
        }
        return;
      }

      // 2. Discrete Multi-Server Fallback calculation
      const { data: queueData } = await supabase
        .from('queue_entries')
        .select('*')
        .eq('shop_id', activeEntry.shop_id)
        .in('status', ['waiting', 'in_service']);

      const { data: servicesData } = await supabase
        .from('services')
        .select('id, avg_minutes')
        .eq('shop_id', activeEntry.shop_id);

      const servicesMap: Record<string, Pick<any, 'id' | 'avg_minutes'>> = {};
      (servicesData || []).forEach((s: any) => {
        servicesMap[s.id] = s;
      });

      const barberCount = (activeEntry as any)?.shop?.active_barbers_count || 1;
      const calc = calculateEstimatedWaitTime({
        targetEntryId: activeEntry.id,
        queueEntries: (queueData as any[]) || [activeEntry],
        servicesMap,
        activeBarberCount: barberCount
      });

      setPeopleAhead(calc.peopleAhead);
      setEstimatedMinutes(calc.estimatedMinutes);

      if (calc.peopleAhead === 2 && !notifiedTwoAheadRef.current) {
        notifiedTwoAheadRef.current = true;
        await notifyTwoAhead(
          activeEntry.shop?.name || 'the Barbershop',
          activeEntry.queue_number
        );
      }
    } catch (err) {
      console.warn('Error calculating live queue status:', err);
    }
  };

  // Set up Supabase Realtime channel for live updates
  useEffect(() => {
    if (!activeEntry) return;

    calculateLiveQueueStatus();

    const channel = supabase
      .channel(`shop-queue-${activeEntry.shop_id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'queue_entries',
          filter: `shop_id=eq.${activeEntry.shop_id}`
        },
        async () => {
          await calculateLiveQueueStatus();
          await onRefresh();
        }
      )
      .subscribe();

    const pollInterval = setInterval(() => {
      calculateLiveQueueStatus();
    }, 15000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(pollInterval);
    };
  }, [activeEntry?.id, activeEntry?.shop_id]);

  const handlePullRefresh = async () => {
    setRefreshing(true);
    await Promise.all([calculateLiveQueueStatus(), onRefresh()]);
    setRefreshing(false);
  };

  // Cancel queue entry
  const handleCancelQueue = () => {
    if (!activeEntry) return;

    Alert.alert(
      'Leave Queue',
      'Are you sure you want to surrender your spot in line?',
      [
        { text: 'Keep Spot', style: 'cancel' },
        {
          text: 'Leave Queue',
          style: 'destructive',
          onPress: async () => {
            setCancelling(true);
            try {
              const { error } = await (supabase.from('queue_entries') as any)
                .update({ status: 'cancelled' })
                .eq('id', activeEntry.id);

              if (error) throw error;
              await onRefresh();
            } catch (err: unknown) {
              const message = err instanceof Error ? err.message : 'Could not leave queue';
              Alert.alert('Error', message);
            } finally {
              setCancelling(false);
            }
          }
        }
      ]
    );
  };

  if (!activeEntry) {
    return (
      <View style={styles.emptyContainer}>
        <View style={styles.emptyIconCircle}>
          <Ionicons name="ticket-outline" size={44} color={COLORS.brand.gold} />
        </View>
        <Text style={styles.emptyTitle}>No Active Queue Ticket</Text>
        <Text style={styles.emptySubtitle}>
          You are not currently in any barbershop queue. Select a shop nearby to take your ticket and skip the waiting room.
        </Text>
        <TouchableOpacity
          style={styles.exploreBtn}
          onPress={onNavigateToShops}
          activeOpacity={0.85}
        >
          <Text style={styles.exploreBtnText}>Find Barbershops</Text>
          <Ionicons name="arrow-forward" size={16} color={COLORS.brand.espresso} />
        </TouchableOpacity>
      </View>
    );
  }

  const isCheckedIn = !!activeEntry.checked_in_at;
  const qrPayload = generateQueueQRPayload(
    activeEntry.id,
    activeEntry.shop_id,
    activeEntry.qr_code_token
  );

  // Position calculation for progress bar (clamped 0 to 100%)
  const waitPercentage = Math.max(10, Math.min(100, (1 - peopleAhead / Math.max(peopleAhead + 1, 5)) * 100));

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handlePullRefresh}
          tintColor={COLORS.brand.gold}
        />
      }
    >
      {/* Top Back Action Bar */}
      <View style={styles.topBackBar}>
        <TouchableOpacity
          style={styles.backToShopsBtn}
          onPress={onNavigateToShops}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="arrow-back" size={16} color={COLORS.brand.gold} />
          <Text style={styles.backToShopsText}>Back to Barbershops</Text>
        </TouchableOpacity>
      </View>

      {/* Top Status Header */}
      <View
        style={[
          styles.statusPill,
          activeEntry.status === 'in_service'
            ? styles.statusPillInService
            : isCheckedIn
            ? styles.statusPillCheckedIn
            : styles.statusPillWaiting
        ]}
      >
        <Ionicons
          name={
            activeEntry.status === 'in_service'
              ? 'cut-outline'
              : isCheckedIn
              ? 'checkmark-circle'
              : 'time-outline'
          }
          size={16}
          color={
            activeEntry.status === 'in_service'
              ? COLORS.brand.gold
              : isCheckedIn
              ? '#22C55E'
              : COLORS.brand.gold
          }
          style={styles.statusPillIcon}
        />
        <Text style={styles.statusPillText}>
          {activeEntry.status === 'in_service'
            ? 'Currently In Chair'
            : isCheckedIn
            ? 'Checked In • Ready for Cut'
            : 'Waiting in Queue'}
        </Text>
      </View>

      {/* Main Ticket Card */}
      <View style={styles.ticketCard}>
        {/* Ticket Header */}
        <View style={styles.ticketHeader}>
          <Text style={styles.ticketHeaderLabel}>TICKET NUMBER</Text>
          <View style={styles.ticketNumberBadge}>
            <Text style={styles.ticketNumberText}>#{activeEntry.queue_number}</Text>
          </View>
        </View>

        {/* Shop & Service info */}
        <View style={styles.shopSection}>
          <Text style={styles.shopName}>{activeEntry.shop?.name || 'QuickCut Barbershop'}</Text>
          <View style={styles.serviceRow}>
            <Text style={styles.serviceName}>{activeEntry.service?.name || 'Haircut & Styling'}</Text>
            {activeEntry.service?.price != null && (
              <Text style={styles.servicePrice}>₹{activeEntry.service.price}</Text>
            )}
          </View>
        </View>

        <View style={styles.dashedDivider} />

        {/* Queue Position & Progress Arc / Circle */}
        <View style={styles.progressContainer}>
          <View style={styles.positionCircle}>
            <Text style={styles.positionNumber}>{peopleAhead}</Text>
            <Text style={styles.positionLabel}>
              {peopleAhead === 1 ? 'ahead' : 'ahead'}
            </Text>
          </View>

          <View style={styles.progressInfo}>
            <Text style={styles.progressTitle}>Estimated Wait Time</Text>
            <Text style={styles.progressTime}>
              {formatEstimatedWaitDisplay(estimatedMinutes)}
            </Text>
            {/* Visual Progress Bar */}
            <View style={styles.progressBarBackground}>
              <View style={[styles.progressBarFill, { width: `${waitPercentage}%` }]} />
            </View>
            <Text style={styles.progressHint}>
              {peopleAhead === 0
                ? "You're next in line! Head inside."
                : `${peopleAhead} customers ahead of you`}
            </Text>
          </View>
        </View>
      </View>

      {/* Check-In / QR Section */}
      <View style={styles.checkInCard}>
        {isCheckedIn ? (
          <View style={styles.checkedInConfirmation}>
            <View style={styles.checkedInIconCircle}>
              <Ionicons name="checkmark" size={32} color="#22C55E" />
            </View>
            <Text style={styles.checkedInTitle}>Checked In with Barber</Text>
            <Text style={styles.checkedInDesc}>
              Your arrival has been verified. Please take a seat in the waiting lounge — your barber will call #{activeEntry.queue_number} shortly.
            </Text>
          </View>
        ) : (
          <View style={styles.qrSectionWrapper}>
            <View style={styles.qrHeaderRow}>
              <Ionicons name="qr-code-outline" size={20} color={COLORS.brand.gold} />
              <Text style={styles.qrHeaderTitle}>Arrival Check-In Pass</Text>
            </View>
            <Text style={styles.qrHeaderSubtitle}>
              Show this QR code to your barber or the front desk scanner upon arrival to confirm your chair spot.
            </Text>
            <View style={styles.qrCenter}>
              <QRCodeDisplay
                value={qrPayload}
                size={170}
                label="Show this to your barber"
              />
            </View>
          </View>
        )}
      </View>

      {/* Cancel Queue Spot (Subtle outline button, not big red) */}
      <TouchableOpacity
        style={styles.cancelBtn}
        onPress={handleCancelQueue}
        disabled={cancelling}
        activeOpacity={0.8}
      >
        {cancelling ? (
          <ActivityIndicator size="small" color={COLORS.dark.text.muted} />
        ) : (
          <>
            <Ionicons name="close-circle-outline" size={16} color={COLORS.dark.text.muted} />
            <Text style={styles.cancelBtnText}>Leave Queue</Text>
          </>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: SPACING.lg,
    paddingBottom: 112,
    backgroundColor: COLORS.dark.bg.primary
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING['2xl'],
    paddingBottom: 112,
    backgroundColor: COLORS.dark.bg.primary
  },
  emptyIconCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: COLORS.brand.espresso,
    borderWidth: 1.5,
    borderColor: COLORS.brand.gold,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xl,
    ...SHADOWS.md
  },
  emptyTitle: {
    fontSize: TYPOGRAPHY.heading.fontSize,
    fontWeight: '700',
    color: COLORS.dark.text.primary,
    marginBottom: SPACING.sm,
    textAlign: 'center'
  },
  emptySubtitle: {
    fontSize: TYPOGRAPHY.body.fontSize,
    color: COLORS.dark.text.secondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: SPACING['2xl']
  },
  exploreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.brand.gold,
    paddingHorizontal: SPACING['2xl'],
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.md,
    gap: SPACING.xs,
    ...SHADOWS.sm
  },
  exploreBtnText: {
    fontSize: TYPOGRAPHY.body.fontSize,
    fontWeight: '700',
    color: COLORS.brand.espresso
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    marginBottom: SPACING.md
  },
  statusPillWaiting: {
    backgroundColor: COLORS.dark.bg.secondary,
    borderColor: COLORS.brand.gold
  },
  statusPillCheckedIn: {
    backgroundColor: '#12261B',
    borderColor: '#22C55E'
  },
  statusPillInService: {
    backgroundColor: COLORS.brand.espresso,
    borderColor: COLORS.brand.gold
  },
  statusPillIcon: {
    marginRight: SPACING.xs
  },
  statusPillText: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    fontWeight: '600',
    color: COLORS.dark.text.primary,
    letterSpacing: 0.3
  },
  ticketCard: {
    backgroundColor: COLORS.dark.bg.secondary,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: COLORS.dark.border.default,
    marginBottom: SPACING.lg,
    ...SHADOWS.md
  },
  ticketHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md
  },
  ticketHeaderLabel: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    fontWeight: '700',
    color: COLORS.brand.gold,
    letterSpacing: 1
  },
  ticketNumberBadge: {
    backgroundColor: COLORS.dark.bg.tertiary,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.brand.gold
  },
  ticketNumberText: {
    fontSize: TYPOGRAPHY.title.fontSize,
    fontWeight: '900',
    color: COLORS.brand.gold,
    letterSpacing: 0.5
  },
  shopSection: {
    marginBottom: SPACING.md
  },
  shopName: {
    fontSize: TYPOGRAPHY.heading.fontSize,
    fontWeight: '700',
    color: COLORS.dark.text.primary,
    marginBottom: 4
  },
  serviceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  serviceName: {
    fontSize: TYPOGRAPHY.body.fontSize,
    color: COLORS.dark.text.secondary
  },
  servicePrice: {
    fontSize: TYPOGRAPHY.body.fontSize,
    fontWeight: '700',
    color: COLORS.brand.gold
  },
  dashedDivider: {
    height: 1,
    borderWidth: 1,
    borderColor: COLORS.dark.border.subtle,
    borderStyle: 'dashed',
    marginVertical: SPACING.md
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.lg
  },
  positionCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: COLORS.dark.bg.tertiary,
    borderWidth: 2,
    borderColor: COLORS.brand.gold,
    alignItems: 'center',
    justifyContent: 'center'
  },
  positionNumber: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.brand.gold
  },
  positionLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.dark.text.muted,
    textTransform: 'uppercase'
  },
  progressInfo: {
    flex: 1
  },
  progressTitle: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.muted,
    textTransform: 'uppercase',
    fontWeight: '600',
    letterSpacing: 0.5
  },
  progressTime: {
    fontSize: TYPOGRAPHY.title.fontSize,
    fontWeight: '800',
    color: COLORS.dark.text.primary,
    marginVertical: 2
  },
  progressBarBackground: {
    height: 6,
    backgroundColor: COLORS.dark.bg.tertiary,
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 4,
    marginBottom: 6
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: COLORS.brand.gold,
    borderRadius: 3
  },
  progressHint: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: COLORS.dark.text.secondary
  },
  checkInCard: {
    backgroundColor: COLORS.dark.bg.secondary,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: COLORS.dark.border.default,
    marginBottom: SPACING.xl,
    ...SHADOWS.sm
  },
  checkedInConfirmation: {
    alignItems: 'center',
    paddingVertical: SPACING.md
  },
  checkedInIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#12261B',
    borderWidth: 2,
    borderColor: '#22C55E',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md
  },
  checkedInTitle: {
    fontSize: TYPOGRAPHY.heading.fontSize,
    fontWeight: '700',
    color: '#22C55E',
    marginBottom: SPACING.xs
  },
  checkedInDesc: {
    fontSize: TYPOGRAPHY.body.fontSize,
    color: COLORS.dark.text.secondary,
    textAlign: 'center',
    lineHeight: 20
  },
  qrSectionWrapper: {
    alignItems: 'center'
  },
  qrHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
    gap: SPACING.xs
  },
  qrHeaderTitle: {
    fontSize: TYPOGRAPHY.subheading.fontSize,
    fontWeight: '700',
    color: COLORS.dark.text.primary
  },
  qrHeaderSubtitle: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.muted,
    textAlign: 'center',
    marginBottom: SPACING.lg,
    lineHeight: 18,
    paddingHorizontal: SPACING.sm
  },
  qrCenter: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.dark.border.strong,
    backgroundColor: 'transparent',
    gap: SPACING.xs,
    alignSelf: 'center',
    paddingHorizontal: SPACING.xl
  },
  cancelBtnText: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    fontWeight: '600',
    color: COLORS.dark.text.muted
  },
  topBackBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.md
  },
  backToShopsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    backgroundColor: 'rgba(200, 169, 110, 0.1)',
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 110, 0.25)',
    gap: 6
  },
  backToShopsText: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.brand.gold,
    fontWeight: '600'
  }
});