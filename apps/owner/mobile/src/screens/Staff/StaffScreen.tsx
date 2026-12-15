import React, { useMemo, useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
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
  SearchBar,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import { StaffSkillModal } from '../../components/StaffSkillModal';
import { SwitchCodesCard } from '../../components/SwitchCodesCard';
import type { StaffMemberWithProfile } from '../../hooks/useOwnerData';

export interface StaffScreenProps {
  activeShop: Shop;
  barbers: Barber[];
  staffList: StaffMemberWithProfile[];
  services: Service[];
  staffServices: StaffService[];
  completedEntries30d?: QueueEntryWithDetails[];
  loadingData: boolean;
  refreshing: boolean;
  dataError: string | null;
  onRetry: () => void;
  onRefresh: () => void;
  onOpenGiveStaffAccount: () => void;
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

function getBarberReferralCode(barber: Barber): string {
  if (barber.referral_code) return barber.referral_code;
  const firstWord = barber.name
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .trim()
    .split(/\s+/)[0];
  return `STF-${(firstWord || 'BARBER').toUpperCase()}`;
}

export function StaffScreen({
  activeShop,
  barbers,
  staffList,
  services,
  staffServices,
  completedEntries30d = [],
  loadingData,
  refreshing,
  dataError,
  onRetry,
  onRefresh,
  onOpenGiveStaffAccount,
  onToggleBarberActive,
  onLeaveBarber,
  onSaveBarberSkills
}: StaffScreenProps) {
  const theme = useTheme();
  const [searchQuery, setSearchQuery] = useState('');
  const [skillModalBarber, setSkillModalBarber] = useState<Barber | null>(null);
  const [selectedBarber, setSelectedBarber] = useState<Barber | null>(null);

  const shopTz = activeShop.timezone || 'Asia/Kolkata';
  const todayStr = useMemo(() => formatShopLocalDate(Date.now(), shopTz), [shopTz]);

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

  const filteredBarbers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return barbers;

    return barbers.filter(barber => {
      const linkedStaff = staffList.find(s => s.user_id === barber.user_id);
      const roleLabel = (linkedStaff?.role || 'barber').replace('_', ' ').toLowerCase();
      const phone = (linkedStaff?.profile?.phone || '').toLowerCase();
      const refCode = getBarberReferralCode(barber).toLowerCase();
      return (
        barber.name.toLowerCase().includes(query) ||
        roleLabel.includes(query) ||
        phone.includes(query) ||
        refCode.includes(query) ||
        (barber.specialization || '').toLowerCase().includes(query)
      );
    });
  }, [barbers, searchQuery, staffList]);

  const handleCopyBarberCode = async (barber: Barber) => {
    const code = getBarberReferralCode(barber);
    await Clipboard.setStringAsync(code);
    Alert.alert('Code Copied', `${barber.name}'s referral code (${code}) was copied to clipboard.`);
  };

  const handleShareBarberCode = async (barber: Barber) => {
    const code = getBarberReferralCode(barber);
    try {
      await Share.share({
        message: `Book your cut with ${barber.name} at ${activeShop.name} on QuickCut! Use referral code ${code} during sign-up.`
      });
    } catch {
      Alert.alert('Share Failed', 'Could not open share sheet.');
    }
  };

  const selectedLinkedStaff = selectedBarber
    ? staffList.find(s => s.user_id === selectedBarber.user_id)
    : undefined;

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={onRefresh}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 28}
      edges={['left', 'right']}
    >
      {dataError ? (
        <View style={styles.sectionGap}>
          <ErrorBanner message={dataError} onRetry={onRetry} />
        </View>
      ) : null}

      <View style={[styles.headerRow, styles.sectionGap]}>
        <View style={styles.headerText}>
          <AppText variant="heading" weight="800">
            Staff Management
          </AppText>
          <AppText variant="caption" color="secondary">
            {barbers.filter(b => b.is_active).length} active of {barbers.length} staff
          </AppText>
        </View>

        <Button
          label="Add Staff"
          variant="primary"
          size="sm"
          icon="person-add-outline"
          onPress={onOpenGiveStaffAccount}
        />
      </View>

      <SearchBar
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder="Search staff..."
        accessibilityLabel="Search staff members"
        style={styles.sectionGap}
      />

      {loadingData && !refreshing ? (
        <View style={styles.sectionGap}>
          <LoadingState message="Loading staff roster..." size="small" />
        </View>
      ) : null}

      {barbers.length === 0 ? (
        <View style={styles.sectionGap}>
          <EmptyState
            icon="people-outline"
            title="No Staff Added Yet"
            subtitle="Add a staff account or generate a one-time shop joining code below."
            actionLabel="Add Staff"
            onAction={onOpenGiveStaffAccount}
          />
        </View>
      ) : filteredBarbers.length === 0 ? (
        <View style={styles.sectionGap}>
          <EmptyState
            icon="search-outline"
            title="No Matching Staff"
            subtitle={`No staff member matched "${searchQuery.trim()}".`}
          />
        </View>
      ) : (
        <View style={[styles.cardsGap, styles.sectionGap]}>
          {filteredBarbers.map(barber => {
            const linkedStaff = staffList.find(s => s.user_id === barber.user_id);
            const servedToday = servedTodayByBarber.get(barber.id) ?? 0;
            const roleOrSpec =
              barber.specialization ||
              (linkedStaff?.role ? linkedStaff.role.replace('_', ' ') : 'Stylist');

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
                      {roleOrSpec} · {servedToday} served today
                    </AppText>
                  </View>

                  <StatusPill
                    label={barber.is_active ? 'Available' : 'On Break'}
                    tone={barber.is_active ? 'success' : 'neutral'}
                  />
                  <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
                </View>
              </Card>
            );
          })}
        </View>
      )}

      <SwitchCodesCard shopId={activeShop.id} shopName={activeShop.name} />

      {/* Staff Details Sheet */}
      <ModalSheet
        visible={!!selectedBarber}
        onClose={() => setSelectedBarber(null)}
        title={selectedBarber?.name || 'Staff Details'}
        subtitle={
          selectedBarber
            ? `${selectedBarber.specialization || 'Stylist'} · ${
                selectedBarber.is_active ? 'Available' : 'On Break'
              }`
            : undefined
        }
      >
        {selectedBarber ? (
          <View style={styles.sheetList}>
            <View style={styles.detailStats}>
              <View style={styles.detailStatRow}>
                <AppText variant="caption" color="secondary">Customers served today</AppText>
                <AppText variant="body" weight="700">
                  {servedTodayByBarber.get(selectedBarber.id) ?? 0}
                </AppText>
              </View>
              <View style={styles.detailStatRow}>
                <AppText variant="caption" color="secondary">Assigned services</AppText>
                <AppText variant="body" weight="700">
                  {staffServices.filter(s => s.barber_id === selectedBarber.id).length}
                </AppText>
              </View>
              <View style={styles.detailStatRow}>
                <AppText variant="caption" color="secondary">Referral code</AppText>
                <AppText variant="body" weight="700" color="accent">
                  {getBarberReferralCode(selectedBarber)}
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
                Manage services & skills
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

            <Pressable
              style={[styles.sheetActionRow, { borderColor: theme.colors.border }]}
              onPress={() => void handleCopyBarberCode(selectedBarber)}
            >
              <Ionicons name="copy-outline" size={20} color={theme.colors.text} />
              <AppText variant="body" weight="600" style={styles.flexText}>
                Copy referral code
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>

            <Pressable
              style={[styles.sheetActionRow, { borderColor: theme.colors.border }]}
              onPress={() => void handleShareBarberCode(selectedBarber)}
            >
              <Ionicons name="share-social-outline" size={20} color={theme.colors.text} />
              <AppText variant="body" weight="600" style={styles.flexText}>
                Share referral code
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>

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
  sheetList: {
    gap: 8
  },
  detailStats: {
    gap: 4,
    marginBottom: 6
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
