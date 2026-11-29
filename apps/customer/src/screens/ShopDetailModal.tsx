import React, { useState, useEffect } from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Linking,
  Platform
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  Shop,
  Service,
  Barber,
  formatEstimatedWaitDisplay,
  getSupabaseClient,
  COLORS,
  TYPOGRAPHY,
  SPACING,
  RADIUS,
  SHADOWS
} from '@quickcut/shared';

interface ShopDetailModalProps {
  visible: boolean;
  shop: Shop | null;
  queueLength: number;
  estimatedWaitMinutes: number;
  customerId: string;
  hasActiveTicket?: boolean;
  activeTicketNumber?: number;
  activeShopName?: string;
  onClose: () => void;
  onJoinedQueueSuccess: (newEntryId: string) => void;
}

export function ShopDetailModal({
  visible,
  shop,
  queueLength,
  estimatedWaitMinutes,
  customerId,
  hasActiveTicket,
  activeTicketNumber,
  activeShopName,
  onClose,
  onJoinedQueueSuccess
}: ShopDetailModalProps) {
  const [activeTab, setActiveTab] = useState<'services' | 'queue' | 'info'>('services');
  const [services, setServices] = useState<Service[]>([]);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const [loadingServices, setLoadingServices] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const supabase = getSupabaseClient();

  useEffect(() => {
    if (visible && shop) {
      setErrorMsg(null);
      setSelectedServiceId(null);
      setActiveTab('services');
      fetchServices(shop.id);
    }
  }, [visible, shop]);

  const fetchServices = async (shopId: string) => {
    setLoadingServices(true);
    try {
      const [svcRes, barberRes] = await Promise.all([
        supabase
          .from('services')
          .select('*')
          .eq('shop_id', shopId)
          .eq('is_active', true)
          .order('price', { ascending: true }),
        supabase
          .from('barbers')
          .select('*')
          .eq('shop_id', shopId)
          .eq('is_active', true)
      ]);

      const svcList = (svcRes.data as unknown as Service[]) || [];
      const barberList = (barberRes.data as unknown as Barber[]) || [];
      setServices(svcList);
      setBarbers(barberList);

      if (svcList.length > 0) {
        setSelectedServiceId(svcList[0].id);
      }
    } catch (err: unknown) {
      console.warn('Failed to fetch services:', err);
      // Fallback standard services if database table is empty
      setServices([
        {
          id: '40000000-0000-0000-0000-000000000001',
          shop_id: shopId,
          name: 'Classic Cut & Style',
          price: 350,
          avg_minutes: 25,
          is_active: true,
          created_at: new Date().toISOString()
        },
        {
          id: '40000000-0000-0000-0000-000000000002',
          shop_id: shopId,
          name: 'Beard Sculpting & Hot Towel',
          price: 200,
          avg_minutes: 15,
          is_active: true,
          created_at: new Date().toISOString()
        }
      ]);
      setSelectedServiceId('40000000-0000-0000-0000-000000000001');
    } finally {
      setLoadingServices(false);
    }
  };

  const handleJoinQueue = async () => {
    if (!shop || !selectedServiceId) {
      Alert.alert('Selection Required', 'Please select a service before joining.');
      return;
    }

    if (hasActiveTicket) {
      Alert.alert(
        'Active Ticket Exists',
        `You currently hold active ticket #${activeTicketNumber || ''} at ${activeShopName || 'another shop'}.\n\nCustomers may only hold 1 active queue ticket at a time. Please complete or leave your current ticket first.`
      );
      return;
    }

    if (shop.is_queue_paused) {
      Alert.alert(
        'Queue Temporarily Paused',
        'This barbershop has temporarily paused accepting new entries. Please check back shortly.'
      );
      return;
    }

    setIsJoining(true);
    setErrorMsg(null);

    try {
      // 1. Try secure join_queue RPC first
      let createdId: string;
      let createdNumber: number;

      const { data: rpcData, error: rpcError } = await (supabase.rpc as any)('join_queue', {
        p_shop_id: shop.id,
        p_service_id: selectedServiceId
      });

      if (!rpcError && rpcData?.entry_id) {
        createdId = rpcData.entry_id;
        createdNumber = rpcData.queue_number;
      } else {
        // Fallback direct insert
        const { data, error } = await supabase
          .from('queue_entries')
          .insert({
            shop_id: shop.id,
            customer_id: customerId,
            service_id: selectedServiceId,
            status: 'waiting',
            is_walk_in: false,
            queue_number: queueLength + 1
          } as any)
          .select()
          .single();

        if (error) throw error;
        createdId = (data as any).id;
        createdNumber = (data as any).queue_number;
      }

      onJoinedQueueSuccess(createdId);
      onClose();
      Alert.alert(
        'Queue Spot Secured!',
        `Your ticket #${createdNumber} is confirmed at ${shop.name}. Track your live position on the Live Queue tab.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not join queue';
      setErrorMsg(msg);
      Alert.alert('Error Joining Queue', msg);
    } finally {
      setIsJoining(false);
    }
  };

  const handleCallShop = () => {
    if (shop?.phone) {
      Linking.openURL(`tel:${shop.phone}`);
    }
  };

  const selectedService = services.find((s) => s.id === selectedServiceId);

  if (!shop) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.sheetContainer}>
          {/* Bottom Sheet Drag Handle */}
          <View style={styles.dragHandleContainer}>
            <View style={styles.dragHandle} />
          </View>

          {/* Top Bar: Back + Close */}
          <View style={styles.sheetTopBar}>
            <TouchableOpacity
              style={styles.backBtn}
              onPress={onClose}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              activeOpacity={0.7}
            >
              <Ionicons name="arrow-back" size={18} color={COLORS.brand.gold} />
              <Text style={styles.backBtnText}>Back</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="close" size={20} color={COLORS.dark.text.muted} />
            </TouchableOpacity>
          </View>

          {/* Hero Section */}
          <View style={styles.heroSection}>
            <View style={styles.heroTitleRow}>
              <Text style={styles.shopName} numberOfLines={1}>{shop.name}</Text>
              {shop.is_queue_paused ? (
                <View style={styles.pausedBadge}>
                  <Ionicons name="pause" size={11} color="#FACC15" />
                  <Text style={styles.pausedBadgeText}>Queue Paused</Text>
                </View>
              ) : (
                <View style={styles.openBadge}>
                  <View style={styles.greenPulse} />
                  <Text style={styles.openBadgeText}>Open</Text>
                </View>
              )}
            </View>

            <View style={styles.addressRow}>
              <Ionicons name="location-outline" size={14} color={COLORS.dark.text.muted} />
              <Text style={styles.addressText} numberOfLines={1}>{shop.address}</Text>
            </View>

            {/* Metrics Chips */}
            <View style={styles.metricsRow}>
              <View style={styles.metricChip}>
                <Ionicons name="people-outline" size={13} color={COLORS.brand.gold} />
                <Text style={styles.metricChipText}>{queueLength} in line</Text>
              </View>
              <View style={styles.metricChip}>
                <Ionicons name="time-outline" size={13} color={COLORS.brand.gold} />
                <Text style={styles.metricChipText}>
                  {formatEstimatedWaitDisplay(estimatedWaitMinutes)}
                </Text>
              </View>
              <View style={styles.metricChip}>
                <Ionicons name="business-outline" size={13} color={COLORS.brand.gold} />
                <Text style={styles.metricChipText}>
                  {shop.opening_time.slice(0, 5)} - {shop.closing_time.slice(0, 5)}
                </Text>
              </View>
            </View>
          </View>

          {/* Tab Navigation */}
          <View style={styles.tabBar}>
            <TouchableOpacity
              style={[styles.tabItem, activeTab === 'services' && styles.tabItemActive]}
              onPress={() => setActiveTab('services')}
            >
              <Text
                style={[styles.tabItemText, activeTab === 'services' && styles.tabItemTextActive]}
              >
                Services
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tabItem, activeTab === 'queue' && styles.tabItemActive]}
              onPress={() => setActiveTab('queue')}
            >
              <Text
                style={[styles.tabItemText, activeTab === 'queue' && styles.tabItemTextActive]}
              >
                Queue ({queueLength})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tabItem, activeTab === 'info' && styles.tabItemActive]}
              onPress={() => setActiveTab('info')}
            >
              <Text
                style={[styles.tabItemText, activeTab === 'info' && styles.tabItemTextActive]}
              >
                Shop Info
              </Text>
            </TouchableOpacity>
          </View>

          {/* Tab Content */}
          <ScrollView
            style={styles.contentScroll}
            contentContainerStyle={styles.contentScrollInner}
            showsVerticalScrollIndicator={false}
          >
            {/* Tab 1: Services */}
            {activeTab === 'services' && (
              <View style={styles.servicesTab}>
                <Text style={styles.sectionHeader}>Select Service for Cut</Text>

                {loadingServices ? (
                  <View style={styles.loadingBox}>
                    <ActivityIndicator size="small" color={COLORS.brand.gold} />
                    <Text style={styles.loadingText}>Loading shop menu...</Text>
                  </View>
                ) : services.length === 0 ? (
                  <Text style={styles.emptyText}>No services currently available.</Text>
                ) : (
                  services.map((service) => {
                    const isSelected = service.id === selectedServiceId;
                    return (
                      <TouchableOpacity
                        key={service.id}
                        style={[
                          styles.serviceCard,
                          isSelected && styles.serviceCardSelected
                        ]}
                        activeOpacity={0.8}
                        onPress={() => setSelectedServiceId(service.id)}
                      >
                        {/* Radio selection circle */}
                        <View style={[styles.radioCircle, isSelected && styles.radioCircleSelected]}>
                          {isSelected && <View style={styles.radioDot} />}
                        </View>

                        <View style={styles.serviceDetails}>
                          <Text style={[styles.serviceTitle, isSelected && styles.serviceTitleSelected]}>
                            {service.name}
                          </Text>
                          <View style={styles.durationBadge}>
                            <Ionicons name="time-outline" size={11} color={COLORS.dark.text.muted} />
                            <Text style={styles.durationText}>{service.avg_minutes} mins</Text>
                          </View>
                        </View>

                        <Text style={styles.servicePriceText}>₹{service.price}</Text>
                      </TouchableOpacity>
                    );
                  })
                )}
              </View>
            )}

            {/* Tab 2: Queue Details */}
            {activeTab === 'queue' && (
              <View style={styles.queueTab}>
                <Text style={styles.sectionHeader}>Queue & Barber Status</Text>

                <View style={styles.queueStatsBox}>
                  <View style={styles.statColumn}>
                    <Text style={styles.statLarge}>{queueLength}</Text>
                    <Text style={styles.statSubtitle}>Currently Waiting</Text>
                  </View>
                  <View style={styles.statDivider} />
                  <View style={styles.statColumn}>
                    <Text style={styles.statLarge}>
                      {formatEstimatedWaitDisplay(estimatedWaitMinutes)}
                    </Text>
                    <Text style={styles.statSubtitle}>Est. Wait Time</Text>
                  </View>
                </View>

                {barbers.length > 0 && (
                  <View style={styles.barberSection}>
                    <Text style={styles.subSectionTitle}>Active Barbers On Duty</Text>
                    {barbers.map((b) => (
                      <View key={b.id} style={styles.barberRow}>
                        <View style={styles.barberAvatar}>
                          <Ionicons name="person" size={14} color={COLORS.brand.gold} />
                        </View>
                        <Text style={styles.barberName}>{b.name}</Text>
                        <View style={styles.dutyPill}>
                          <Text style={styles.dutyText}>On Duty</Text>
                        </View>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            )}

            {/* Tab 3: Shop Info */}
            {activeTab === 'info' && (
              <View style={styles.infoTab}>
                <Text style={styles.sectionHeader}>About This Barbershop</Text>

                <View style={styles.infoCard}>
                  <View style={styles.infoRow}>
                    <Ionicons name="time-outline" size={16} color={COLORS.brand.gold} />
                    <View style={styles.infoRowText}>
                      <Text style={styles.infoRowLabel}>Hours of Operation</Text>
                      <Text style={styles.infoRowVal}>
                        {shop.opening_time.slice(0, 5)} - {shop.closing_time.slice(0, 5)}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.infoRow}>
                    <Ionicons name="location-outline" size={16} color={COLORS.brand.gold} />
                    <View style={styles.infoRowText}>
                      <Text style={styles.infoRowLabel}>Full Address</Text>
                      <Text style={styles.infoRowVal}>{shop.address}</Text>
                    </View>
                  </View>

                  {shop.phone && (
                    <TouchableOpacity style={styles.infoRow} onPress={handleCallShop}>
                      <Ionicons name="call-outline" size={16} color={COLORS.brand.gold} />
                      <View style={styles.infoRowText}>
                        <Text style={styles.infoRowLabel}>Phone Number</Text>
                        <Text style={[styles.infoRowVal, { color: COLORS.brand.gold }]}>
                          {shop.phone}
                        </Text>
                      </View>
                      <Ionicons name="open-outline" size={14} color={COLORS.dark.text.muted} />
                    </TouchableOpacity>
                  )}
                </View>

                <View style={styles.guidelinesBox}>
                  <Text style={styles.guidelinesTitle}>QuickCut Queue Policy</Text>
                  <Text style={styles.guidelinesText}>
                    • Arrive at least 5 minutes before your estimated time.{'\n'}
                    • Present your QR code ticket upon arrival to check in.{'\n'}
                    • 1 active ticket allowed per customer account.
                  </Text>
                </View>
              </View>
            )}
          </ScrollView>

          {/* Action Footer */}
          <View style={styles.footerContainer}>
            {hasActiveTicket ? (
              <View style={styles.alreadyInQueueBox}>
                <Ionicons name="ticket" size={18} color={COLORS.brand.gold} />
                <View style={styles.alreadyInQueueTextWrapper}>
                  <Text style={styles.alreadyInQueueTitle}>
                    Ticket #{activeTicketNumber} Active
                  </Text>
                  <Text style={styles.alreadyInQueueSub}>
                    At {activeShopName || 'another shop'} • Complete or leave it to join here
                  </Text>
                </View>
              </View>
            ) : shop.is_queue_paused ? (
              <View style={styles.queuePausedBtn}>
                <Ionicons name="pause-circle-outline" size={18} color={COLORS.dark.text.muted} />
                <Text style={styles.queuePausedText}>Queue Temporarily Paused</Text>
              </View>
            ) : (
              <TouchableOpacity
                style={[
                  styles.joinQueueBtn,
                  (!selectedServiceId || isJoining) && styles.joinQueueBtnDisabled
                ]}
                onPress={handleJoinQueue}
                disabled={!selectedServiceId || isJoining}
                activeOpacity={0.85}
              >
                {isJoining ? (
                  <ActivityIndicator color={COLORS.brand.espresso} />
                ) : (
                  <>
                    <Text style={styles.joinQueueBtnText}>
                      Join Queue {selectedService ? `• ₹${selectedService.price}` : ''}
                    </Text>
                    <Ionicons name="arrow-forward" size={18} color={COLORS.brand.espresso} />
                  </>
                )}
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'flex-end'
  },
  sheetContainer: {
    backgroundColor: COLORS.dark.bg.secondary,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    maxHeight: '90%',
    minHeight: '65%',
    borderWidth: 1,
    borderColor: COLORS.dark.border.default,
    position: 'relative'
  },
  dragHandleContainer: {
    alignItems: 'center',
    paddingVertical: SPACING.sm
  },
  dragHandle: {
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.dark.border.strong
  },
  sheetTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.xl,
    paddingBottom: SPACING.sm
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: RADIUS.sm,
    backgroundColor: 'rgba(200, 169, 110, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 110, 0.25)',
    gap: 4
  },
  backBtnText: {
    color: COLORS.brand.gold,
    fontSize: TYPOGRAPHY.caption.fontSize,
    fontWeight: '600'
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.dark.bg.tertiary,
    alignItems: 'center',
    justifyContent: 'center'
  },
  heroSection: {
    paddingHorizontal: SPACING.xl,
    paddingBottom: SPACING.md
  },
  heroTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4
  },
  shopName: {
    fontSize: TYPOGRAPHY.title.fontSize,
    fontWeight: '800',
    color: COLORS.dark.text.primary,
    flex: 1,
    marginRight: SPACING.sm
  },
  openBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#12261B',
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: '#22C55E'
  },
  greenPulse: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#22C55E',
    marginRight: 4
  },
  openBadgeText: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: '#22C55E',
    fontWeight: '700',
    textTransform: 'uppercase'
  },
  pausedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2D1F0E',
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: '#FACC15',
    gap: 3
  },
  pausedBadgeText: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: '#FACC15',
    fontWeight: '700'
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.md
  },
  addressText: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.muted,
    marginLeft: 4,
    flex: 1
  },
  metricsRow: {
    flexDirection: 'row',
    gap: SPACING.sm
  },
  metricChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.dark.bg.tertiary,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.dark.border.subtle,
    gap: 4
  },
  metricChipText: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: COLORS.dark.text.secondary,
    fontWeight: '600'
  },
  tabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.dark.border.subtle,
    paddingHorizontal: SPACING.xl
  },
  tabItem: {
    paddingVertical: SPACING.md,
    marginRight: SPACING.xl,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent'
  },
  tabItemActive: {
    borderBottomColor: COLORS.brand.gold
  },
  tabItemText: {
    fontSize: TYPOGRAPHY.body.fontSize,
    fontWeight: '600',
    color: COLORS.dark.text.muted
  },
  tabItemTextActive: {
    color: COLORS.brand.gold,
    fontWeight: '700'
  },
  contentScroll: {
    flex: 1
  },
  contentScrollInner: {
    padding: SPACING.xl,
    paddingBottom: SPACING['3xl']
  },
  sectionHeader: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    fontWeight: '700',
    color: COLORS.dark.text.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: SPACING.md
  },
  servicesTab: {},
  loadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.xl,
    gap: SPACING.sm
  },
  loadingText: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.muted
  },
  emptyText: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.muted,
    textAlign: 'center',
    paddingVertical: SPACING.xl
  },
  serviceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.dark.bg.tertiary,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.dark.border.default
  },
  serviceCardSelected: {
    borderColor: COLORS.brand.gold,
    backgroundColor: COLORS.dark.bg.elevated
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: COLORS.dark.border.strong,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: SPACING.md
  },
  radioCircleSelected: {
    borderColor: COLORS.brand.gold
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: COLORS.brand.gold
  },
  serviceDetails: {
    flex: 1
  },
  serviceTitle: {
    fontSize: TYPOGRAPHY.body.fontSize,
    fontWeight: '600',
    color: COLORS.dark.text.primary,
    marginBottom: 2
  },
  serviceTitleSelected: {
    color: COLORS.dark.text.primary,
    fontWeight: '700'
  },
  durationBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3
  },
  durationText: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: COLORS.dark.text.muted
  },
  servicePriceText: {
    fontSize: TYPOGRAPHY.subheading.fontSize,
    fontWeight: '800',
    color: COLORS.brand.gold
  },
  queueTab: {},
  queueStatsBox: {
    flexDirection: 'row',
    backgroundColor: COLORS.dark.bg.tertiary,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.dark.border.default,
    marginBottom: SPACING.xl
  },
  statColumn: {
    flex: 1,
    alignItems: 'center'
  },
  statDivider: {
    width: 1,
    backgroundColor: COLORS.dark.border.subtle
  },
  statLarge: {
    fontSize: TYPOGRAPHY.title.fontSize,
    fontWeight: '800',
    color: COLORS.brand.gold
  },
  statSubtitle: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: COLORS.dark.text.muted,
    textTransform: 'uppercase',
    marginTop: 2
  },
  barberSection: {
    marginTop: SPACING.sm
  },
  subSectionTitle: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.muted,
    fontWeight: '600',
    marginBottom: SPACING.sm
  },
  barberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.dark.bg.tertiary,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.xs
  },
  barberAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.brand.espresso,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: SPACING.sm
  },
  barberName: {
    flex: 1,
    fontSize: TYPOGRAPHY.body.fontSize,
    color: COLORS.dark.text.primary,
    fontWeight: '600'
  },
  dutyPill: {
    backgroundColor: '#12261B',
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: '#22C55E'
  },
  dutyText: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: '#22C55E',
    fontWeight: '600'
  },
  infoTab: {},
  infoCard: {
    backgroundColor: COLORS.dark.bg.tertiary,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.dark.border.default,
    marginBottom: SPACING.lg
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: SPACING.sm,
    gap: SPACING.md
  },
  infoRowText: {
    flex: 1
  },
  infoRowLabel: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: COLORS.dark.text.muted,
    textTransform: 'uppercase'
  },
  infoRowVal: {
    fontSize: TYPOGRAPHY.body.fontSize,
    color: COLORS.dark.text.primary,
    marginTop: 1
  },
  guidelinesBox: {
    backgroundColor: COLORS.dark.bg.tertiary,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.dark.border.subtle
  },
  guidelinesTitle: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    fontWeight: '700',
    color: COLORS.brand.gold,
    marginBottom: SPACING.xs
  },
  guidelinesText: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.secondary,
    lineHeight: 20
  },
  footerContainer: {
    padding: SPACING.lg,
    backgroundColor: COLORS.dark.bg.secondary,
    borderTopWidth: 1,
    borderTopColor: COLORS.dark.border.subtle
  },
  alreadyInQueueBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.dark.bg.tertiary,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.brand.gold,
    gap: SPACING.md
  },
  alreadyInQueueTextWrapper: {
    flex: 1
  },
  alreadyInQueueTitle: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    fontWeight: '700',
    color: COLORS.brand.gold
  },
  alreadyInQueueSub: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: COLORS.dark.text.muted,
    marginTop: 1
  },
  queuePausedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.dark.bg.tertiary,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    gap: SPACING.xs
  },
  queuePausedText: {
    fontSize: TYPOGRAPHY.body.fontSize,
    color: COLORS.dark.text.muted,
    fontWeight: '600'
  },
  joinQueueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.brand.gold,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    gap: SPACING.xs,
    ...SHADOWS.md
  },
  joinQueueBtnDisabled: {
    opacity: 0.6
  },
  joinQueueBtnText: {
    fontSize: TYPOGRAPHY.body.fontSize,
    fontWeight: '700',
    color: COLORS.brand.espresso
  }
});