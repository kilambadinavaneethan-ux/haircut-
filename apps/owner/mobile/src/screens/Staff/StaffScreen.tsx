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
  FilterChips,
  LoadingState,
  ModalSheet,
  Screen,
  StatusPill,
  useTabBarHeight,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import { AddStaffOptionsSheet } from '../../components/AddStaffOptionsSheet';
import { LocationAttendanceModal } from '../../components/LocationAttendanceModal';
import { RemoveStaffModal } from '../../components/RemoveStaffModal';
import { StaffSkillModal } from '../../components/StaffSkillModal';
import { HireProfessionalModal } from './HireProfessionalModal';
import type { StaffMemberWithProfile } from '../../hooks/useOwnerData';

type StaffManagementFilter = 'active' | 'inactive' | 'former' | 'pending' | 'all';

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
  onGoToQueue?: () => void;
  onToggleBarberActive: (barber: Barber) => void;
  onLeaveBarber: (
    barber: Barber,
    linkedStaff?: StaffMemberWithProfile,
    reason?: string | null
  ) => Promise<{ ok: boolean; message: string }>;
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
  onGoToQueue,
  onToggleBarberActive,
  onLeaveBarber,
  onSaveBarberSkills
}: StaffScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StaffManagementFilter>('active');
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [locationAttendanceOpen, setLocationAttendanceOpen] = useState(false);
  const [hireProfOpen, setHireProfOpen] = useState(false);
  const [skillModalBarber, setSkillModalBarber] = useState<Barber | null>(null);
  const [selectedBarber, setSelectedBarber] = useState<Barber | null>(null);
  const [removeTarget, setRemoveTarget] = useState<{
    barber: Barber;
    linkedStaff?: StaffMemberWithProfile;
  } | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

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

  const isFormerBarber = (b: Barber) => b.membership_status === 'former';
  const activeBarbersList = useMemo(
    () => barbers.filter(b => !isFormerBarber(b) && b.is_active),
    [barbers]
  );
  const inactiveBarbersList = useMemo(
    () => barbers.filter(b => !isFormerBarber(b) && !b.is_active),
    [barbers]
  );
  const formerBarbersList = useMemo(() => barbers.filter(isFormerBarber), [barbers]);
  const staffCountText = useMemo(() => {
    const currentTotal = activeBarbersList.length + inactiveBarbersList.length;
    if (currentTotal === 0) return '0 active staff members';
    if (currentTotal === 1) {
      return activeBarbersList.length === 1 ? '1 active staff member' : '0 of 1 staff active';
    }
    return `${activeBarbersList.length} of ${currentTotal} staff active`;
  }, [activeBarbersList.length, inactiveBarbersList.length]);

  const filteredBarbers = useMemo(() => {
    if (statusFilter === 'pending') return [];
    const query = searchQuery.trim().toLowerCase();
    return barbers.filter(barber => {
      const former = isFormerBarber(barber);
      if (statusFilter === 'active' && (former || !barber.is_active)) return false;
      if (statusFilter === 'inactive' && (former || barber.is_active)) return false;
      if (statusFilter === 'former' && !former) return false;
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

  const handleConfirmRemoveStaff = async (reason: string) => {
    if (!removeTarget || removing) return;
    setRemoving(true);
    setRemoveError(null);
    const res = await onLeaveBarber(removeTarget.barber, removeTarget.linkedStaff, reason);
    setRemoving(false);
    if (!res.ok) {
      setRemoveError(res.message);
      return;
    }
    setRemoveTarget(null);
    trimlyAlert('Removed', 'Staff member removed from your salon successfully.');
  };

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
      bottomPadding={tabBarHeight + Math.max(insets.bottom, 12) + 20}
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
      </View>

      {/* 5-Filter Staff Management Bar */}
      <View style={styles.sectionGap}>
        <FilterChips
          scrollable
          options={[
            { key: 'active', label: `Active Staff (${activeBarbersList.length})` },
            { key: 'inactive', label: `Inactive Staff (${inactiveBarbersList.length})` },
            { key: 'former', label: `Former Staff (${formerBarbersList.length})` },
            { key: 'pending', label: 'Pending Invitations' },
            { key: 'all', label: `All Staff (${barbers.length})` }
          ]}
          value={statusFilter}
          onChange={v => setStatusFilter(v as StaffManagementFilter)}
        />
      </View>

      {statusFilter === 'pending' ? (
        <View style={styles.sectionGap}>
          <Card style={styles.emptyCard}>
            <Ionicons name="mail-open-outline" size={28} color={theme.colors.accent} />
            <AppText variant="body" weight="700">
              Pending Invitations
            </AppText>
            <AppText variant="caption" color="secondary" style={styles.emptySubtitle}>
              Review all pending direct Worker ID requests and active joining codes.
            </AppText>
            <Button
              label="Open Invitation History"
              variant="primary"
              icon="time-outline"
              onPress={onOpenInvitationHistory}
            />
          </Card>
        </View>
      ) : null}

      {loadingData && !refreshing ? (
        <View style={styles.sectionGap}>
          <LoadingState message="Loading staff roster..." size="small" />
        </View>
      ) : null}

      {statusFilter !== 'pending' && !loadingData && !dataError && barbers.length === 0 ? (
        <View style={styles.sectionGap}>
          <Card style={styles.emptyCard}>
            <Ionicons name="people-outline" size={28} color={theme.colors.textMuted} />
            <AppText variant="body" weight="700">
              No staff members yet
            </AppText>
            <AppText variant="caption" color="secondary" style={styles.emptySubtitle}>
              Create a staff account or invite an existing Trimmly stylist.
            </AppText>
            <Button
              label="Add Staff"
              variant="primary"
              icon="add"
              onPress={() => setAddSheetOpen(true)}
            />
          </Card>
        </View>
      ) : statusFilter !== 'pending' && filteredBarbers.length === 0 && !loadingData ? (
        <View style={styles.sectionGap}>
          <EmptyState
            icon="search-outline"
            title={
              statusFilter === 'former'
                ? 'No Former Staff'
                : statusFilter === 'inactive'
                  ? 'No Inactive Staff'
                  : 'No Matching Staff'
            }
            subtitle="Try a different filter, name, or ID."
          />
        </View>
      ) : statusFilter !== 'pending' ? (
        <View style={[styles.cardsGap, styles.sectionGap]}>
          {filteredBarbers.map(barber => {
            const linkedStaff = staffList.find(s => s.user_id === barber.user_id);
            const servedToday = servedTodayByBarber.get(barber.id) ?? 0;
            const roleLabel = getRoleDisplay(linkedStaff?.role);
            const former = isFormerBarber(barber);
            const isServing = !former && servingBarberIds.has(barber.id);
            const statusLabel = former
              ? 'Former'
              : isServing
                ? 'Serving'
                : barber.is_active
                  ? 'Available'
                  : 'On Break';
            const statusTone = former
              ? ('neutral' as const)
              : isServing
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
                      {former
                        ? `Removed${barber.removed_at ? ` · ${new Date(barber.removed_at).toLocaleDateString('en-IN')}` : ''}${barber.removal_reason ? ` · ${barber.removal_reason}` : ''}`
                        : `${roleLabel} · ${servedToday} served today`}
                    </AppText>
                  </View>

                  <StatusPill label={statusLabel} tone={statusTone} />
                  <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
                </View>
                {former ? (
                  <View style={styles.formerActions}>
                    <Button
                      label="Invite Again"
                      variant="outline"
                      size="sm"
                      icon="send-outline"
                      onPress={() => setHireProfOpen(true)}
                    />
                  </View>
                ) : null}
              </Card>
            );
          })}
        </View>
      ) : null}

      {/* Location & Attendance Control Shortcut */}
      <Pressable
        onPress={() => setLocationAttendanceOpen(true)}
        accessibilityRole="button"
        style={[
          styles.historyShortcut,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.accentBorder,
            borderRadius: theme.radius.lg,
            marginBottom: 8
          }
        ]}
      >
        <Ionicons name="location-outline" size={18} color={theme.colors.accent} />
        <AppText variant="body" weight="700" style={styles.flexText}>
          Location &amp; Attendance
        </AppText>
        <Ionicons name="arrow-forward" size={18} color={theme.colors.accent} />
      </Pressable>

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

      {/* Add Staff 4-Option Bottom Sheet */}
      <AddStaffOptionsSheet
        visible={addSheetOpen}
        onClose={() => setAddSheetOpen(false)}
        onSearchWorkerById={() => setHireProfOpen(true)}
        onCreateStaffAccount={onOpenGiveStaffAccount}
        onGenerateJoiningCode={onOpenGenerateJoiningCode}
        onOpenInvitationHistory={onOpenInvitationHistory}
      />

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
                <AppText variant="caption" color="secondary">
                  Staff ID
                </AppText>
                <AppText variant="caption" weight="700">
                  {(selectedBarber.user_id || selectedBarber.id).slice(0, 8).toUpperCase()}
                </AppText>
              </View>
              {selectedLinkedStaff?.profile?.phone ? (
                <View style={styles.detailStatRow}>
                  <AppText variant="caption" color="secondary">
                    Phone
                  </AppText>
                  <AppText variant="caption" weight="700">
                    {selectedLinkedStaff.profile.phone}
                  </AppText>
                </View>
              ) : null}
              <View style={styles.detailStatRow}>
                <AppText variant="caption" color="secondary">
                  Specialization
                </AppText>
                <AppText variant="caption" weight="700">
                  {selectedBarber.specialization || 'General'}
                </AppText>
              </View>
              <View style={styles.detailStatRow}>
                <AppText variant="caption" color="secondary">
                  Assigned chair
                </AppText>
                <AppText variant="caption" weight="700">
                  {selectedBarber.name}
                </AppText>
              </View>
              <View style={styles.detailStatRow}>
                <AppText variant="caption" color="secondary">
                  Working hours
                </AppText>
                <AppText variant="caption" weight="700">
                  {hoursLabel}
                </AppText>
              </View>
              <View style={styles.detailStatRow}>
                <AppText variant="caption" color="secondary">
                  Performance
                </AppText>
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
                Assigned services (
                {staffServices.filter(s => s.barber_id === selectedBarber.id).length})
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>

            {!isFormerBarber(selectedBarber) ? (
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
            ) : null}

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

            {isFormerBarber(selectedBarber) ? (
              <Pressable
                style={[styles.sheetActionRow, { borderColor: theme.colors.accentBorder }]}
                onPress={() => {
                  setSelectedBarber(null);
                  setHireProfOpen(true);
                }}
              >
                <Ionicons name="send-outline" size={20} color={theme.colors.accent} />
                <AppText variant="body" weight="600" style={styles.flexText}>
                  Invite Again (Search by Worker ID)
                </AppText>
                <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
              </Pressable>
            ) : (
              <Pressable
                style={[styles.sheetActionRow, { borderColor: theme.colors.border }]}
                onPress={() => {
                  const target = selectedBarber;
                  const linked = selectedLinkedStaff;
                  setSelectedBarber(null);
                  setRemoveError(null);
                  setRemoveTarget({ barber: target, linkedStaff: linked });
                }}
              >
                <Ionicons name="exit-outline" size={20} color={theme.colors.status.danger.solid} />
                <AppText variant="body" weight="600" color="danger" style={styles.flexText}>
                  Remove from Salon
                </AppText>
                <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
              </Pressable>
            )}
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
        activeShop={activeShop}
        onClose={() => setHireProfOpen(false)}
        onInviteSent={() => onOpenInvitationHistory()}
      />

      <RemoveStaffModal
        visible={!!removeTarget}
        shopId={activeShop.id}
        barber={removeTarget?.barber ?? null}
        fallbackJoinedAt={removeTarget?.linkedStaff?.created_at ?? removeTarget?.barber.created_at}
        fallbackCompletedCount={
          removeTarget ? (served30dByBarber.get(removeTarget.barber.id) ?? 0) : 0
        }
        removing={removing}
        errorMsg={removeError}
        onClose={() => {
          setRemoveTarget(null);
          setRemoveError(null);
        }}
        onConfirmRemove={reason => void handleConfirmRemoveStaff(reason)}
        onGoToQueue={onGoToQueue}
      />

      <LocationAttendanceModal
        visible={locationAttendanceOpen}
        activeShop={activeShop}
        onClose={() => setLocationAttendanceOpen(false)}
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
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  headerText: {
    flex: 1,
    minWidth: 0,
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
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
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
  },
  formerActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 6
  }
});
