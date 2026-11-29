import React from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { QueueEntryWithDetails } from '@quickcut/shared';
import { ownerTheme } from '../theme';
import { FLOATING_TAB_BAR_HEIGHT } from '../components/FloatingTabBar';

export interface QueueScreenProps {
  activeQueueEntries: QueueEntryWithDetails[];
  loadingData: boolean;
  refreshing: boolean;
  isLive: boolean;
  dataError: string | null;
  bottomInset: number;
  onRetry: () => void;
  onRefresh: () => void;
  onVerifyCheckIn: (entry: QueueEntryWithDetails) => void;
  onStartService: (entry: QueueEntryWithDetails) => void;
  onCompleteService: (entry: QueueEntryWithDetails) => void;
  onCancelTicket: (entry: QueueEntryWithDetails) => void;
}

export function QueueScreen({
  activeQueueEntries,
  loadingData,
  refreshing,
  isLive,
  dataError,
  bottomInset,
  onRetry,
  onRefresh,
  onVerifyCheckIn,
  onStartService,
  onCompleteService,
  onCancelTicket
}: QueueScreenProps) {
  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: FLOATING_TAB_BAR_HEIGHT + bottomInset + 24 }
      ]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={ownerTheme.accent}
          colors={[ownerTheme.accent]}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      {dataError ? (
        <View style={styles.errorBanner}>
          <Ionicons
            name="alert-circle-outline"
            size={16}
            color={ownerTheme.danger}
          />
          <Text style={styles.errorBannerText}>{dataError}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={onRetry}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Text style={styles.title}>Active Customer Queue</Text>
          <View
            style={[
              styles.liveBadge,
              isLive ? styles.liveBadgeOn : styles.liveBadgeOff
            ]}
          >
            <View
              style={[
                styles.liveDot,
                {
                  backgroundColor: isLive
                    ? ownerTheme.success
                    : ownerTheme.textMuted
                }
              ]}
            />
            <Text
              style={[
                styles.liveText,
                {
                  color: isLive
                    ? ownerTheme.success
                    : ownerTheme.textSecondary
                }
              ]}
            >
              {isLive ? 'Live' : 'Connecting'}
            </Text>
          </View>
        </View>

        <Text style={styles.countMeta}>
          {activeQueueEntries.length} active
        </Text>
      </View>

      {loadingData && !refreshing ? (
        <ActivityIndicator
          size="small"
          color={ownerTheme.accent}
          style={styles.loader}
        />
      ) : null}

      {activeQueueEntries.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons
            name="calendar-clear-outline"
            size={36}
            color={ownerTheme.textMuted}
          />
          <Text style={styles.emptyTitle}>Queue Is Currently Clear</Text>
          <Text style={styles.emptySubtitle}>
            Customers who join your queue via the Customer App will appear here in real-time.
          </Text>
        </View>
      ) : (
        activeQueueEntries.map((entry) => {
          const isCheckedIn = !!entry.checked_in_at;
          const isInChair = entry.status === 'in_service';
          const customerName =
            entry.customer?.full_name || entry.guest_name || 'Walk-in Guest';

          return (
            <View
              key={entry.id}
              style={[styles.queueCard, isInChair && styles.queueCardInChair]}
            >
              <View style={styles.cardTop}>
                <View
                  style={[
                    styles.numBadge,
                    isInChair && styles.numBadgeInChair
                  ]}
                >
                  <Text
                    style={[
                      styles.numText,
                      isInChair && styles.numTextInChair
                    ]}
                  >
                    #{entry.queue_number}
                  </Text>
                </View>

                <View style={styles.infoCol}>
                  <Text style={styles.customerName} numberOfLines={1}>
                    {customerName}
                  </Text>
                  <Text style={styles.serviceName} numberOfLines={1}>
                    {entry.service?.name || 'Haircut Service'} • ₹
                    {entry.service?.price || 200}
                  </Text>

                  <View
                    style={[
                      styles.arrivalPill,
                      isCheckedIn
                        ? styles.arrivalVerified
                        : styles.arrivalWaiting
                    ]}
                  >
                    <Ionicons
                      name={
                        isCheckedIn ? 'checkmark-circle' : 'time-outline'
                      }
                      size={12}
                      color={
                        isCheckedIn
                          ? ownerTheme.success
                          : ownerTheme.warning
                      }
                    />
                    <Text
                      style={[
                        styles.arrivalText,
                        {
                          color: isCheckedIn
                            ? ownerTheme.success
                            : ownerTheme.warning
                        }
                      ]}
                    >
                      {isCheckedIn
                        ? 'Arrival Verified'
                        : 'Waiting Arrival Pass'}
                    </Text>
                  </View>
                </View>

                <View
                  style={[
                    styles.statusPill,
                    isInChair ? styles.statusInChair : styles.statusWaiting
                  ]}
                >
                  <Text
                    style={[
                      styles.statusPillText,
                      {
                        color: isInChair
                          ? ownerTheme.success
                          : ownerTheme.warning
                      }
                    ]}
                  >
                    {isInChair ? 'IN CHAIR' : 'WAITING'}
                  </Text>
                </View>
              </View>

              <View style={styles.actionsRow}>
                {!isCheckedIn ? (
                  <TouchableOpacity
                    style={styles.verifyBtn}
                    onPress={() => onVerifyCheckIn(entry)}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.verifyBtnText}>Accept Arrival</Text>
                  </TouchableOpacity>
                ) : null}

                {!isInChair ? (
                  <TouchableOpacity
                    style={styles.startBtn}
                    onPress={() => onStartService(entry)}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.startBtnText}>
                      Seat / Start Service
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={styles.completeBtn}
                    onPress={() => onCompleteService(entry)}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.completeBtnText}>Complete Cut</Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => onCancelTicket(entry)}
                  activeOpacity={0.85}
                >
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: ownerTheme.background
  },
  content: {
    paddingHorizontal: 14,
    paddingTop: 14
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.dangerBg,
    borderWidth: 1,
    borderColor: ownerTheme.dangerBorder,
    marginBottom: 12
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: ownerTheme.danger
  },
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.accent
  },
  retryBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: ownerTheme.accentText
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    gap: 10
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: ownerTheme.textPrimary
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: ownerTheme.radii.pill,
    borderWidth: 1
  },
  liveBadgeOn: {
    backgroundColor: ownerTheme.successBg,
    borderColor: ownerTheme.successBorder
  },
  liveBadgeOff: {
    backgroundColor: ownerTheme.surface2,
    borderColor: ownerTheme.border
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3
  },
  liveText: {
    fontSize: 11,
    fontWeight: '700'
  },
  countMeta: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.textSecondary
  },
  loader: {
    marginBottom: 12
  },
  emptyCard: {
    backgroundColor: ownerTheme.surface,
    borderRadius: ownerTheme.radii.xl,
    borderWidth: 1,
    borderColor: ownerTheme.border,
    paddingVertical: 36,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 8
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: ownerTheme.textPrimary
  },
  emptySubtitle: {
    fontSize: 13,
    color: ownerTheme.textSecondary,
    textAlign: 'center',
    lineHeight: 19
  },
  queueCard: {
    backgroundColor: ownerTheme.surface,
    borderRadius: ownerTheme.radii.lg,
    borderWidth: 1,
    borderColor: ownerTheme.border,
    padding: 14,
    marginBottom: 12
  },
  queueCardInChair: {
    borderColor: ownerTheme.successBorder
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12
  },
  numBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: ownerTheme.background,
    borderWidth: 1,
    borderColor: ownerTheme.accent,
    alignItems: 'center',
    justifyContent: 'center'
  },
  numBadgeInChair: {
    backgroundColor: ownerTheme.successBg,
    borderColor: ownerTheme.success
  },
  numText: {
    fontSize: 15,
    fontWeight: '800',
    color: ownerTheme.accent
  },
  numTextInChair: {
    color: ownerTheme.success
  },
  infoCol: {
    flex: 1,
    minWidth: 0
  },
  customerName: {
    fontSize: 15,
    fontWeight: '800',
    color: ownerTheme.textPrimary
  },
  serviceName: {
    fontSize: 12,
    color: ownerTheme.textSecondary,
    marginTop: 2
  },
  arrivalPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: ownerTheme.radii.pill,
    marginTop: 6
  },
  arrivalVerified: {
    backgroundColor: ownerTheme.successBg
  },
  arrivalWaiting: {
    backgroundColor: ownerTheme.warningBg
  },
  arrivalText: {
    fontSize: 10,
    fontWeight: '700'
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: ownerTheme.radii.sm
  },
  statusInChair: {
    backgroundColor: ownerTheme.successBg
  },
  statusWaiting: {
    backgroundColor: ownerTheme.warningBg
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '800'
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: ownerTheme.borderSubtle
  },
  verifyBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.successBg,
    borderWidth: 1,
    borderColor: ownerTheme.successBorder
  },
  verifyBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: ownerTheme.success
  },
  startBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.accent
  },
  startBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: ownerTheme.accentText
  },
  completeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.success
  },
  completeBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: ownerTheme.accentText
  },
  cancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.surface2,
    borderWidth: 1,
    borderColor: ownerTheme.border
  },
  cancelBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.textSecondary
  }
});
