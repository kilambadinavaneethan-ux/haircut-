import React, { useState, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  TouchableOpacity
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  QueueEntryWithDetails,
  getSupabaseClient,
  COLORS,
  TYPOGRAPHY,
  SPACING,
  RADIUS,
  SHADOWS
} from '@quickcut/shared';

interface HistoryScreenProps {
  customerId: string;
  onBrowseShops?: () => void;
}

interface GroupedHistory {
  monthYear: string;
  entries: QueueEntryWithDetails[];
}

export function HistoryScreen({ customerId, onBrowseShops }: HistoryScreenProps) {
  const [history, setHistory] = useState<QueueEntryWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const supabase = getSupabaseClient();

  const fetchHistory = async () => {
    try {
      const { data, error } = await supabase
        .from('queue_entries')
        .select(`
          id,
          queue_number,
          status,
          checked_in_at,
          completed_at,
          created_at,
          shop:shops(name, address),
          service:services(name, price)
        `)
        .eq('customer_id', customerId)
        .in('status', ['completed', 'cancelled', 'no_show'])
        .order('created_at', { ascending: false });

      if (error) throw error;
      setHistory((data as unknown as QueueEntryWithDetails[]) || []);
    } catch (err) {
      console.warn('Error fetching queue history:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, [customerId]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchHistory();
  };

  // Group visits chronologically by month & year
  const groupedHistory = useMemo(() => {
    const groups: { [key: string]: QueueEntryWithDetails[] } = {};
    const groupOrder: string[] = [];

    history.forEach((entry) => {
      const date = new Date(entry.created_at);
      const monthYear = date.toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric'
      });

      if (!groups[monthYear]) {
        groups[monthYear] = [];
        groupOrder.push(monthYear);
      }
      groups[monthYear].push(entry);
    });

    return groupOrder.map((monthYear) => ({
      monthYear,
      entries: groups[monthYear]
    }));
  }, [history]);

  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'completed':
        return (
          <View style={[styles.statusBadge, styles.statusCompleted]}>
            <Ionicons name="checkmark-done" size={12} color="#22C55E" />
            <Text style={styles.statusCompletedText}>Completed</Text>
          </View>
        );
      case 'cancelled':
        return (
          <View style={[styles.statusBadge, styles.statusCancelled]}>
            <Ionicons name="close-circle-outline" size={12} color={COLORS.dark.text.muted} />
            <Text style={styles.statusCancelledText}>Cancelled</Text>
          </View>
        );
      case 'no_show':
        return (
          <View style={[styles.statusBadge, styles.statusNoShow]}>
            <Ionicons name="alert-circle-outline" size={12} color="#FACC15" />
            <Text style={styles.statusNoShowText}>No Show</Text>
          </View>
        );
      default:
        return (
          <View style={styles.statusBadge}>
            <Text style={styles.statusDefaultText}>{status}</Text>
          </View>
        );
    }
  };

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={COLORS.brand.gold} />
        <Text style={styles.loadingText}>Loading your visit history...</Text>
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={COLORS.brand.gold}
        />
      }
    >
      <View style={styles.headerArea}>
        {onBrowseShops && (
          <TouchableOpacity
            style={styles.backButton}
            onPress={onBrowseShops}
            activeOpacity={0.7}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="arrow-back" size={16} color={COLORS.brand.gold} />
            <Text style={styles.backButtonText}>Back to Barbershops</Text>
          </TouchableOpacity>
        )}
        <Text style={styles.screenTitle}>Visit History</Text>
        <Text style={styles.screenSubtitle}>
          Past haircuts, styling sessions, and queue receipts
        </Text>
      </View>

      {history.length === 0 ? (
        <View style={styles.emptyState}>
          <View style={styles.emptyIconCircle}>
            <Ionicons name="receipt-outline" size={40} color={COLORS.brand.gold} />
          </View>
          <Text style={styles.emptyTitle}>No Past Visits Yet</Text>
          <Text style={styles.emptyText}>
            Your completed barbershop visits and queue tickets will be cataloged here once you complete a cut.
          </Text>
          {onBrowseShops && (
            <TouchableOpacity
              style={styles.browseBtn}
              onPress={onBrowseShops}
              activeOpacity={0.85}
            >
              <Text style={styles.browseBtnText}>Browse Barbershops</Text>
              <Ionicons name="arrow-forward" size={15} color={COLORS.brand.espresso} />
            </TouchableOpacity>
          )}
        </View>
      ) : (
        groupedHistory.map((group) => (
          <View key={group.monthYear} style={styles.groupSection}>
            <View style={styles.sectionHeaderRow}>
              <Ionicons name="calendar-outline" size={14} color={COLORS.brand.gold} />
              <Text style={styles.sectionHeaderText}>{group.monthYear}</Text>
            </View>

            {group.entries.map((entry) => {
              const entryDate = new Date(entry.created_at);
              const formattedDate = entryDate.toLocaleDateString('en-US', {
                day: 'numeric',
                month: 'short',
                year: 'numeric'
              });
              const formattedTime = entryDate.toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit'
              });

              return (
                <View key={entry.id} style={styles.historyCard}>
                  {/* Top Row: Shop Name & Status Badge */}
                  <View style={styles.cardHeader}>
                    <View style={styles.shopInfo}>
                      <Text style={styles.shopName}>
                        {entry.shop?.name || 'QuickCut Barbershop'}
                      </Text>
                      <Text style={styles.ticketNum}>Ticket #{entry.queue_number}</Text>
                    </View>
                    {renderStatusBadge(entry.status)}
                  </View>

                  {/* Middle Row: Service & Price */}
                  <View style={styles.serviceRow}>
                    <View style={styles.serviceLeft}>
                      <Ionicons name="cut-outline" size={14} color={COLORS.brand.gold} />
                      <Text style={styles.serviceText}>
                        {entry.service?.name || 'Standard Cut'}
                      </Text>
                    </View>
                    {entry.service?.price != null && (
                      <Text style={styles.priceText}>₹{entry.service.price}</Text>
                    )}
                  </View>

                  {/* Bottom Row: Timestamp and QR check indicator */}
                  <View style={styles.cardFooter}>
                    <Text style={styles.dateText}>
                      {formattedDate} • {formattedTime}
                    </Text>
                    {entry.checked_in_at && (
                      <View style={styles.checkedInTag}>
                        <Ionicons name="checkmark-circle" size={12} color="#22C55E" />
                        <Text style={styles.checkedInText}>QR Verified</Text>
                      </View>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: SPACING.lg,
    paddingBottom: 112,
    backgroundColor: COLORS.dark.bg.primary
  },
  headerArea: {
    marginBottom: SPACING.xl
  },
  screenTitle: {
    fontSize: TYPOGRAPHY.title.fontSize,
    fontWeight: '800',
    color: COLORS.dark.text.primary,
    letterSpacing: 0.3
  },
  screenSubtitle: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.muted,
    marginTop: 4
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
    backgroundColor: COLORS.dark.bg.primary
  },
  loadingText: {
    color: COLORS.dark.text.secondary,
    marginTop: SPACING.md,
    fontSize: TYPOGRAPHY.body.fontSize
  },
  groupSection: {
    marginBottom: SPACING.xl
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    marginBottom: SPACING.sm,
    paddingHorizontal: SPACING.xs
  },
  sectionHeaderText: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    fontWeight: '700',
    color: COLORS.brand.gold,
    textTransform: 'uppercase',
    letterSpacing: 0.8
  },
  historyCard: {
    backgroundColor: COLORS.dark.bg.secondary,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.dark.border.default,
    marginBottom: SPACING.sm,
    ...SHADOWS.sm
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.md
  },
  shopInfo: {
    flex: 1,
    marginRight: SPACING.md
  },
  shopName: {
    fontSize: TYPOGRAPHY.subheading.fontSize,
    fontWeight: '700',
    color: COLORS.dark.text.primary,
    marginBottom: 2
  },
  ticketNum: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.muted,
    fontWeight: '500'
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
    gap: 4
  },
  statusCompleted: {
    backgroundColor: '#12261B',
    borderWidth: 1,
    borderColor: '#22C55E'
  },
  statusCompletedText: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    fontWeight: '600',
    color: '#22C55E'
  },
  statusCancelled: {
    backgroundColor: COLORS.dark.bg.tertiary,
    borderWidth: 1,
    borderColor: COLORS.dark.border.subtle
  },
  statusCancelledText: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    fontWeight: '600',
    color: COLORS.dark.text.muted
  },
  statusNoShow: {
    backgroundColor: '#2D1F0E',
    borderWidth: 1,
    borderColor: '#FACC15'
  },
  statusNoShowText: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    fontWeight: '600',
    color: '#FACC15'
  },
  statusDefaultText: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    fontWeight: '600',
    color: COLORS.dark.text.secondary
  },
  serviceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: COLORS.dark.border.subtle,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.dark.border.subtle,
    marginVertical: SPACING.xs
  },
  serviceLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs
  },
  serviceText: {
    fontSize: TYPOGRAPHY.body.fontSize,
    color: COLORS.dark.text.secondary
  },
  priceText: {
    fontSize: TYPOGRAPHY.body.fontSize,
    fontWeight: '700',
    color: COLORS.brand.gold
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.xs
  },
  dateText: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.muted
  },
  checkedInTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3
  },
  checkedInText: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: '#22C55E',
    fontWeight: '500'
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: SPACING['3xl'],
    paddingHorizontal: SPACING.xl
  },
  emptyIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: COLORS.brand.espresso,
    borderWidth: 1.5,
    borderColor: COLORS.brand.gold,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.lg,
    ...SHADOWS.md
  },
  emptyTitle: {
    fontSize: TYPOGRAPHY.heading.fontSize,
    fontWeight: '700',
    color: COLORS.dark.text.primary,
    marginBottom: SPACING.xs
  },
  emptyText: {
    fontSize: TYPOGRAPHY.body.fontSize,
    color: COLORS.dark.text.secondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: SPACING.xl
  },
  browseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.brand.gold,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.md,
    gap: SPACING.xs,
    ...SHADOWS.sm
  },
  browseBtnText: {
    fontSize: TYPOGRAPHY.body.fontSize,
    fontWeight: '700',
    color: COLORS.brand.espresso
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginBottom: SPACING.md,
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    backgroundColor: 'rgba(200, 169, 110, 0.1)',
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 110, 0.25)',
    gap: 6
  },
  backButtonText: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.brand.gold,
    fontWeight: '600'
  }
});