import React, { useMemo, useState } from 'react';
import { Alert, Share, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Barber, Service, Shop, StaffService } from '@quickcut/shared';
import {
  AppText,
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingState,
  Screen,
  SearchBar,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import { SwitchCodesCard } from '../../components/SwitchCodesCard';
import { StaffSkillModal } from '../../components/StaffSkillModal';
import type { StaffMemberWithProfile } from '../../hooks/useOwnerData';

export interface StaffScreenProps {
  activeShop: Shop;
  barbers: Barber[];
  staffList: StaffMemberWithProfile[];
  services: Service[];
  staffServices: StaffService[];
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

  const filteredBarbers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return barbers;

    return barbers.filter(barber => {
      const linkedStaff = staffList.find(s => s.user_id === barber.user_id);
      const roleLabel = (linkedStaff?.role || 'barber').replace('_', ' ').toLowerCase();
      const phone = (linkedStaff?.profile?.phone || '').toLowerCase();
      const refCode = getBarberReferralCode(barber).toLowerCase();
      const statusLabel = barber.is_active ? 'serving' : 'on break';
      return (
        barber.name.toLowerCase().includes(query) ||
        roleLabel.includes(query) ||
        phone.includes(query) ||
        refCode.includes(query) ||
        statusLabel.includes(query) ||
        (barber.user_id || '').toLowerCase().includes(query) ||
        barber.id.toLowerCase().includes(query)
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

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={onRefresh}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 32}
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
            Staff Barbers & Accounts
          </AppText>
          <AppText variant="caption" color="secondary">
            {barbers.length} {barbers.length === 1 ? 'Barber' : 'Barbers'} Assigned
          </AppText>
        </View>

        <Button
          label="Give Account"
          variant="primary"
          size="sm"
          icon="person-add-outline"
          onPress={onOpenGiveStaffAccount}
        />
      </View>

      <SearchBar
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder="Search staff by name, role, phone, or code..."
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
            title="No Staff Barbers Added Yet"
            subtitle="Give barbers login credentials or generate a one-time shop switch code below."
          />
        </View>
      ) : filteredBarbers.length === 0 ? (
        <View style={styles.sectionGap}>
          <EmptyState
            icon="search-outline"
            title="No Matching Staff Found"
            subtitle={`No staff member matched "${searchQuery.trim()}". Try searching another name, phone, or code.`}
          />
        </View>
      ) : (
        <View style={[styles.cardsGap, styles.sectionGap]}>
          {filteredBarbers.map(barber => {
            const linkedStaff = staffList.find(s => s.user_id === barber.user_id);
            const staffProfile = linkedStaff?.profile;
            const refCode = getBarberReferralCode(barber);

            return (
              <Card key={barber.id} style={styles.staffCard}>
                <View style={styles.cardTop}>
                  <Avatar name={barber.name} size="md" variant="ink" />

                  <View style={styles.infoCol}>
                    <View style={styles.nameRow}>
                      <AppText
                        variant="subheading"
                        weight="700"
                        numberOfLines={1}
                        style={styles.barberName}
                      >
                        {barber.name}
                      </AppText>
                      <StatusPill
                        label={(linkedStaff?.role || 'barber').replace('_', ' ').toUpperCase()}
                        tone="accent"
                      />
                    </View>

                    <AppText variant="caption" color="muted" numberOfLines={1}>
                      {barber.user_id ? `ID: ${barber.user_id.slice(0, 8)}` : 'Local Station'}
                      {staffProfile?.phone ? ` • ${staffProfile.phone}` : ''}
                    </AppText>
                    <AppText variant="micro" color="secondary" numberOfLines={1}>
                      {barber.gender ? `${barber.gender.toUpperCase()} · ` : ''}
                      {barber.specialization ? `${barber.specialization} · ` : ''}
                      {staffServices.filter(s => s.barber_id === barber.id).length} assigned
                      services
                    </AppText>
                  </View>

                  <StatusPill
                    label={barber.is_active ? 'Serving' : 'On Break'}
                    tone={barber.is_active ? 'success' : 'neutral'}
                  />
                </View>

                <Card muted padding={theme.spacing.sm} style={styles.refBar}>
                  <View style={styles.refLeft}>
                    <AppText variant="micro" color="muted" weight="700">
                      REFERRAL CODE
                    </AppText>
                    <AppText variant="body" color="accent" weight="800" selectable>
                      {refCode}
                    </AppText>
                  </View>
                  <Button
                    label="Copy"
                    variant="outline"
                    size="sm"
                    icon="copy-outline"
                    onPress={() => void handleCopyBarberCode(barber)}
                  />
                  <Button
                    label="Share"
                    variant="outline"
                    size="sm"
                    icon="share-outline"
                    onPress={() => void handleShareBarberCode(barber)}
                  />
                </Card>

                <View style={styles.cardActions}>
                  <Button
                    label="Skills"
                    variant="accent"
                    size="sm"
                    icon="sparkles-outline"
                    onPress={() => setSkillModalBarber(barber)}
                  />
                  <Button
                    label={barber.is_active ? 'Set On Break' : 'Set Serving'}
                    variant="outline"
                    size="sm"
                    onPress={() => onToggleBarberActive(barber)}
                    style={styles.flexBtn}
                  />
                  <Button
                    label="Leave"
                    variant="outline"
                    size="sm"
                    icon="exit-outline"
                    onPress={() => onLeaveBarber(barber, linkedStaff)}
                  />
                </View>
              </Card>
            );
          })}
        </View>
      )}

      <SwitchCodesCard shopId={activeShop.id} shopName={activeShop.name} />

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
    marginBottom: 16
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
    gap: 12
  },
  staffCard: {
    gap: 12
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
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  barberName: {
    flexShrink: 1
  },
  refBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  refLeft: {
    flex: 1,
    gap: 2
  },
  cardActions: {
    flexDirection: 'row',
    gap: 10
  },
  flexBtn: {
    flex: 1
  }
});
