import React, { useEffect, useState } from 'react';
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
import { Ionicons } from '@expo/vector-icons';
import { Profile, Shop } from '@quickcut/shared';
import { staffTheme } from '../theme';
import { FLOATING_TAB_BAR_HEIGHT } from '../components/FloatingTabBar';
import { DetailRow } from '../components/DetailRow';
import { StatCard } from '../components/StatCard';
import { getShopOperationalStatus } from './HomeScreen';

export interface StaffNumbers {
  servedToday: number;
  servedThisWeek: number;
  isShopTotal: boolean;
}

export interface ProfileScreenProps {
  userId: string;
  email: string;
  profile: Profile | null;
  assignedShop: Shop;
  staffRole: string;
  myBarberIsActive: boolean;
  shopStaffCreatedAt: string | null;
  isQueuePaused: boolean;
  staffReferralCode: string | null;
  referralCount: number;
  staffNumbers: StaffNumbers;
  bottomInset: number;
  onUpdateProfile: (updates: {
    full_name: string;
    phone: string | null;
  }) => Promise<boolean>;
  onOpenSwitchShop: () => void;
  onSignOut: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'QC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatRoleLabel(role: string): string {
  if (!role) return 'Barber';
  return role
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return 'Not available';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not available';
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

function validateAndNormalizePhone(raw: string): {
  valid: boolean;
  normalized: string | null;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, normalized: null };
  }

  const compact = trimmed.replace(/[\s()-]/g, '');
  if (/^\+91\d{10}$/.test(compact)) {
    return { valid: true, normalized: `+91 ${compact.slice(3)}` };
  }
  if (/^\d{10}$/.test(compact)) {
    return { valid: true, normalized: compact };
  }

  return {
    valid: false,
    normalized: null,
    error: 'Enter a 10-digit phone number (optional +91 prefix).'
  };
}

