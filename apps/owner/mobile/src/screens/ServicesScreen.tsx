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
import { Service } from '@quickcut/shared';
import { ownerTheme } from '../theme';
import { FLOATING_TAB_BAR_HEIGHT } from '../components/FloatingTabBar';

export interface ServicesScreenProps {
  services: Service[];
  loadingData: boolean;
  refreshing: boolean;
  dataError: string | null;
  bottomInset: number;
  onRetry: () => void;
  onRefresh: () => void;
  onOpenAddService: () => void;
  onOpenEditService: (service: Service) => void;
  onToggleServiceActive: (service: Service) => void;
  onDeleteService: (service: Service) => void;
}

export function ServicesScreen({
  services,
  loadingData,
  refreshing,
  dataError,
  bottomInset,
  onRetry,
  onRefresh,
  onOpenAddService,
  onOpenEditService,
  onToggleServiceActive,
  onDeleteService
}: ServicesScreenProps) {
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
        <View>
          <Text style={styles.title}>Shop Services & Pricing</Text>
          <Text style={styles.subtitle}>
            {services.filter((s) => s.is_active).length} active of{' '}
            {services.length} menu items
          </Text>
        </View>

        <TouchableOpacity
          style={styles.addBtn}
          onPress={onOpenAddService}
          activeOpacity={0.85}
        >
          <Ionicons name="add" size={16} color={ownerTheme.accentText} />
          <Text style={styles.addBtnText}>Add Service</Text>
        </TouchableOpacity>
      </View>

      {loadingData && !refreshing ? (
        <ActivityIndicator
          size="small"
          color={ownerTheme.accent}
          style={styles.loader}
        />
      ) : null}

      {services.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons name="cut-outline" size={36} color={ownerTheme.textMuted} />
          <Text style={styles.emptyTitle}>No Services Added</Text>
          <Text style={styles.emptySubtitle}>
            Add services so customers can see prices, durations, and join your queue.
          </Text>
        </View>
      ) : (
        services.map((service) => (
          <View
            key={service.id}
            style={[
              styles.serviceCard,
              !service.is_active && styles.serviceCardInactive
            ]}
          >
            <View style={styles.cardTop}>
              <View style={styles.infoCol}>
                <View style={styles.nameRow}>
                  <Text style={styles.serviceName} numberOfLines={1}>
                    {service.name}
                  </Text>
                  <View
                    style={[
                      styles.statusChip,
                      service.is_active
                        ? styles.statusActive
                        : styles.statusInactive
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusText,
                        {
                          color: service.is_active
                            ? ownerTheme.success
                            : ownerTheme.textMuted
                        }
                      ]}
                    >
                      {service.is_active ? 'Active' : 'Inactive'}
                    </Text>
                  </View>
                </View>

                <Text style={styles.serviceMeta}>
                  {service.avg_minutes} mins estimated
                </Text>
              </View>

              <Text style={styles.priceText}>₹{service.price}</Text>
            </View>

            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() => onToggleServiceActive(service)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name={service.is_active ? 'pause-outline' : 'play-outline'}
                  size={13}
                  color={ownerTheme.textSecondary}
                />
                <Text style={styles.actionBtnText}>
                  {service.is_active ? 'Deactivate' : 'Activate'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.editBtn}
                onPress={() => onOpenEditService(service)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name="create-outline"
                  size={13}
                  color={ownerTheme.accent}
                />
                <Text style={styles.editBtnText}>Edit</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={() => onDeleteService(service)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name="trash-outline"
                  size={13}
                  color={ownerTheme.danger}
                />
                <Text style={styles.deleteBtnText}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))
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
    gap: 10,
    marginBottom: 14
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: ownerTheme.textPrimary
  },
  subtitle: {
    fontSize: 12,
    color: ownerTheme.textSecondary,
    marginTop: 2
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.accent
  },
  addBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: ownerTheme.accentText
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
  serviceCard: {
    backgroundColor: ownerTheme.surface,
    borderRadius: ownerTheme.radii.lg,
    borderWidth: 1,
    borderColor: ownerTheme.border,
    padding: 14,
    marginBottom: 12
  },
  serviceCardInactive: {
    opacity: 0.72
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  infoCol: {
    flex: 1,
    minWidth: 0
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  serviceName: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '800',
    color: ownerTheme.textPrimary
  },
  statusChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: ownerTheme.radii.pill,
    borderWidth: 1
  },
  statusActive: {
    backgroundColor: ownerTheme.successBg,
    borderColor: ownerTheme.successBorder
  },
  statusInactive: {
    backgroundColor: ownerTheme.surface2,
    borderColor: ownerTheme.border
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800'
  },
  serviceMeta: {
    fontSize: 12,
    color: ownerTheme.textSecondary,
    marginTop: 4
  },
  priceText: {
    fontSize: 18,
    fontWeight: '800',
    color: ownerTheme.accent,
    fontVariant: ['tabular-nums']
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: ownerTheme.borderSubtle
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.surface2,
    borderWidth: 1,
    borderColor: ownerTheme.border
  },
  actionBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: ownerTheme.textSecondary
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.accentSoft,
    borderWidth: 1,
    borderColor: ownerTheme.accentBorder
  },
  editBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: ownerTheme.accent
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.dangerBg,
    borderWidth: 1,
    borderColor: ownerTheme.dangerBorder
  },
  deleteBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: ownerTheme.danger
  }
});
