import React from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Barber, Shop } from '@quickcut/shared';
import { ownerTheme } from '../theme';
import { FLOATING_TAB_BAR_HEIGHT } from '../components/FloatingTabBar';
import { SectionCard } from '../components/SectionCard';
import { SwitchCodesCard } from '../components/SwitchCodesCard';
import { StaffMemberWithProfile } from '../hooks/useOwnerData';

export interface StaffScreenProps {
  activeShop: Shop;
  barbers: Barber[];
  staffList: StaffMemberWithProfile[];
  loadingData: boolean;
  refreshing: boolean;
  dataError: string | null;
  bottomInset: number;
  onRetry: () => void;
  onRefresh: () => void;
  onOpenGiveStaffAccount: () => void;
  onToggleBarberActive: (barber: Barber) => void;
  onDeleteBarber: (barberId: string, name: string) => void;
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
  loadingData,
  refreshing,
  dataError,
  bottomInset,
  onRetry,
  onRefresh,
  onOpenGiveStaffAccount,
  onToggleBarberActive,
  onDeleteBarber
}: StaffScreenProps) {
  const handleCopyBarberCode = async (barber: Barber) => {
    const code = getBarberReferralCode(barber);
    await Clipboard.setStringAsync(code);
    Alert.alert(
      'Code Copied',
      `${barber.name}'s referral code (${code}) was copied to clipboard.`
    );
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

      {/* Header */}
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.title}>Staff Barbers & Accounts</Text>
          <Text style={styles.subtitle}>
            {barbers.length} {barbers.length === 1 ? 'Barber' : 'Barbers'}{' '}
            Assigned
          </Text>
        </View>

        <TouchableOpacity
          style={styles.addBtn}
          onPress={onOpenGiveStaffAccount}
          activeOpacity={0.85}
        >
          <Ionicons
            name="person-add-outline"
            size={15}
            color={ownerTheme.accentText}
          />
          <Text style={styles.addBtnText}>Give Staff Account</Text>
        </TouchableOpacity>
      </View>

      {loadingData && !refreshing ? (
        <ActivityIndicator
          size="small"
          color={ownerTheme.accent}
          style={styles.loader}
        />
      ) : null}

      {/* Roster Section */}
      {barbers.length === 0 ? (
        <SectionCard>
          <View style={styles.emptyBox}>
            <Ionicons
              name="people-outline"
              size={34}
              color={ownerTheme.textMuted}
            />
            <Text style={styles.emptyTitle}>No Staff Barbers Added Yet</Text>
            <Text style={styles.emptySubtitle}>
              Give barbers login credentials or generate a one-time shop switch code below.
            </Text>
          </View>
        </SectionCard>
      ) : (
        barbers.map((barber) => {
          const linkedStaff = staffList.find(
            (s) => s.user_id === barber.user_id
          );
          const staffProfile = linkedStaff?.profile;
          const refCode = getBarberReferralCode(barber);

          return (
            <View key={barber.id} style={styles.staffCard}>
              <View style={styles.cardTop}>
                <View style={styles.avatarCircle}>
                  <Ionicons
                    name="cut-outline"
                    size={18}
                    color={ownerTheme.accent}
                  />
                </View>

                <View style={styles.infoCol}>
                  <View style={styles.nameRow}>
                    <Text style={styles.barberName} numberOfLines={1}>
                      {barber.name}
                    </Text>
                    <View style={styles.rolePill}>
                      <Text style={styles.roleText}>
                        {(linkedStaff?.role || 'barber')
                          .replace('_', ' ')
                          .toUpperCase()}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.metaText} numberOfLines={1}>
                    {barber.user_id
                      ? `ID: ${barber.user_id.slice(0, 8)}`
                      : 'Local Station'}
                    {staffProfile?.phone ? ` • ${staffProfile.phone}` : ''}
                  </Text>
                </View>

                <TouchableOpacity
                  style={[
                    styles.statusChip,
                    barber.is_active
                      ? styles.statusActive
                      : styles.statusBreak
                  ]}
                  onPress={() => onToggleBarberActive(barber)}
                  activeOpacity={0.85}
                >
                  <View
                    style={[
                      styles.statusDot,
                      {
                        backgroundColor: barber.is_active
                          ? ownerTheme.success
                          : ownerTheme.textMuted
                      }
                    ]}
                  />
                  <Text
                    style={[
                      styles.statusText,
                      {
                        color: barber.is_active
                          ? ownerTheme.success
                          : ownerTheme.textSecondary
                      }
                    ]}
                  >
                    {barber.is_active ? 'Serving' : 'On Break'}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Personal Referral Code */}
              <View style={styles.refBar}>
                <View style={styles.refLeft}>
                  <Text style={styles.refLabel}>Referral Code</Text>
                  <Text style={styles.refCode} selectable>
                    {refCode}
                  </Text>
                </View>

                <View style={styles.refActions}>
                  <TouchableOpacity
                    style={styles.refActionBtn}
                    onPress={() => void handleCopyBarberCode(barber)}
                  >
                    <Ionicons
                      name="copy-outline"
                      size={13}
                      color={ownerTheme.accent}
                    />
                    <Text style={styles.refActionText}>Copy</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.refActionBtn}
                    onPress={() => void handleShareBarberCode(barber)}
                  >
                    <Ionicons
                      name="share-outline"
                      size={13}
                      color={ownerTheme.accent}
                    />
                    <Text style={styles.refActionText}>Share</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Actions */}
              <View style={styles.cardActions}>
                <TouchableOpacity
                  style={styles.toggleBtn}
                  onPress={() => onToggleBarberActive(barber)}
                >
                  <Text style={styles.toggleBtnText}>
                    {barber.is_active ? 'Set On Break' : 'Set Serving'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.deleteBtn}
                  onPress={() => onDeleteBarber(barber.id, barber.name)}
                >
                  <Text style={styles.deleteBtnText}>Remove</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })
      )}

      {/* One-time Shop Switch Codes */}
      <SwitchCodesCard shopId={activeShop.id} shopName={activeShop.name} />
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
    gap: 6,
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
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 18,
    gap: 8
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: ownerTheme.textPrimary
  },
  emptySubtitle: {
    fontSize: 12,
    color: ownerTheme.textSecondary,
    textAlign: 'center',
    lineHeight: 18
  },
  staffCard: {
    backgroundColor: ownerTheme.surface,
    borderRadius: ownerTheme.radii.lg,
    borderWidth: 1,
    borderColor: ownerTheme.border,
    padding: 14,
    marginBottom: 12
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  avatarCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: ownerTheme.background,
    borderWidth: 1,
    borderColor: ownerTheme.accentBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  infoCol: {
    flex: 1,
    minWidth: 0
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  barberName: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '800',
    color: ownerTheme.textPrimary
  },
  rolePill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.accentSoft,
    borderWidth: 1,
    borderColor: ownerTheme.accentBorder
  },
  roleText: {
    fontSize: 9,
    fontWeight: '800',
    color: ownerTheme.accent
  },
  metaText: {
    fontSize: 11,
    color: ownerTheme.textMuted,
    marginTop: 2
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: ownerTheme.radii.pill,
    borderWidth: 1
  },
  statusActive: {
    backgroundColor: ownerTheme.successBg,
    borderColor: ownerTheme.successBorder
  },
  statusBreak: {
    backgroundColor: ownerTheme.surface2,
    borderColor: ownerTheme.border
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700'
  },
  refBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.background,
    borderWidth: 1,
    borderColor: ownerTheme.borderSubtle
  },
  refLeft: {
    flex: 1,
    minWidth: 0
  },
  refLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: ownerTheme.textMuted
  },
  refCode: {
    fontSize: 13,
    fontWeight: '800',
    color: ownerTheme.accent,
    letterSpacing: 0.6,
    marginTop: 1
  },
  refActions: {
    flexDirection: 'row',
    gap: 6
  },
  refActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.accentSoft,
    borderWidth: 1,
    borderColor: ownerTheme.accentBorder
  },
  refActionText: {
    fontSize: 11,
    fontWeight: '700',
    color: ownerTheme.accent
  },
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: ownerTheme.borderSubtle
  },
  toggleBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.surface2,
    borderWidth: 1,
    borderColor: ownerTheme.border
  },
  toggleBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: ownerTheme.textPrimary
  },
  deleteBtn: {
    paddingHorizontal: 11,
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
