import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Profile, Shop } from '@quickcut/shared';
import { staffTheme } from '../theme';

interface ProfileScreenProps {
  userId: string;
  email: string;
  profile: Profile | null;
  assignedShop: Shop;
  staffRole: string;
  isQueuePaused: boolean;
  staffReferralCode: string;
  referralCount: number;
  servedTodayCount: number;
  bottomInset: number;
  onUpdateProfile: (fullName: string, phone: string | null) => Promise<void>;
  onOpenSwitchShop: () => void;
  onSignOut: () => Promise<void>;
}

function formatTime12h(timeStr: string | null | undefined): string {
  if (!timeStr) return '--:--';
  const parts = timeStr.split(':');
  if (parts.length < 2) return timeStr;
  const hours = Number(parts[0]);
  const mins = Number(parts[1]);
  if (!Number.isFinite(hours) || !Number.isFinite(mins)) return timeStr;
  const period = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${h12}:${mins.toString().padStart(2, '0')} ${period}`;
}

function formatRoleLabel(role: string): string {
  return role
    .split('_')
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'QC';
  return parts
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

export function ProfileScreen({
  email,
  profile,
  assignedShop,
  staffRole,
  isQueuePaused,
  staffReferralCode,
  referralCount,
  servedTodayCount,
  bottomInset,
  onUpdateProfile,
  onOpenSwitchShop,
  onSignOut
}: ProfileScreenProps) {
  const displayName = profile?.full_name?.trim() || email.split('@')[0] || 'Staff Member';
  const [editing, setEditing] = useState(false);
  const [fullNameInput, setFullNameInput] = useState(displayName);
  const [phoneInput, setPhoneInput] = useState(profile?.phone || '');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!editing) {
      setFullNameInput(profile?.full_name?.trim() || email.split('@')[0] || '');
      setPhoneInput(profile?.phone || '');
    }
  }, [profile?.full_name, profile?.phone, email, editing]);

  const handleStartEdit = () => {
    setFullNameInput(profile?.full_name?.trim() || '');
    setPhoneInput(profile?.phone || '');
    setFeedback(null);
    setEditing(true);
  };

  const handleCancelEdit = () => {
    setFullNameInput(profile?.full_name?.trim() || '');
    setPhoneInput(profile?.phone || '');
    setFeedback(null);
    setEditing(false);
  };

  const handleSave = async () => {
    const cleanName = fullNameInput.trim();
    const cleanPhone = phoneInput.trim();

    if (cleanName.length < 2) {
      setFeedback({ type: 'error', text: 'Full name must be at least 2 characters.' });
      return;
    }

    if (cleanPhone.length > 0 && cleanPhone.replace(/\D/g, '').length < 7) {
      setFeedback({ type: 'error', text: 'Please enter a valid phone number (at least 7 digits).' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      await onUpdateProfile(cleanName, cleanPhone || null);
      setEditing(false);
      setFeedback({ type: 'success', text: 'Profile updated successfully.' });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not update profile.'
      });
    } finally {
      setSaving(false);
    }
  };

  const handleShareReferral = async () => {
    try {
      await Share.share({
        message: `Join QuickCut using my barber referral code ${staffReferralCode} at ${assignedShop.name}!`
      });
    } catch (err: unknown) {
      Alert.alert(
        'Referral Code',
        err instanceof Error ? err.message : `Share your code: ${staffReferralCode}`
      );
    }
  };

  const confirmSignOut = () => {
    if (Platform.OS === 'web') {
      onSignOut();
      return;
    }
    Alert.alert('Sign Out', 'Are you sure you want to log out of your staff station?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out',
        style: 'destructive',
        onPress: () => {
          onSignOut();
        }
      }
    ]);
  };

  const roleText = `${formatRoleLabel(staffRole)} / Staff`;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: Math.max(bottomInset, 10) + 104 }
      ]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.pageTitle}>Staff Profile</Text>
      <Text style={styles.pageSubtitle}>Manage your details, referrals, and assigned shop</Text>

      {feedback && (
        <View
          style={[
            styles.feedbackBanner,
            feedback.type === 'success' ? styles.feedbackSuccess : styles.feedbackError
          ]}
        >
          <Ionicons
            name={feedback.type === 'success' ? 'checkmark-circle' : 'alert-circle'}
            size={18}
            color={feedback.type === 'success' ? staffTheme.success : staffTheme.danger}
          />
          <Text
            style={[
              styles.feedbackText,
              { color: feedback.type === 'success' ? staffTheme.success : staffTheme.danger }
            ]}
          >
            {feedback.text}
          </Text>
        </View>
      )}

      {/* A. Staff Profile Card */}
      <View style={styles.card}>
        <View style={styles.profileTop}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarInitials}>{getInitials(displayName)}</Text>
          </View>
          <Text style={styles.profileName}>{displayName}</Text>
          <Text style={styles.profileEmail}>{email}</Text>

          <View style={styles.badgesRow}>
            <View style={styles.roleBadge}>
              <Ionicons name="cut-outline" size={12} color={staffTheme.accent} />
              <Text style={styles.roleBadgeText}>{roleText}</Text>
            </View>
            <View style={styles.activeBadge}>
              <View style={styles.activeDot} />
              <Text style={styles.activeBadgeText}>Active</Text>
            </View>
          </View>
        </View>

        {!editing ? (
          <View style={styles.detailsList}>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Full Name</Text>
              <Text style={styles.detailValue}>{profile?.full_name || 'Not set'}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Email (Read-only)</Text>
              <Text style={styles.detailValueMuted}>{email}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Phone Number</Text>
              <Text style={styles.detailValue}>{profile?.phone || 'Not provided'}</Text>
            </View>
            <View style={[styles.detailRow, styles.detailRowLast]}>
              <Text style={styles.detailLabel}>Role (Read-only)</Text>
              <Text style={styles.detailValueMuted}>{roleText}</Text>
            </View>

            <TouchableOpacity
              style={styles.editProfileBtn}
              onPress={handleStartEdit}
              activeOpacity={0.85}
            >
              <Ionicons name="create-outline" size={16} color={staffTheme.accent} />
              <Text style={styles.editProfileBtnText}>Edit Profile</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.editForm}>
            <Text style={styles.inputLabel}>FULL NAME *</Text>
            <TextInput
              style={styles.input}
              value={fullNameInput}
              onChangeText={(t) => {
                setFullNameInput(t);
                if (feedback) setFeedback(null);
              }}
              placeholder="Your full name"
              placeholderTextColor={staffTheme.textMuted}
              autoCapitalize="words"
              editable={!saving}
            />

            <Text style={styles.inputLabel}>PHONE NUMBER</Text>
            <TextInput
              style={styles.input}
              value={phoneInput}
              onChangeText={(t) => {
                setPhoneInput(t);
                if (feedback) setFeedback(null);
              }}
              placeholder="+91 98765 43210"
              placeholderTextColor={staffTheme.textMuted}
              keyboardType="phone-pad"
              editable={!saving}
            />

            <Text style={styles.inputLabel}>EMAIL ADDRESS (READ-ONLY)</Text>
            <View style={styles.readOnlyField}>
              <Text style={styles.readOnlyText}>{email}</Text>
            </View>

            <Text style={styles.inputLabel}>ROLE (READ-ONLY)</Text>
            <View style={styles.readOnlyField}>
              <Text style={styles.readOnlyText}>{roleText}</Text>
            </View>

            <View style={styles.editActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={handleCancelEdit}
                disabled={saving}
                activeOpacity={0.8}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.saveBtn, saving && styles.btnDisabled]}
                onPress={handleSave}
                disabled={saving}
                activeOpacity={0.85}
              >
                {saving ? (
                  <ActivityIndicator size="small" color={staffTheme.accentText} />
                ) : (
                  <Text style={styles.saveBtnText}>Save Changes</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      {/* B. Current Shop Details */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>CURRENT SHOP DETAILS</Text>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Shop Name</Text>
          <Text style={styles.detailValue}>{assignedShop.name}</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Address</Text>
          <Text style={styles.detailValueRight} numberOfLines={2}>
            {assignedShop.address}
          </Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Opening Hours</Text>
          <Text style={styles.detailValue}>
            {formatTime12h(assignedShop.opening_time)} – {formatTime12h(assignedShop.closing_time)}
          </Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Queue Status</Text>
          <Text
            style={[
              styles.detailValue,
              { color: isQueuePaused ? staffTheme.danger : staffTheme.success }
            ]}
          >
            {isQueuePaused ? 'Paused' : 'Open'}
          </Text>
        </View>
        <View style={[styles.detailRow, styles.detailRowLast]}>
          <Text style={styles.detailLabel}>Assigned Staff Role</Text>
          <Text style={styles.detailValue}>{formatRoleLabel(staffRole)}</Text>
        </View>
      </View>

      {/* C. Staff Statistics */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>STAFF STATISTICS</Text>
        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <Text style={styles.statBoxValue}>{referralCount}</Text>
            <Text style={styles.statBoxLabel}>Referred Customers</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statBoxValue}>{servedTodayCount}</Text>
            <Text style={styles.statBoxLabel}>Served Today (Shop)</Text>
          </View>
        </View>
      </View>

      {/* D. Referral Information */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>REFERRAL CODE</Text>
        <View style={styles.referralBox}>
          <View style={styles.referralLeft}>
            <Text style={styles.referralCode}>{staffReferralCode}</Text>
            <Text style={styles.referralCountText}>
              {referralCount} customer{referralCount === 1 ? '' : 's'} referred
            </Text>
          </View>
          <TouchableOpacity
            style={styles.shareBtn}
            onPress={handleShareReferral}
            activeOpacity={0.85}
          >
            <Ionicons name="share-social-outline" size={16} color={staffTheme.accentText} />
            <Text style={styles.shareBtnText}>Share</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* E. Change Shop */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>CHANGE SHOP</Text>
        <Text style={styles.changeShopTitle}>Change Shop</Text>
        <Text style={styles.changeShopDesc}>
          Have a one-time transfer code from a new shop owner? Enter it to move your station.
        </Text>
        <TouchableOpacity
          style={styles.switchShopBtn}
          onPress={onOpenSwitchShop}
          activeOpacity={0.85}
        >
          <Ionicons name="swap-horizontal-outline" size={18} color={staffTheme.accent} />
          <Text style={styles.switchShopBtnText}>Switch Shop Using Owner Code</Text>
        </TouchableOpacity>
      </View>

      {/* F. Logout */}
      <TouchableOpacity
        style={styles.logoutBtn}
        onPress={confirmSignOut}
        activeOpacity={0.85}
      >
        <Ionicons name="log-out-outline" size={18} color={staffTheme.danger} />
        <Text style={styles.logoutBtnText}>Log Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: staffTheme.background
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 16
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: staffTheme.textPrimary
  },
  pageSubtitle: {
    fontSize: 13,
    color: staffTheme.textMuted,
    marginTop: 2,
    marginBottom: 16
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: staffTheme.radii.md,
    borderWidth: 1,
    marginBottom: 14,
    gap: 8
  },
  feedbackSuccess: {
    backgroundColor: staffTheme.successBg,
    borderColor: staffTheme.successBorder
  },
  feedbackError: {
    backgroundColor: staffTheme.dangerBg,
    borderColor: staffTheme.dangerBorder
  },
  feedbackText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600'
  },
  card: {
    backgroundColor: staffTheme.surface,
    borderRadius: staffTheme.radii.xl,
    borderWidth: 1,
    borderColor: staffTheme.border,
    padding: 18,
    marginBottom: 14,
    ...staffTheme.shadow.sm
  },
  profileTop: {
    alignItems: 'center',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: staffTheme.borderSubtle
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
    marginBottom: 10
  },
  avatarInitials: {
    fontSize: 24,
    fontWeight: '800',
    color: staffTheme.accent
  },
  profileName: {
    fontSize: 19,
    fontWeight: '700',
    color: staffTheme.textPrimary
  },
  profileEmail: {
    fontSize: 13,
    color: staffTheme.textMuted,
    marginTop: 2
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
    backgroundColor: staffTheme.accentSoft,
    borderWidth: 1,
    borderColor: staffTheme.accentBorder,
    borderRadius: staffTheme.radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    gap: 5
  },
  roleBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: staffTheme.accent
  },
  activeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: staffTheme.successBg,
    borderWidth: 1,
    borderColor: staffTheme.successBorder,
    borderRadius: staffTheme.radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    gap: 5
  },
  activeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: staffTheme.success
  },
  activeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: staffTheme.success
  },
  detailsList: {
    marginTop: 8
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: staffTheme.borderSubtle,
    gap: 12
  },
  detailRowLast: {
    borderBottomWidth: 0
  },
  detailLabel: {
    fontSize: 12,
    color: staffTheme.textMuted,
    fontWeight: '600'
  },
  detailValue: {
    fontSize: 13,
    color: staffTheme.textPrimary,
    fontWeight: '600'
  },
  detailValueMuted: {
    fontSize: 13,
    color: staffTheme.textSecondary,
    fontWeight: '500'
  },
  detailValueRight: {
    fontSize: 13,
    color: staffTheme.textPrimary,
    fontWeight: '600',
    flex: 1,
    textAlign: 'right'
  },
  editProfileBtn: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: staffTheme.accentSoft,
    borderWidth: 1,
    borderColor: staffTheme.accentBorder,
    borderRadius: staffTheme.radii.md,
    paddingVertical: 11,
    gap: 6
  },
  editProfileBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: staffTheme.accent
  },
  editForm: {
    marginTop: 12
  },
  inputLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: staffTheme.textMuted,
    letterSpacing: 0.8,
    marginBottom: 6,
    marginTop: 10
  },
  input: {
    backgroundColor: staffTheme.background,
    borderWidth: 1,
    borderColor: staffTheme.border,
    borderRadius: staffTheme.radii.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    color: staffTheme.textPrimary
  },
  readOnlyField: {
    backgroundColor: staffTheme.surface2,
    borderWidth: 1,
    borderColor: staffTheme.borderSubtle,
    borderRadius: staffTheme.radii.md,
    paddingHorizontal: 12,
    paddingVertical: 11
  },
  readOnlyText: {
    fontSize: 13,
    color: staffTheme.textMuted
  },
  editActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16
  },
  cancelBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: staffTheme.surface2,
    borderWidth: 1,
    borderColor: staffTheme.border,
    borderRadius: staffTheme.radii.md,
    paddingVertical: 12
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: staffTheme.textSecondary
  },
  saveBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: staffTheme.accent,
    borderRadius: staffTheme.radii.md,
    paddingVertical: 12
  },
  saveBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: staffTheme.accentText
  },
  btnDisabled: {
    opacity: 0.6
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: staffTheme.textMuted,
    letterSpacing: 1,
    marginBottom: 8
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10
  },
  statBox: {
    flex: 1,
    backgroundColor: staffTheme.background,
    borderWidth: 1,
    borderColor: staffTheme.borderSubtle,
    borderRadius: staffTheme.radii.lg,
    padding: 14,
    alignItems: 'center'
  },
  statBoxValue: {
    fontSize: 22,
    fontWeight: '800',
    color: staffTheme.accent
  },
  statBoxLabel: {
    fontSize: 11,
    color: staffTheme.textSecondary,
    marginTop: 4,
    textAlign: 'center'
  },
  referralBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: staffTheme.background,
    borderWidth: 1,
    borderColor: staffTheme.borderSubtle,
    borderRadius: staffTheme.radii.lg,
    padding: 14,
    gap: 10
  },
  referralLeft: {
    flex: 1
  },
  referralCode: {
    fontSize: 17,
    fontWeight: '800',
    color: staffTheme.textPrimary,
    letterSpacing: 1
  },
  referralCountText: {
    fontSize: 12,
    color: staffTheme.accent,
    fontWeight: '600',
    marginTop: 3
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: staffTheme.accent,
    borderRadius: staffTheme.radii.md,
    paddingHorizontal: 14,
    paddingVertical: 9,
    gap: 6
  },
  shareBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: staffTheme.accentText
  },
  changeShopTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: staffTheme.textPrimary
  },
  changeShopDesc: {
    fontSize: 12,
    color: staffTheme.textSecondary,
    lineHeight: 18,
    marginTop: 4,
    marginBottom: 12
  },
  switchShopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: staffTheme.accentSoft,
    borderWidth: 1,
    borderColor: staffTheme.accentBorder,
    borderRadius: staffTheme.radii.md,
    paddingVertical: 12,
    gap: 8
  },
  switchShopBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: staffTheme.accent
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: staffTheme.dangerBg,
    borderWidth: 1,
    borderColor: staffTheme.dangerBorder,
    borderRadius: staffTheme.radii.lg,
    paddingVertical: 14,
    marginTop: 4,
    gap: 8
  },
  logoutBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: staffTheme.danger
  }
});
