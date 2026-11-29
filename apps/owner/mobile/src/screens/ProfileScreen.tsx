import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  PlatformSettings,
  Profile,
  Shop,
  formatCommissionNoticeForApp
} from '@quickcut/shared';
import { ownerTheme } from '../theme';
import { FLOATING_TAB_BAR_HEIGHT } from '../components/FloatingTabBar';
import { DetailRow } from '../components/DetailRow';
import { LatLngPoint, LocationPicker } from '../components/LocationPicker';
import { SectionCard } from '../components/SectionCard';
import { formatTimeHHMM } from '../utils/stats';

export interface ProfileScreenProps {
  ownerEmail: string;
  ownerName: string;
  ownerProfile: Profile | null;
  shops: Shop[];
  activeShop: Shop;
  platformSettings: PlatformSettings;
  commissionThisMonth: number;
  bottomInset: number;
  scrollToLocationSignal: number;
  onSelectShop: (shopId: string) => void;
  onOpenAddShop: () => void;
  onOpenEditShop: (shop: Shop) => void;
  onSavePersonalDetails: (updates: {
    full_name: string;
    phone: string | null;
  }) => Promise<{ ok: boolean; error?: string }>;
  onSaveShopLocation: (
    shopId: string,
    coords: LatLngPoint
  ) => Promise<{ ok: boolean; error?: string }>;
  onSignOut: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'QO';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getShopStatusMeta(status: Shop['status']) {
  if (status === 'approved') {
    return {
      label: 'Approved',
      color: ownerTheme.success,
      bg: ownerTheme.successBg,
      border: ownerTheme.successBorder
    };
  }
  if (status === 'suspended') {
    return {
      label: 'Suspended',
      color: ownerTheme.danger,
      bg: ownerTheme.dangerBg,
      border: ownerTheme.dangerBorder
    };
  }
  return {
    label: 'Pending',
    color: ownerTheme.warning,
    bg: ownerTheme.warningBg,
    border: ownerTheme.warningBorder
  };
}

export function ProfileScreen({
  ownerEmail,
  ownerName,
  ownerProfile,
  shops,
  activeShop,
  platformSettings,
  commissionThisMonth,
  bottomInset,
  scrollToLocationSignal,
  onSelectShop,
  onOpenAddShop,
  onOpenEditShop,
  onSavePersonalDetails,
  onSaveShopLocation,
  onSignOut
}: ProfileScreenProps) {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const locationSectionYRef = useRef(0);

  const displayName =
    ownerProfile?.full_name?.trim() ||
    ownerName ||
    ownerEmail.split('@')[0] ||
    'Shop Owner';

  // Personal details form state
  const [editingPersonal, setEditingPersonal] = useState(false);
  const [nameInput, setNameInput] = useState(displayName);
  const [phoneInput, setPhoneInput] = useState(ownerProfile?.phone || '');
  const [savingPersonal, setSavingPersonal] = useState(false);
  const [personalError, setPersonalError] = useState<string | null>(null);
  const [personalSuccess, setPersonalSuccess] = useState<string | null>(null);

  // Location picker draft for active shop
  const [draftLocation, setDraftLocation] = useState<LatLngPoint | null>(
    activeShop.latitude != null && activeShop.longitude != null
      ? { latitude: activeShop.latitude, longitude: activeShop.longitude }
      : null
  );

  useEffect(() => {
    if (!editingPersonal) {
      setNameInput(displayName);
      setPhoneInput(ownerProfile?.phone || '');
    }
  }, [displayName, editingPersonal, ownerProfile?.phone]);

  useEffect(() => {
    setDraftLocation(
      activeShop.latitude != null && activeShop.longitude != null
        ? { latitude: activeShop.latitude, longitude: activeShop.longitude }
        : null
    );
  }, [activeShop.id, activeShop.latitude, activeShop.longitude]);

  useEffect(() => {
    if (scrollToLocationSignal > 0) {
      const timer = setTimeout(() => {
        scrollRef.current?.scrollTo({
          y: Math.max(0, locationSectionYRef.current - 12),
          animated: true
        });
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [scrollToLocationSignal]);

  const handleSavePersonal = async () => {
    const trimmedName = nameInput.trim();
    if (trimmedName.length < 2) {
      setPersonalError('Full name must be at least 2 characters.');
      setPersonalSuccess(null);
      return;
    }

    setSavingPersonal(true);
    setPersonalError(null);
    setPersonalSuccess(null);
    const res = await onSavePersonalDetails({
      full_name: trimmedName,
      phone: phoneInput.trim() || null
    });
    setSavingPersonal(false);

    if (res.ok) {
      setEditingPersonal(false);
      setPersonalSuccess('Personal details saved.');
    } else {
      setPersonalError(res.error || 'Could not update personal details.');
    }
  };

  const shopReferralCode =
    activeShop.referral_code ||
    `${activeShop.name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}2026`;

  const handleShareReferral = async () => {
    try {
      await Share.share({
        message: `Join ${activeShop.name} on QuickCut! Use my owner referral code ${shopReferralCode} when signing up in the QuickCut Customer App.`
      });
    } catch {
      Alert.alert('Share Failed', 'Could not open share dialog.');
    }
  };

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: FLOATING_TAB_BAR_HEIGHT + bottomInset + 28 }
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* a. Identity Card */}
      <View style={styles.identityCard}>
        <View style={styles.avatarCircle}>
          <Text style={styles.avatarInitials}>{getInitials(displayName)}</Text>
        </View>
        <Text style={styles.identityName}>{displayName}</Text>
        <View style={styles.ownerBadge}>
          <Ionicons
            name="shield-checkmark-outline"
            size={12}
            color={ownerTheme.accent}
          />
          <Text style={styles.ownerBadgeText}>Shop owner</Text>
        </View>
        <Text style={styles.identityEmail} selectable>
          {ownerEmail}
        </Text>
      </View>

      {/* b. Personal Details */}
      <SectionCard
        title="Personal details"
        rightSlot={
          !editingPersonal ? (
            <TouchableOpacity
              style={styles.editLinkBtn}
              onPress={() => {
                setPersonalError(null);
                setPersonalSuccess(null);
                setEditingPersonal(true);
              }}
            >
              <Ionicons
                name="create-outline"
                size={14}
                color={ownerTheme.accent}
              />
              <Text style={styles.editLinkText}>Edit</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.editActionGroup}>
              <TouchableOpacity
                style={styles.cancelEditBtn}
                onPress={() => {
                  setEditingPersonal(false);
                  setPersonalError(null);
                }}
                disabled={savingPersonal}
              >
                <Text style={styles.cancelEditText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveEditBtn}
                onPress={handleSavePersonal}
                disabled={savingPersonal}
              >
                {savingPersonal ? (
                  <ActivityIndicator
                    size="small"
                    color={ownerTheme.accentText}
                  />
                ) : (
                  <Text style={styles.saveEditText}>Save</Text>
                )}
              </TouchableOpacity>
            </View>
          )
        }
      >
        {personalError ? (
          <View style={styles.errorBox}>
            <Ionicons
              name="alert-circle-outline"
              size={15}
              color={ownerTheme.danger}
            />
            <Text style={styles.errorText}>{personalError}</Text>
          </View>
        ) : null}

        {personalSuccess ? (
          <View style={styles.successBox}>
            <Ionicons
              name="checkmark-circle-outline"
              size={15}
              color={ownerTheme.success}
            />
            <Text style={styles.successText}>{personalSuccess}</Text>
          </View>
        ) : null}

        <DetailRow
          label="Full name"
          iconName="person-outline"
          value={displayName}
        >
          {editingPersonal ? (
            <TextInput
              style={styles.input}
              value={nameInput}
              onChangeText={setNameInput}
              placeholder="Your full name"
              placeholderTextColor={ownerTheme.textMuted}
              editable={!savingPersonal}
            />
          ) : undefined}
        </DetailRow>

        <DetailRow
          label="Phone"
          iconName="call-outline"
          value={ownerProfile?.phone || 'Not set'}
        >
          {editingPersonal ? (
            <TextInput
              style={styles.input}
              value={phoneInput}
              onChangeText={setPhoneInput}
              placeholder="+91 98765 12345"
              placeholderTextColor={ownerTheme.textMuted}
              keyboardType="phone-pad"
              editable={!savingPersonal}
            />
          ) : undefined}
        </DetailRow>

        <DetailRow
          label="Email"
          iconName="mail-outline"
          value={ownerEmail}
          locked
          isLast
        />
      </SectionCard>

      {/* c. My Shops */}
      <SectionCard
        title={`My shops (${shops.length})`}
        subtitle="Tap a shop card to make it active across the app."
        rightSlot={
          <TouchableOpacity
            style={styles.addShopInlineBtn}
            onPress={onOpenAddShop}
          >
            <Ionicons name="add" size={14} color={ownerTheme.accentText} />
            <Text style={styles.addShopInlineText}>Add shop</Text>
          </TouchableOpacity>
        }
      >
        {shops.map((shop) => {
          const isActive = shop.id === activeShop.id;
          const statusMeta = getShopStatusMeta(shop.status);
          const hours = `${formatTimeHHMM(shop.opening_time)} – ${formatTimeHHMM(
            shop.closing_time
          )}`;

          return (
            <TouchableOpacity
              key={shop.id}
              style={[styles.shopCard, isActive && styles.shopCardActive]}
              onPress={() => onSelectShop(shop.id)}
              activeOpacity={0.85}
            >
              <View style={styles.shopCardHeader}>
                <View style={styles.shopCardTitleWrap}>
                  <Text style={styles.shopCardName} numberOfLines={1}>
                    {shop.name}
                  </Text>
                  {isActive ? (
                    <View style={styles.activeBadge}>
                      <Text style={styles.activeBadgeText}>ACTIVE</Text>
                    </View>
                  ) : null}
                </View>

                <View
                  style={[
                    styles.statusChip,
                    {
                      backgroundColor: statusMeta.bg,
                      borderColor: statusMeta.border
                    }
                  ]}
                >
                  <Text
                    style={[styles.statusChipText, { color: statusMeta.color }]}
                  >
                    {statusMeta.label}
                  </Text>
                </View>
              </View>

              <Text style={styles.shopCardLine} numberOfLines={2}>
                {shop.address}
              </Text>
              <Text style={styles.shopCardMeta}>
                {shop.phone ? `${shop.phone} • ` : ''}Hours: {hours} • Queue:{' '}
                {shop.is_queue_paused ? 'Paused' : 'Open'}
              </Text>

              <TouchableOpacity
                style={styles.editShopBtn}
                onPress={() => onOpenEditShop(shop)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name="create-outline"
                  size={14}
                  color={ownerTheme.accent}
                />
                <Text style={styles.editShopBtnText}>Edit shop details</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          );
        })}
      </SectionCard>

      {/* d. Shop Location */}
      <View
        onLayout={(event) => {
          locationSectionYRef.current = event.nativeEvent.layout.y;
        }}
      >
        <SectionCard
          title="Shop location"
          subtitle={`Set map pin for ${activeShop.name}`}
        >
          <LocationPicker
            value={draftLocation}
            onChange={setDraftLocation}
            onSave={(coords) => onSaveShopLocation(activeShop.id, coords)}
            mapHeight={220}
          />
        </SectionCard>
      </View>

      {/* e. Owner Referral Code Card */}
      <SectionCard
        title="Shop owner referral code"
        subtitle={`Give this code to customers signing up for ${activeShop.name}.`}
      >
        <View style={styles.referralRow}>
          <View style={styles.referralBox}>
            <Text style={styles.referralCode} selectable>
              {shopReferralCode}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.shareBtn}
            onPress={handleShareReferral}
            activeOpacity={0.85}
          >
            <Ionicons
              name="share-social-outline"
              size={15}
              color={ownerTheme.accentText}
            />
            <Text style={styles.shareBtnText}>Share</Text>
          </TouchableOpacity>
        </View>
      </SectionCard>

      {/* f. Platform Commission / Zero-Fee Guarantee */}
      <View style={styles.guaranteeBox}>
        <View style={styles.guaranteeHeader}>
          <Ionicons
            name="shield-checkmark-outline"
            size={18}
            color={ownerTheme.success}
          />
          <Text style={styles.guaranteeTitle}>
            {platformSettings.commission_value > 0
              ? 'Platform Commission Policy'
              : 'QuickCut Zero-Fee Guarantee'}
          </Text>
        </View>
        <Text style={styles.guaranteeDesc}>
          {platformSettings.commission_value > 0
            ? formatCommissionNoticeForApp(platformSettings)
            : 'QuickCut operates on a strict ₹0 platform fee model. Every rupee paid by customers belongs 100% to your barbershop. There are no hidden fees, cuts, or percentages deducted.'}
        </Text>
        <Text
          style={{
            marginTop: 8,
            fontSize: 12,
            fontWeight: '700',
            color: ownerTheme.accent
          }}
        >
          Commission this month: Rs{' '}
          {Number.isInteger(commissionThisMonth)
            ? commissionThisMonth
            : commissionThisMonth.toFixed(2)}
        </Text>
      </View>

      {/* g. Sign Out */}
      <TouchableOpacity
        style={styles.signOutBtn}
        onPress={onSignOut}
        activeOpacity={0.85}
      >
        <Ionicons
          name="log-out-outline"
          size={18}
          color={ownerTheme.danger}
        />
        <Text style={styles.signOutText}>Sign Out</Text>
      </TouchableOpacity>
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
  identityCard: {
    backgroundColor: ownerTheme.surface,
    borderRadius: ownerTheme.radii.xl,
    borderWidth: 1,
    borderColor: ownerTheme.border,
    paddingVertical: 20,
    paddingHorizontal: 16,
    alignItems: 'center',
    marginBottom: 14
  },
  avatarCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: ownerTheme.surface2,
    borderWidth: 2,
    borderColor: ownerTheme.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10
  },
  avatarInitials: {
    fontSize: 22,
    fontWeight: '800',
    color: ownerTheme.accent
  },
  identityName: {
    fontSize: 19,
    fontWeight: '800',
    color: ownerTheme.textPrimary,
    textAlign: 'center'
  },
  ownerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: ownerTheme.radii.pill,
    backgroundColor: ownerTheme.accentSoft,
    borderWidth: 1,
    borderColor: ownerTheme.accentBorder,
    marginTop: 8
  },
  ownerBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: ownerTheme.accent
  },
  identityEmail: {
    fontSize: 12,
    color: ownerTheme.textSecondary,
    marginTop: 6
  },
  editLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.accentSoft,
    borderWidth: 1,
    borderColor: ownerTheme.accentBorder
  },
  editLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.accent
  },
  editActionGroup: {
    flexDirection: 'row',
    gap: 8
  },
  cancelEditBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.surface2,
    borderWidth: 1,
    borderColor: ownerTheme.border
  },
  cancelEditText: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.textSecondary
  },
  saveEditBtn: {
    minWidth: 52,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.accent
  },
  saveEditText: {
    fontSize: 12,
    fontWeight: '800',
    color: ownerTheme.accentText
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.dangerBg,
    borderWidth: 1,
    borderColor: ownerTheme.dangerBorder,
    marginBottom: 8
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: ownerTheme.danger
  },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.successBg,
    borderWidth: 1,
    borderColor: ownerTheme.successBorder,
    marginBottom: 8
  },
  successText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.success
  },
  input: {
    backgroundColor: ownerTheme.background,
    borderWidth: 1,
    borderColor: ownerTheme.borderStrong,
    borderRadius: ownerTheme.radii.sm,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 14,
    color: ownerTheme.textPrimary
  },
  addShopInlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.accent
  },
  addShopInlineText: {
    fontSize: 11,
    fontWeight: '800',
    color: ownerTheme.accentText
  },
  shopCard: {
    backgroundColor: ownerTheme.background,
    borderRadius: ownerTheme.radii.md,
    borderWidth: 1,
    borderColor: ownerTheme.border,
    padding: 12,
    marginBottom: 10
  },
  shopCardActive: {
    borderColor: ownerTheme.accent
  },
  shopCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 4
  },
  shopCardTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0
  },
  shopCardName: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '800',
    color: ownerTheme.textPrimary
  },
  activeBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.accentSoft
  },
  activeBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: ownerTheme.accent
  },
  statusChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: ownerTheme.radii.pill,
    borderWidth: 1
  },
  statusChipText: {
    fontSize: 10,
    fontWeight: '800'
  },
  shopCardLine: {
    fontSize: 12,
    color: ownerTheme.textSecondary,
    lineHeight: 17
  },
  shopCardMeta: {
    fontSize: 11,
    color: ownerTheme.textMuted,
    marginTop: 4
  },
  editShopBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.accentSoft,
    borderWidth: 1,
    borderColor: ownerTheme.accentBorder
  },
  editShopBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: ownerTheme.accent
  },
  referralRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  referralBox: {
    flex: 1,
    backgroundColor: ownerTheme.background,
    borderWidth: 1,
    borderColor: ownerTheme.borderStrong,
    borderRadius: ownerTheme.radii.md,
    paddingHorizontal: 14,
    paddingVertical: 11
  },
  referralCode: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 1.4,
    color: ownerTheme.accent
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.accent
  },
  shareBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: ownerTheme.accentText
  },
  guaranteeBox: {
    backgroundColor: ownerTheme.surface,
    borderRadius: ownerTheme.radii.lg,
    borderWidth: 1,
    borderColor: ownerTheme.border,
    padding: 16,
    marginBottom: 14
  },
  guaranteeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6
  },
  guaranteeTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: ownerTheme.success
  },
  guaranteeDesc: {
    fontSize: 12,
    color: ownerTheme.textSecondary,
    lineHeight: 18
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: ownerTheme.dangerBg,
    borderWidth: 1,
    borderColor: ownerTheme.dangerBorder,
    borderRadius: ownerTheme.radii.md,
    paddingVertical: 14
  },
  signOutText: {
    fontSize: 14,
    fontWeight: '700',
    color: ownerTheme.danger
  }
});
