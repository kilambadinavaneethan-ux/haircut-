import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Switch,
  Alert,
  ActivityIndicator,
  Modal,
  Platform
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  Profile,
  getSupabaseClient,
  COLORS,
  TYPOGRAPHY,
  SPACING,
  RADIUS,
  SHADOWS
} from '@quickcut/shared';

interface ProfileScreenProps {
  profile: Profile | null;
  email: string | null;
  onSignOut: () => void;
  onProfileUpdated?: (updated: Profile) => void;
  onBack?: () => void;
}

export function ProfileScreen({
  profile,
  email,
  onSignOut,
  onProfileUpdated,
  onBack
}: ProfileScreenProps) {
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [fullNameInput, setFullNameInput] = useState(profile?.full_name || '');
  const [phoneInput, setPhoneInput] = useState(profile?.phone || '');
  const [saving, setSaving] = useState(false);

  const supabase = getSupabaseClient();

  const handleOpenEdit = () => {
    setFullNameInput(profile?.full_name || '');
    setPhoneInput(profile?.phone || '');
    setEditModalVisible(true);
  };

  const handleSaveProfile = async () => {
    if (!profile?.id) return;
    setSaving(true);
    try {
      const { data, error } = await (supabase
        .from('profiles') as any)
        .update({
          full_name: fullNameInput.trim(),
          phone: phoneInput.trim() || null
        })
        .eq('id', profile.id)
        .select()
        .single();

      if (error) throw error;
      if (data && onProfileUpdated) {
        onProfileUpdated(data);
      }
      setEditModalVisible(false);
      Alert.alert('Profile Updated', 'Your profile details have been successfully saved.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not save profile';
      Alert.alert('Error', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Are you sure you want to log out of QuickCut?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          try {
            await supabase.auth.signOut();
            onSignOut();
          } catch (err) {
            console.warn('Sign out error:', err);
            onSignOut();
          }
        }
      }
    ]);
  };

  // Derive initials
  const initials = profile?.full_name
    ? profile.full_name
        .split(' ')
        .filter(Boolean)
        .map((p) => p[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : 'QC';

  return (
    <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      <View style={styles.headerArea}>
        {onBack && (
          <TouchableOpacity
            style={styles.backButton}
            onPress={onBack}
            activeOpacity={0.7}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="arrow-back" size={16} color={COLORS.brand.gold} />
            <Text style={styles.backButtonText}>Back to Barbershops</Text>
          </TouchableOpacity>
        )}
        <Text style={styles.screenTitle}>Customer Profile</Text>
        <Text style={styles.screenSubtitle}>Manage your account preferences and queue settings</Text>
      </View>

      {/* Main Profile Card */}
      <View style={styles.profileCard}>
        <View style={styles.avatarCircle}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>

        <Text style={styles.fullName}>{profile?.full_name || 'Customer'}</Text>
        <Text style={styles.emailText}>{email || 'customer@quickcut.com'}</Text>

        <View style={styles.roleBadge}>
          <Ionicons name="shield-checkmark-outline" size={12} color={COLORS.brand.gold} />
          <Text style={styles.roleBadgeText}>Verified Customer</Text>
        </View>

        <View style={styles.detailsList}>
          {/* Full Name Row */}
          <View style={styles.detailRow}>
            <View style={styles.detailIconWrapper}>
              <Ionicons name="person-outline" size={16} color={COLORS.brand.gold} />
            </View>
            <View style={styles.detailTextWrapper}>
              <Text style={styles.detailLabel}>Full Name</Text>
              <Text style={styles.detailValue}>{profile?.full_name || 'Not provided'}</Text>
            </View>
            <TouchableOpacity onPress={handleOpenEdit} style={styles.editBtn}>
              <Ionicons name="pencil-outline" size={16} color={COLORS.brand.gold} />
            </TouchableOpacity>
          </View>

          {/* Phone Row */}
          <View style={styles.detailRow}>
            <View style={styles.detailIconWrapper}>
              <Ionicons name="call-outline" size={16} color={COLORS.brand.gold} />
            </View>
            <View style={styles.detailTextWrapper}>
              <Text style={styles.detailLabel}>Phone Number</Text>
              <Text style={styles.detailValue}>{profile?.phone || 'Not provided'}</Text>
            </View>
            <TouchableOpacity onPress={handleOpenEdit} style={styles.editBtn}>
              <Ionicons name="pencil-outline" size={16} color={COLORS.brand.gold} />
            </TouchableOpacity>
          </View>

          {/* Member ID Row */}
          <View style={[styles.detailRow, { borderBottomWidth: 0 }]}>
            <View style={styles.detailIconWrapper}>
              <Ionicons name="key-outline" size={16} color={COLORS.dark.text.muted} />
            </View>
            <View style={styles.detailTextWrapper}>
              <Text style={styles.detailLabel}>Customer ID</Text>
              <Text style={styles.detailValueMono}>
                {profile?.id ? `${profile.id.slice(0, 18)}...` : 'Unknown'}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* Settings Section */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Preferences</Text>

        {/* Notifications Setting */}
        <View style={styles.settingRow}>
          <View style={styles.settingLeft}>
            <View style={styles.settingIconWrapper}>
              <Ionicons name="notifications-outline" size={18} color={COLORS.brand.gold} />
            </View>
            <View>
              <Text style={styles.settingName}>Queue Alerts</Text>
              <Text style={styles.settingDesc}>Notify when 2 spots away from chair</Text>
            </View>
          </View>
          <Switch
            value={notificationsEnabled}
            onValueChange={setNotificationsEnabled}
            trackColor={{ false: COLORS.dark.border.strong, true: COLORS.brand.gold }}
            thumbColor={COLORS.dark.bg.elevated}
          />
        </View>

        {/* Theme Setting (UI only) */}
        <View style={styles.settingRow}>
          <View style={styles.settingLeft}>
            <View style={styles.settingIconWrapper}>
              <Ionicons name="moon-outline" size={18} color={COLORS.brand.gold} />
            </View>
            <View>
              <Text style={styles.settingName}>Color Theme</Text>
              <Text style={styles.settingDesc}>Matte Obsidian & Gold (Default)</Text>
            </View>
          </View>
          <View style={styles.themePill}>
            <Text style={styles.themePillText}>Dark</Text>
          </View>
        </View>

        {/* Language Setting (UI only) */}
        <View style={[styles.settingRow, { borderBottomWidth: 0 }]}>
          <View style={styles.settingLeft}>
            <View style={styles.settingIconWrapper}>
              <Ionicons name="globe-outline" size={18} color={COLORS.brand.gold} />
            </View>
            <View>
              <Text style={styles.settingName}>App Language</Text>
              <Text style={styles.settingDesc}>English (India)</Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={18} color={COLORS.dark.text.muted} />
        </View>
      </View>

      {/* App Info Section */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>About QuickCut</Text>

        <View style={styles.settingRow}>
          <View style={styles.settingLeft}>
            <View style={styles.settingIconWrapper}>
              <Ionicons name="information-circle-outline" size={18} color={COLORS.dark.text.muted} />
            </View>
            <Text style={styles.settingName}>Platform Version</Text>
          </View>
          <Text style={styles.appInfoValue}>2.4.0</Text>
        </View>

        <TouchableOpacity
          style={styles.settingRow}
          onPress={() => Alert.alert('Help & Support', 'Reach our 24/7 concierge support at support@quickcut.com')}
        >
          <View style={styles.settingLeft}>
            <View style={styles.settingIconWrapper}>
              <Ionicons name="help-buoy-outline" size={18} color={COLORS.dark.text.muted} />
            </View>
            <Text style={styles.settingName}>Help & Concierge Support</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={COLORS.dark.text.muted} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.settingRow, { borderBottomWidth: 0 }]}
          onPress={() => Alert.alert('Privacy Policy', 'QuickCut safeguards all queue telemetry and does not sell customer personal contact records.')}
        >
          <View style={styles.settingLeft}>
            <View style={styles.settingIconWrapper}>
              <Ionicons name="lock-closed-outline" size={18} color={COLORS.dark.text.muted} />
            </View>
            <Text style={styles.settingName}>Privacy Policy & Terms</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={COLORS.dark.text.muted} />
        </TouchableOpacity>
      </View>

      {/* Sign Out Button */}
      <TouchableOpacity style={styles.signOutBtn} onPress={handleSignOut} activeOpacity={0.85}>
        <Ionicons name="log-out-outline" size={18} color="#EF4444" />
        <Text style={styles.signOutBtnText}>Sign Out of QuickCut</Text>
      </TouchableOpacity>

      {/* Edit Profile Modal */}
      <Modal visible={editModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Profile</Text>
              <TouchableOpacity onPress={() => setEditModalVisible(false)}>
                <Ionicons name="close" size={24} color={COLORS.dark.text.primary} />
              </TouchableOpacity>
            </View>

            <View style={styles.modalInputGroup}>
              <Text style={styles.modalInputLabel}>Full Name</Text>
              <TextInput
                style={styles.modalTextInput}
                value={fullNameInput}
                onChangeText={setFullNameInput}
                placeholder="Your Name"
                placeholderTextColor={COLORS.dark.text.muted}
              />
            </View>

            <View style={styles.modalInputGroup}>
              <Text style={styles.modalInputLabel}>Phone Number</Text>
              <TextInput
                style={styles.modalTextInput}
                value={phoneInput}
                onChangeText={setPhoneInput}
                placeholder="+91 98765 43210"
                placeholderTextColor={COLORS.dark.text.muted}
                keyboardType="phone-pad"
              />
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setEditModalVisible(false)}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalSaveBtn}
                onPress={handleSaveProfile}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color={COLORS.brand.espresso} />
                ) : (
                  <Text style={styles.modalSaveText}>Save Changes</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: SPACING.lg,
    paddingBottom: 112,
    backgroundColor: COLORS.dark.bg.primary
  },
  headerArea: {
    marginBottom: SPACING.xl
  },
  screenTitle: {
    fontSize: TYPOGRAPHY.title.fontSize,
    fontWeight: '800',
    color: COLORS.dark.text.primary,
    letterSpacing: 0.3
  },
  screenSubtitle: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.muted,
    marginTop: 4
  },
  profileCard: {
    backgroundColor: COLORS.dark.bg.secondary,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.dark.border.default,
    marginBottom: SPACING.xl,
    ...SHADOWS.md
  },
  avatarCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: COLORS.brand.espresso,
    borderWidth: 2,
    borderColor: COLORS.brand.gold,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
    ...SHADOWS.md
  },
  avatarText: {
    fontSize: 26,
    fontWeight: '800',
    color: COLORS.brand.gold
  },
  fullName: {
    fontSize: TYPOGRAPHY.heading.fontSize,
    fontWeight: '700',
    color: COLORS.dark.text.primary
  },
  emailText: {
    fontSize: TYPOGRAPHY.body.fontSize,
    color: COLORS.dark.text.muted,
    marginTop: 2
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.dark.bg.tertiary,
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.brand.gold,
    marginTop: SPACING.md,
    gap: 4
  },
  roleBadgeText: {
    color: COLORS.brand.gold,
    fontSize: TYPOGRAPHY.micro.fontSize,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5
  },
  detailsList: {
    width: '100%',
    marginTop: SPACING.xl,
    borderTopWidth: 1,
    borderTopColor: COLORS.dark.border.subtle
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.dark.border.subtle
  },
  detailIconWrapper: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.dark.bg.tertiary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: SPACING.md
  },
  detailTextWrapper: {
    flex: 1
  },
  detailLabel: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: COLORS.dark.text.muted,
    textTransform: 'uppercase'
  },
  detailValue: {
    fontSize: TYPOGRAPHY.body.fontSize,
    fontWeight: '600',
    color: COLORS.dark.text.primary,
    marginTop: 1
  },
  detailValueMono: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.secondary,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginTop: 1
  },
  editBtn: {
    padding: SPACING.xs
  },
  sectionCard: {
    backgroundColor: COLORS.dark.bg.secondary,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.dark.border.default,
    marginBottom: SPACING.xl,
    ...SHADOWS.sm
  },
  sectionTitle: {
    fontSize: TYPOGRAPHY.subheading.fontSize,
    fontWeight: '700',
    color: COLORS.dark.text.primary,
    marginBottom: SPACING.md
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.dark.border.subtle
  },
  settingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1
  },
  settingIconWrapper: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.dark.bg.tertiary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: SPACING.md
  },
  settingName: {
    fontSize: TYPOGRAPHY.body.fontSize,
    fontWeight: '600',
    color: COLORS.dark.text.primary
  },
  settingDesc: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: COLORS.dark.text.muted,
    marginTop: 2
  },
  themePill: {
    backgroundColor: COLORS.brand.gold,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADIUS.sm
  },
  themePillText: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    fontWeight: '700',
    color: COLORS.brand.espresso
  },
  appInfoValue: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.muted,
    fontWeight: '600'
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.dark.bg.secondary,
    borderWidth: 1,
    borderColor: '#7F1D1D',
    borderRadius: RADIUS.lg,
    paddingVertical: SPACING.lg,
    gap: SPACING.sm,
    ...SHADOWS.sm
  },
  signOutBtnText: {
    fontSize: TYPOGRAPHY.body.fontSize,
    fontWeight: '700',
    color: '#EF4444'
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl
  },
  modalCard: {
    width: '100%',
    backgroundColor: COLORS.dark.bg.secondary,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: COLORS.dark.border.default,
    ...SHADOWS.lg
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.lg
  },
  modalTitle: {
    fontSize: TYPOGRAPHY.heading.fontSize,
    fontWeight: '700',
    color: COLORS.dark.text.primary
  },
  modalInputGroup: {
    marginBottom: SPACING.md
  },
  modalInputLabel: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.muted,
    marginBottom: SPACING.xs
  },
  modalTextInput: {
    backgroundColor: COLORS.dark.bg.tertiary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.dark.border.default,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    color: COLORS.dark.text.primary,
    fontSize: TYPOGRAPHY.body.fontSize
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: SPACING.md,
    marginTop: SPACING.md
  },
  modalCancelBtn: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    justifyContent: 'center'
  },
  modalCancelText: {
    color: COLORS.dark.text.muted,
    fontSize: TYPOGRAPHY.body.fontSize
  },
  modalSaveBtn: {
    backgroundColor: COLORS.brand.gold,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    justifyContent: 'center'
  },
  modalSaveText: {
    color: COLORS.brand.espresso,
    fontWeight: '700',
    fontSize: TYPOGRAPHY.body.fontSize
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginBottom: SPACING.md,
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    backgroundColor: 'rgba(200, 169, 110, 0.1)',
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 110, 0.25)',
    gap: 6
  },
  backButtonText: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.brand.gold,
    fontWeight: '600'
  }
});