export function ProfileScreen({
  userId,
  email,
  profile,
  assignedShop,
  staffRole,
  myBarberIsActive,
  shopStaffCreatedAt,
  isQueuePaused,
  staffReferralCode,
  referralCount,
  staffNumbers,
  bottomInset,
  onUpdateProfile,
  onOpenSwitchShop,
  onSignOut
}: ProfileScreenProps) {
  const displayName =
    profile?.full_name?.trim() || email.split('@')[0] || 'Barber';

  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState(displayName);
  const [phoneInput, setPhoneInput] = useState(profile?.phone || '');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!editing) {
      setNameInput(displayName);
      setPhoneInput(profile?.phone || '');
      setFormError(null);
    }
  }, [displayName, editing, profile?.phone]);

  const handleStartEdit = () => {
    setNameInput(displayName);
    setPhoneInput(profile?.phone || '');
    setFormError(null);
    setEditing(true);
  };

  const handleCancelEdit = () => {
    setNameInput(displayName);
    setPhoneInput(profile?.phone || '');
    setFormError(null);
    setEditing(false);
  };

  const handleSave = async () => {
    const trimmedName = nameInput.trim();
    if (trimmedName.length < 2) {
      setFormError('Full name must be at least 2 characters.');
      return;
    }

    const phoneCheck = validateAndNormalizePhone(phoneInput);
    if (!phoneCheck.valid) {
      setFormError(phoneCheck.error || 'Invalid phone number.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const ok = await onUpdateProfile({
        full_name: trimmedName,
        phone: phoneCheck.normalized
      });
      if (ok) {
        setEditing(false);
      } else {
        setFormError('Could not update profile. Please try again.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleShareStaffId = async () => {
    try {
      await Share.share({
        message: userId
      });
    } catch {
      Alert.alert('Share Failed', 'Could not open share sheet for Staff ID.');
    }
  };

  const handleShareReferral = async () => {
    if (!staffReferralCode) return;
    try {
      await Share.share({
        message: `Join QuickCut using my referral code ${staffReferralCode} at ${assignedShop.name}!`
      });
    } catch {
      Alert.alert('Share Failed', 'Could not open share sheet.');
    }
  };

  const shopStatus = getShopOperationalStatus(assignedShop, isQueuePaused);
  const shopStatusLabel =
    shopStatus === 'closed'
      ? 'Closed'
      : shopStatus === 'paused'
      ? 'Paused'
      : 'Open';

  const hoursLabel =
    assignedShop.opening_time && assignedShop.closing_time
      ? `${assignedShop.opening_time.slice(0, 5)} – ${assignedShop.closing_time.slice(0, 5)}`
      : 'Not set';

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: FLOATING_TAB_BAR_HEIGHT + bottomInset + 28 }
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* Identity Card */}
      <View style={styles.identityCard}>
        <View style={styles.avatarCircle}>
          <Text style={styles.avatarInitials}>{getInitials(displayName)}</Text>
        </View>

        <Text style={styles.identityName}>{displayName}</Text>

        <View style={styles.badgesRow}>
          <View style={styles.roleBadge}>
            <Ionicons
              name="cut-outline"
              size={12}
              color={staffTheme.accent}
            />
            <Text style={styles.roleBadgeText}>
              {formatRoleLabel(staffRole)}
            </Text>
          </View>

          <View
            style={[
              styles.activeChip,
              myBarberIsActive
                ? styles.activeChipOn
                : styles.activeChipOff
            ]}
          >
            <View
              style={[
                styles.activeDot,
                {
                  backgroundColor: myBarberIsActive
                    ? staffTheme.success
                    : staffTheme.textMuted
                }
              ]}
            />
            <Text
              style={[
                styles.activeChipText,
                {
                  color: myBarberIsActive
                    ? staffTheme.success
                    : staffTheme.textSecondary
                }
              ]}
            >
              {myBarberIsActive ? 'Active' : 'Inactive'}
            </Text>
          </View>
        </View>
      </View>

      {/* Personal Details */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Personal details</Text>
          {!editing ? (
            <TouchableOpacity
              style={styles.editBtn}
              onPress={handleStartEdit}
              activeOpacity={0.8}
            >
              <Ionicons
                name="create-outline"
                size={14}
                color={staffTheme.accent}
              />
              <Text style={styles.editBtnText}>Edit</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.editActionGroup}>
              <TouchableOpacity
                style={styles.cancelEditBtn}
                onPress={handleCancelEdit}
                disabled={saving}
                activeOpacity={0.8}
              >
                <Text style={styles.cancelEditText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveEditBtn}
                onPress={handleSave}
                disabled={saving}
                activeOpacity={0.85}
              >
                {saving ? (
                  <ActivityIndicator
                    size="small"
                    color={staffTheme.accentText}
                  />
                ) : (
                  <Text style={styles.saveEditText}>Save</Text>
                )}
              </TouchableOpacity>
            </View>
          )}
        </View>

        {formError ? (
          <View style={styles.formErrorBox}>
            <Ionicons
              name="alert-circle-outline"
              size={15}
              color={staffTheme.danger}
            />
            <Text style={styles.formErrorText}>{formError}</Text>
          </View>
        ) : null}

        <DetailRow label="Full name" iconName="person-outline" value={displayName}>
          {editing ? (
            <TextInput
              style={styles.input}
              value={nameInput}
              onChangeText={setNameInput}
              placeholder="Your full name"
              placeholderTextColor={staffTheme.textMuted}
              autoCapitalize="words"
              editable={!saving}
            />
          ) : undefined}
        </DetailRow>

        <DetailRow
          label="Phone"
          iconName="call-outline"
          value={profile?.phone || 'Not set'}
        >
          {editing ? (
            <TextInput
              style={styles.input}
              value={phoneInput}
              onChangeText={setPhoneInput}
              placeholder="10 digits or +91 9876543210"
              placeholderTextColor={staffTheme.textMuted}
              keyboardType="phone-pad"
              editable={!saving}
            />
          ) : undefined}
        </DetailRow>

        <DetailRow
          label="Email"
          iconName="mail-outline"
          value={email}
          locked={true}
        />

        <DetailRow
          label="Staff ID"
          iconName="finger-print-outline"
          value={userId.slice(0, 8).toUpperCase()}
          actionLabel="Share"
          actionIconName="share-outline"
          onActionPress={handleShareStaffId}
        />

        <DetailRow
          label="Member since"
          iconName="calendar-outline"
          value={formatShortDate(profile?.created_at)}
        />

        <DetailRow
          label="At this shop since"
          iconName="time-outline"
          value={formatShortDate(shopStaffCreatedAt)}
          isLast={true}
        />
      </View>

      {/* Shop Details */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Shop details</Text>
        </View>

        <DetailRow
          label="Shop name"
          iconName="storefront-outline"
          value={assignedShop.name}
        />
        <DetailRow
          label="Address"
          iconName="location-outline"
          value={assignedShop.address}
        />
        <DetailRow
          label="Phone"
          iconName="call-outline"
          value={assignedShop.phone || 'Not set'}
        />
        <DetailRow
          label="Hours"
          iconName="time-outline"
          value={hoursLabel}
        />
        <DetailRow
          label="Queue status"
          iconName="pulse-outline"
          value={shopStatusLabel}
          isLast={true}
        />
      </View>

      {/* My Numbers */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>My numbers</Text>
          {staffNumbers.isShopTotal ? (
            <View style={styles.shopTotalPill}>
              <Text style={styles.shopTotalPillText}>Shop total</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.numbersGrid}>
          <StatCard
            label="Served today"
            value={staffNumbers.servedToday}
            hint={staffNumbers.isShopTotal ? 'Shop total' : 'My cuts'}
            accentColor={staffTheme.success}
            compact
          />
          <StatCard
            label="Served this week"
            value={staffNumbers.servedThisWeek}
            hint={staffNumbers.isShopTotal ? 'Shop total' : 'My cuts'}
            accentColor={staffTheme.textPrimary}
            compact
          />
          <StatCard
            label="Referred customers"
            value={referralCount}
            hint="Total signups"
            accentColor={staffTheme.accent}
            compact
          />
        </View>
      </View>

      {/* Referral Card */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Referral code</Text>
        </View>

        {staffReferralCode ? (
          <View style={styles.referralRow}>
            <View style={styles.referralCodeBox}>
              <Text style={styles.referralCodeText} selectable>
                {staffReferralCode}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.shareCodeBtn}
              onPress={handleShareReferral}
              activeOpacity={0.85}
            >
              <Ionicons
                name="share-social-outline"
                size={16}
                color={staffTheme.accentText}
              />
              <Text style={styles.shareCodeBtnText}>Share code</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <Text style={styles.emptyReferralText}>
            No referral code assigned to your chair yet.
          </Text>
        )}
      </View>

      {/* Actions */}
      <TouchableOpacity
        style={styles.changeShopBtn}
        onPress={onOpenSwitchShop}
        activeOpacity={0.85}
      >
        <Ionicons name="key-outline" size={18} color={staffTheme.accent} />
        <Text style={styles.changeShopBtnText}>
          Change shop with owner code
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.logoutBtn}
        onPress={onSignOut}
        activeOpacity={0.85}
      >
        <Ionicons
          name="log-out-outline"
          size={18}
          color={staffTheme.danger}
        />
        <Text style={styles.logoutBtnText}>Log Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: staffTheme.background
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 14
  },
  identityCard: {
    backgroundColor: staffTheme.surface,
    borderRadius: staffTheme.radii.xl,
    borderWidth: 1,
    borderColor: staffTheme.border,
    paddingVertical: 22,
    paddingHorizontal: 18,
    alignItems: 'center',
    marginBottom: 14
  },
  avatarCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: staffTheme.surface2,
    borderWidth: 2,
    borderColor: staffTheme.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12
  },
  avatarInitials: {
    fontSize: 24,
    fontWeight: '800',
    color: staffTheme.accent
  },
  identityName: {
    fontSize: 20,
    fontWeight: '800',
    color: staffTheme.textPrimary,
    textAlign: 'center'
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: staffTheme.radii.pill,
    backgroundColor: staffTheme.accentSoft,
    borderWidth: 1,
    borderColor: staffTheme.accentBorder
  },
  roleBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: staffTheme.accent
  },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: staffTheme.radii.pill,
    borderWidth: 1
  },
  activeChipOn: {
    backgroundColor: staffTheme.successBg,
    borderColor: staffTheme.successBorder
  },
  activeChipOff: {
    backgroundColor: staffTheme.surface2,
    borderColor: staffTheme.border
  },
  activeDot: {
    width: 6,
    height: 6,
    borderRadius: 3
  },
  activeChipText: {
    fontSize: 12,
    fontWeight: '700'
  },
  card: {
    backgroundColor: staffTheme.surface,
    borderRadius: staffTheme.radii.lg,
    borderWidth: 1,
    borderColor: staffTheme.border,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 14
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: staffTheme.textPrimary
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: staffTheme.radii.sm,
    backgroundColor: staffTheme.accentSoft,
    borderWidth: 1,
    borderColor: staffTheme.accentBorder
  },
  editBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: staffTheme.accent
  },
  editActionGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  cancelEditBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: staffTheme.radii.sm,
    backgroundColor: staffTheme.surface2,
    borderWidth: 1,
    borderColor: staffTheme.border
  },
  cancelEditText: {
    fontSize: 12,
    fontWeight: '700',
    color: staffTheme.textSecondary
  },
  saveEditBtn: {
    minWidth: 56,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: staffTheme.radii.sm,
    backgroundColor: staffTheme.accent
  },
  saveEditText: {
    fontSize: 12,
    fontWeight: '800',
    color: staffTheme.accentText
  },
  formErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: staffTheme.radii.md,
    backgroundColor: staffTheme.dangerBg,
    borderWidth: 1,
    borderColor: staffTheme.dangerBorder,
    marginBottom: 8
  },
  formErrorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: staffTheme.danger
  },
  input: {
    backgroundColor: staffTheme.background,
    borderWidth: 1,
    borderColor: staffTheme.borderStrong,
    borderRadius: staffTheme.radii.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    fontWeight: '600',
    color: staffTheme.textPrimary
  },
  shopTotalPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: staffTheme.radii.pill,
    backgroundColor: staffTheme.surface2,
    borderWidth: 1,
    borderColor: staffTheme.border
  },
  shopTotalPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: staffTheme.textSecondary
  },
  numbersGrid: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4
  },
  referralRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4
  },
  referralCodeBox: {
    flex: 1,
    backgroundColor: staffTheme.background,
    borderWidth: 1,
    borderColor: staffTheme.borderStrong,
    borderRadius: staffTheme.radii.md,
    paddingHorizontal: 14,
    paddingVertical: 11
  },
  referralCodeText: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 1.5,
    color: staffTheme.accent
  },
  shareCodeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: staffTheme.radii.md,
    backgroundColor: staffTheme.accent
  },
  shareCodeBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: staffTheme.accentText
  },
  emptyReferralText: {
    fontSize: 13,
    color: staffTheme.textMuted,
    marginTop: 4
  },
  changeShopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: staffTheme.surface,
    borderWidth: 1,
    borderColor: staffTheme.accentBorder,
    borderRadius: staffTheme.radii.md,
    paddingVertical: 14,
    marginBottom: 12
  },
  changeShopBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: staffTheme.accent
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: staffTheme.dangerBg,
    borderWidth: 1,
    borderColor: staffTheme.dangerBorder,
    borderRadius: staffTheme.radii.md,
    paddingVertical: 14
  },
  logoutBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: staffTheme.danger
  }
});
