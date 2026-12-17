import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  Barber,
  formatShopLocalDate,
  QueueEntryWithDetails,
  Service,
  Shop,
  StaffService
} from '@quickcut/shared';
import {
  AppText,
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingState,
  ModalSheet,
  Screen,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import { AddStaffOptionsSheet } from '../../components/AddStaffOptionsSheet';
import { StaffSkillModal } from '../../components/StaffSkillModal';
import { HireProfessionalModal } from './HireProfessionalModal';
import type { StaffMemberWithProfile } from '../../hooks/useOwnerData';

type AvailabilityFilter = 'all' | 'available' | 'on_break';

export interface StaffScreenProps {
  activeShop: Shop;
  barbers: Barber[];
  staffList: StaffMemberWithProfile[];
  services: Service[];
  staffServices: StaffService[];
  activeQueueEntries?: QueueEntryWithDetails[];
  completedEntries30d?: QueueEntryWithDetails[];
  loadingData: boolean;
  refreshing: boolean;
  dataError: string | null;
  onRetry: () => void;
  onRefresh: () => void;
  onOpenGiveStaffAccount: () => void;
  onOpenGenerateJoiningCode: () => void;
  onOpenInvitationHistory: () => void;
  onOpenSalaries?: () => void;
  onToggleBarberActive: (barber: Barber) => void;
  onLeaveBarber: (barber: Barber, linkedStaff?: StaffMemberWithProfile) => void;
  onSaveBarberSkills: (
    barber: Barber,
    payload: {
      gender: 'male' | 'female' | 'non_binary' | 'prefer_not_to_say' | null;
      specialization: string | null;
      serviceIds: string[];
    }
  ) => Promise<{ ok: boolean; error?: string }>;
}

function getRoleDisplay(role?: string | null): string {
  switch (role) {
    case 'senior_barber':
      return 'Senior Stylist';
    case 'manager':
      return 'Manager';
    default:
      return 'Stylist';
  }
}

export function StaffScreen({
  activeShop,
  barbers,
  staffList,
  services,
  staffServices,
  activeQueueEntries = [],
  completedEntries30d = [],
  loadingData,
  refreshing,
  dataError,
  onRetry,
  onRefresh,
  onOpenGiveStaffAccount,
  onOpenGenerateJoiningCode,
  onOpenInvitationHistory,
  onOpenSalaries,
  onToggleBarberActive,
  onLeaveBarber,
  onSaveBarberSkills
}: StaffScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<AvailabilityFilter>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [hireProfOpen, setHireProfOpen] = useState(false);
  const [skillModalBarber, setSkillModalBarber] = useState<Barber | null>(null);
  const [selectedBarber, setSelectedBarber] = useState<Barber | null>(null);

  const shopTz = activeShop.timezone || 'Asia/Kolkata';
  const todayStr = useMemo(() => formatShopLocalDate(Date.now(), shopTz), [shopTz]);

  const servingBarberIds = useMemo(() => {
    const set = new Set<string>();
    for (const entry of activeQueueEntries) {
      if (entry.status === 'in_service' && entry.barber_id) {
        set.add(entry.barber_id);
      }
    }
    return set;
  }, [activeQueueEntries]);

  const servedTodayByBarber = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of completedEntries30d) {
      if (!entry.barber_id) continue;
      if (formatShopLocalDate(entry.completed_at || entry.created_at, shopTz) === todayStr) {
        map.set(entry.barber_id, (map.get(entry.barber_id) ?? 0) + 1);
      }
    }
    return map;
  }, [completedEntries30d, shopTz, todayStr]);

  const served30dByBarber = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of completedEntries30d) {
      if (!entry.barber_id) continue;
      map.set(entry.barber_id, (map.get(entry.barber_id) ?? 0) + 1);
    }
    return map;
  }, [completedEntries30d]);

  const activeCount = useMemo(() => barbers.filter(b => b.is_active).length, [barbers]);
  const staffCountText = useMemo(() => {
    if (barbers.length === 0) return '0 staff members';
    if (barbers.length === 1) {
      return activeCount === 1 ? '1 active staff member' : '0 of 1 staff active';
    }
    return `${activeCount} of ${barbers.length} staff active`;
  }, [activeCount, barbers.length]);

  const filteredBarbers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return barbers.filter(barber => {
      if (statusFilter === 'available' && !barber.is_active) return false;
      if (statusFilter === 'on_break' && barber.is_active) return false;
      if (!query) return true;

      const linkedStaff = staffList.find(s => s.user_id === barber.user_id);
      const roleLabel = getRoleDisplay(linkedStaff?.role).toLowerCase();
      return (
        barber.name.toLowerCase().includes(query) ||
        roleLabel.includes(query) ||
        (barber.specialization || '').toLowerCase().includes(query) ||
        (barber.user_id || '').toLowerCase().includes(query) ||
        barber.id.toLowerCase().includes(query)
      );
    });
  }, [barbers, searchQuery, staffList, statusFilter]);

  const selectedLinkedStaff = selectedBarber
    ? staffList.find(s => s.user_id === selectedBarber.user_id)
    : undefined;

  const hoursLabel =
    activeShop.opening_time && activeShop.closing_time
      ? `${activeShop.opening_time.slice(0, 5)} – ${activeShop.closing_time.slice(0, 5)}`
      : 'Not set';

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={onRefresh}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + Math.max(insets.bottom, 12) + 20}
      edges={['left', 'right']}
    >
      {dataError ? (
        <View style={styles.sectionGap}>
          <ErrorBanner message={dataError} onRetry={onRetry} />
        </View>
      ) : null}

      {/* Header */}
      <View style={[styles.headerRow, styles.sectionGap]}>
        <View style={styles.headerText}>
          <AppText variant="heading" weight="800">
            Staff Management
          </AppText>
          <AppText variant="caption" color="secondary">
            {staffCountText}
          </AppText>
        </View>

        <Button
          label="Add Staff"
          variant="primary"
          size="sm"
          icon="add"
          onPress={() => setAddSheetOpen(true)}
        />
      </View>

      {/* Search Bar with inline filter icon */}
      <View
        style={[
          styles.searchBarWrap,
          styles.sectionGap,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: theme.radius.md
          }
        ]}
      >
        <Ionicons name="search-outline" size={18} color={theme.colors.textMuted} />
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search staff by name or ID"
          placeholderTextColor={theme.colors.textMuted}
          style={[styles.searchInput, { color: theme.colors.text }]}
          accessibilityLabel="Search staff by name or ID"
        />
        {searchQuery.length > 0 ? (
          <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={theme.colors.textMuted} />
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => setFilterOpen(true)}
          hitSlop={8}
          accessibilityLabel="Filter staff availability"
          style={[
            styles.filterIconBtn,
            statusFilter !== 'all' && { backgroundColor: theme.colors.accentSoft }
          ]}
        >
          <Ionicons
            name="options-outline"
            size={18}
            color={statusFilter !== 'all' ? theme.colors.accent : theme.colors.textSecondary}
          />
        </Pressable>
      </View>

      {loadingData && !refreshing ? (
        <View style={styles.sectionGap}>
          <LoadingState message="Loading staff roster..." size="small" />
        </View>
      ) : null}

      {!loadingData && !dataError && barbers.length === 0 ? (
        <View style={styles.sectionGap}>
          <Card style={styles.emptyCard}>
            <Ionicons name="people-outline" size={28} color={theme.colors.textMuted} />
            <AppText variant="body" weight="700">
              No staff members yet
            </AppText>
            <AppText variant="caption" color="secondary" style={styles.emptySubtitle}>
              Create a staff account or invite an existing Trimly stylist.
            </AppText>
            <Button
              label="Add Staff"
              variant="primary"
              icon="add"
              onPress={() => setAddSheetOpen(true)}
            />
          </Card>
        </View>
      ) : filteredBarbers.length === 0 && !loadingData ? (
        <View style={styles.sectionGap}>
          <EmptyState
            icon="search-outline"
            title="No Matching Staff"
            subtitle="Try a different name, ID, or clear your filter."
          />
        </View>
      ) : (
        <View style={[styles.cardsGap, styles.sectionGap]}>
          {filteredBarbers.map(barber => {
            const linkedStaff = staffList.find(s => s.user_id === barber.user_id);
            const servedToday = servedTodayByBarber.get(barber.id) ?? 0;
            const roleLabel = getRoleDisplay(linkedStaff?.role);
            const isServing = servingBarberIds.has(barber.id);
            const statusLabel = isServing
              ? 'Serving'
              : barber.is_active
                ? 'Available'
                : 'On Break';
            const statusTone = isServing
              ? ('info' as const)
              : barber.is_active
                ? ('success' as const)
                : ('warning' as const);

            return (
              <Card
                key={barber.id}
                onPress={() => setSelectedBarber(barber)}
                padding={12}
                style={styles.staffCard}
              >
                <View style={styles.cardTop}>
                  <Avatar name={barber.name} size="md" variant="ink" />

                  <View style={styles.infoCol}>
                    <AppText variant="body" weight="700" numberOfLines={1}>
                      {barber.name}
                    </AppText>
                    <AppText variant="caption" color="secondary" numberOfLines={1}>
                      {roleLabel} · {servedToday} served today
                    </AppText>
                  </View>

                  <StatusPill label={statusLabel} tone={statusTone} />
                  <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
                </View>
              </Card>
            );
          })}
        </View>
      )}

      {/* Invitation History Shortcut */}
      <Pressable
        onPress={() => setHireProfOpen(true)}
        style={[
          styles.historyShortcut,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: theme.radius.lg,
            marginBottom: 8
          }
        ]}
      >
        <Ionicons name="id-card-outline" size={18} color={theme.colors.accent} />
        <AppText variant="body" weight="700" style={styles.flexText}>
          Add Existing Professional (TR-ST ID)
        </AppText>
        <Ionicons name="arrow-forward" size={18} color={theme.colors.accent} />
      </Pressable>

      <Pressable
        onPress={onOpenInvitationHistory}
        accessibilityRole="button"
        style={[
          styles.historyShortcut,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: theme.radius.md
          }
        ]}
      >
        <Ionicons name="time-outline" size={18} color={theme.colors.textSecondary} />
        <AppText variant="body" weight="700" style={styles.flexText}>
          Invitation History
        </AppText>
        <Ionicons name="arrow-forward" size={18} color={theme.colors.accent} />
      </Pressable>

      {/* Add Staff 3-Option Bottom Sheet */}
      <AddStaffOptionsSheet
        visible={addSheetOpen}
        onClose={() => setAddSheetOpen(false)}
        onCreateStaffAccount={onOpenGiveStaffAccount}
        onGenerateJoiningCode={onOpenGenerateJoiningCode}
        onOpenInvitationHistory={onOpenInvitationHistory}
      />

      {/* Filter Sheet */}
      <ModalSheet
        visible={filterOpen}
        onClose={() => setFilterOpen(false)}
        title="Filter Staff"
      >
        <View style={styles.sheetList}>
          {(
            [
              { key: 'all', label: 'All Staff' },
              { key: 'available', label: 'Available' },
              { key: 'on_break', label: 'On Break' }
            ] as const
          ).map(opt => (
            <Pressable
              key={opt.key}
              onPress={() => {
                setStatusFilter(opt.key);
                setFilterOpen(false);
              }}
              style={[styles.sheetActionRow, { borderColor: theme.colors.border }]}
            >
              <AppText
                variant="body"
                weight={statusFilter === opt.key ? '700' : '500'}
                style={styles.flexText}
              >
                {opt.label}
              </AppText>
              {statusFilter === opt.key ? (
                <Ionicons name="checkmark" size={18} color={theme.colors.ink} />
              ) : null}
            </Pressable>
          ))}
        </View>
      </ModalSheet>

      {/* Organized Staff Details Sheet */}
      <ModalSheet
        visible={!!selectedBarber}
        onClose={() => setSelectedBarber(null)}
        title={selectedBarber?.name || 'Staff Details'}
        subtitle={
          selectedBarber
            ? `${getRoleDisplay(selectedLinkedStaff?.role)} · ${
                servingBarberIds.has(selectedBarber.id)
                  ? 'Serving'
                  : selectedBarber.is_active
                    ? 'Available'
                    : 'On Break'
              }`
            : undefined
        }
      >
        {selectedBarber ? (
          <View style={styles.sheetList}>
            {/* Personal & Salon Details */}
            <View style={[styles.detailCard, { borderColor: theme.colors.border }]}>
              <View style={styles.detailStatRow}>
                <AppText variant="caption" color="secondary">Staff ID</AppText>
                <AppText variant="caption" weight="700">
                  {(selectedBarber.user_id || selectedBarber.id).slice(0, 8).toUpperCase()}
                </AppText>
              </View>
              {selectedLinkedStaff?.profile?.phone ? (
                <View style={styles.detailStatRow}>
                  <AppText variant="caption" color="secondary">Phone</AppText>
                  <AppText variant="caption" weight="700">
                    {selectedLinkedStaff.profile.phone}
                  </AppText>
                </View>
              ) : null}
              <View style={styles.detailStatRow}>
                <AppText variant="caption" color="secondary">Specialization</AppText>
                <AppText variant="caption" weight="700">
                  {selectedBarber.specialization || 'General'}
                </AppText>
              </View>
              <View style={styles.detailStatRow}>
                <AppText variant="caption" color="secondary">Assigned chair</AppText>
                <AppText variant="caption" weight="700">{selectedBarber.name}</AppText>
              </View>
              <View style={styles.detailStatRow}>
                <AppText variant="caption" color="secondary">Working hours</AppText>
                <AppText variant="caption" weight="700">{hoursLabel}</AppText>
              </View>
              <View style={styles.detailStatRow}>
                <AppText variant="caption" color="secondary">Performance</AppText>
                <AppText variant="caption" weight="700">
                  {servedTodayByBarber.get(selectedBarber.id) ?? 0} today ·{' '}
                  {served30dByBarber.get(selectedBarber.id) ?? 0} (30d)
                </AppText>
              </View>
            </View>

            <Pressable
              style={[styles.sheetActionRow, { borderColor: theme.colors.border }]}
              onPress={() => {
                const target = selectedBarber;
                setSelectedBarber(null);
                setSkillModalBarber(target);
              }}
            >
              <Ionicons name="sparkles-outline" size={20} color={theme.colors.text} />
              <AppText variant="body" weight="600" style={styles.flexText}>
                Assigned services ({staffServices.filter(s => s.barber_id === selectedBarber.id).length})
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>

            <Pressable
              style={[styles.sheetActionRow, { borderColor: theme.colors.border }]}
              onPress={() => {
                const target = selectedBarber;
                setSelectedBarber(null);
                onToggleBarberActive(target);
              }}
            >
              <Ionicons name="swap-horizontal-outline" size={20} color={theme.colors.text} />
              <AppText variant="body" weight="600" style={styles.flexText}>
                {selectedBarber.is_active ? 'Set On Break' : 'Set Available'}
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>

            {onOpenSalaries ? (
              <Pressable
                style={[styles.sheetActionRow, { borderColor: theme.colors.border }]}
                onPress={() => {
                  setSelectedBarber(null);
                  onOpenSalaries();
                }}
              >
                <Ionicons name="cash-outline" size={20} color={theme.colors.text} />
                <AppText variant="body" weight="600" style={styles.flexText}>
                  Salary records
                </AppText>
                <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
              </Pressable>
            ) : null}

            <Pressable
              style={[styles.sheetActionRow, { borderColor: theme.colors.border }]}
              onPress={() => {
                const target = selectedBarber;
                const linked = selectedLinkedStaff;
                setSelectedBarber(null);
                onLeaveBarber(target, linked);
              }}
            >
              <Ionicons
                name="exit-outline"
                size={20}
                color={theme.colors.status.danger.solid}
              />
              <AppText variant="body" weight="600" color="danger" style={styles.flexText}>
                Release from salon
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>
          </View>
        ) : null}
      </ModalSheet>

      <StaffSkillModal
        visible={!!skillModalBarber}
        barber={skillModalBarber}
        services={services}
        existingSkills={staffServices}
        onClose={() => setSkillModalBarber(null)}
        onSave={onSaveBarberSkills}
      />

      <HireProfessionalModal
        visible={hireProfOpen}
        shopId={activeShop.id}
        shopName={activeShop.name}
        onClose={() => setHireProfOpen(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    marginBottom: 12
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  headerText: {
    flex: 1,
    gap: 2
  },
  searchBarWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
    minHeight: 46,
    gap: 8
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 8
  },
  filterIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center'
  },
  emptyCard: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 24
  },
  emptySubtitle: {
    textAlign: 'center'
  },
  cardsGap: {
    gap: 8
  },
  staffCard: {
    gap: 6
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  infoCol: {
    flex: 1,
    gap: 2
  },
  historyShortcut: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 14,
    minHeight: 50
  },
  sheetList: {
    gap: 8
  },
  detailCard: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
    marginBottom: 4
  },
  detailStatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 2
  },
  sheetActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48
  },
  flexText: {
    flex: 1
  }
});
