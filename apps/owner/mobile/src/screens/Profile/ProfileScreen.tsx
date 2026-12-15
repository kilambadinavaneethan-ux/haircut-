import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type Language, Profile, Shop } from '@quickcut/shared';
import {
  AppText,
  Avatar,
  Button,
  Card,
  Input,
  ModalSheet,
  Screen,
  SectionCard,
  showConfirmDialog,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  usePreferences,
  useTheme
} from '@quickcut/ui';
import { useFinance } from '../../../../src/utils/finance';
import { LatLngPoint, LocationPicker } from '../../components/LocationPicker';
import { ProfilePersonalSection } from './ProfilePersonalSection';
import { ProfileShopsSection } from './ProfileShopsSection';

export interface ProfileScreenProps {
  ownerEmail: string;
  ownerName: string;
  ownerProfile: Profile | null;
  shops: Shop[];
  activeShop: Shop;
  scrollToLocationSignal: number;
  language: Language;
  notificationsEnabled: boolean;
  autoRefreshQueue: boolean;
  onChangeLanguage: (lang: Language) => void;
  onToggleNotifications: (enabled: boolean) => void;
  onToggleAutoRefresh: (enabled: boolean) => void;
  onSelectShop: (shopId: string) => void;
  onOpenAddShop: () => void;
  onOpenEditShop: (shop: Shop) => void;
  onOpenSettlements: () => void;
  onOpenReports: () => void;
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

export function ProfileScreen({
  ownerEmail,
  ownerName,
  ownerProfile,
  shops,
  activeShop,
  scrollToLocationSignal,
  language,
  notificationsEnabled,
  autoRefreshQueue,
  onChangeLanguage,
  onToggleNotifications,
  onToggleAutoRefresh,
  onSelectShop,
  onOpenAddShop,
  onOpenEditShop,
  onOpenSettlements,
  onOpenReports,
  onSavePersonalDetails,
  onSaveShopLocation,
  onSignOut
}: ProfileScreenProps) {
  const theme = useTheme();
  const { display, change } = usePreferences();
  const finance = useFinance(activeShop.id, url => Linking.openURL(url));
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const locationSectionYRef = useRef(0);

  const displayName =
    ownerProfile?.full_name?.trim() || ownerName || ownerEmail.split('@')[0] || 'Shop Owner';

  const [editingPersonal, setEditingPersonal] = useState(false);
  const [nameInput, setNameInput] = useState(displayName);
  const [phoneInput, setPhoneInput] = useState(ownerProfile?.phone || '');
  const [savingPersonal, setSavingPersonal] = useState(false);
  const [personalError, setPersonalError] = useState<string | null>(null);
  const [personalSuccess, setPersonalSuccess] = useState<string | null>(null);

  const [locationExpanded, setLocationExpanded] = useState(false);
  const [savingLocation, setSavingLocation] = useState(false);
  const [holidaysOpen, setHolidaysOpen] = useState(false);
  const [infoModal, setInfoModal] = useState<'help' | 'privacy' | 'terms' | null>(null);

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
      setLocationExpanded(true);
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

  const handleSaveLocation = async () => {
    if (!draftLocation) {
      Alert.alert('Select Location', 'Tap or search on the map to set your shop pin.');
      return;
    }
    setSavingLocation(true);
    const res = await onSaveShopLocation(activeShop.id, draftLocation);
    setSavingLocation(false);
    if (res.ok) {
      Alert.alert('Location Saved', `${activeShop.name} map location has been updated.`);
      setLocationExpanded(false);
    } else {
      Alert.alert('Could Not Save', res.error || 'Please try again.');
    }
  };

  const shopReferralCode =
    activeShop.referral_code || `${activeShop.name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}2026`;

  const handleShareReferral = async () => {
    try {
      await Share.share({
        message: `Join ${activeShop.name} on QuickCut! Use my owner referral code ${shopReferralCode} when signing up in the QuickCut Customer App.`
      });
    } catch {
      Alert.alert('Share Failed', 'Could not open share dialog.');
    }
  };

  const handleSignOutPress = () => {
    showConfirmDialog({
      title: 'Logout',
      message: 'Sign out of QuickCut Owner?',
      confirmLabel: 'Logout',
      cancelLabel: 'Cancel',
      destructive: true,
      onConfirm: onSignOut
    });
  };

  return (
    <Screen
      scroll
      scrollRef={scrollRef}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 28}
      edges={['left', 'right']}
    >
      {/* Header Card */}
      <Card style={[styles.identityCard, styles.sectionGap]}>
        <Avatar name={displayName} size="lg" variant="ink" />
        <AppText variant="heading" weight="800">
          {displayName}
        </AppText>
        <StatusPill label="Shop Owner" tone="accent" icon="shield-checkmark-outline" />
        <AppText variant="caption" color="secondary" selectable>
          {ownerEmail}
        </AppText>
      </Card>

      {/* 1. OWNER INFORMATION */}
      <View style={styles.sectionGap}>
        <ProfilePersonalSection
          displayName={displayName}
          phone={ownerProfile?.phone}
          ownerEmail={ownerEmail}
          editing={editingPersonal}
          nameInput={nameInput}
          onChangeName={setNameInput}
          phoneInput={phoneInput}
          onChangePhone={setPhoneInput}
          saving={savingPersonal}
          error={personalError}
          success={personalSuccess}
          onStartEdit={() => {
            setPersonalError(null);
            setPersonalSuccess(null);
            setEditingPersonal(true);
          }}
          onCancelEdit={() => {
            setEditingPersonal(false);
            setPersonalError(null);
          }}
          onSave={handleSavePersonal}
        />
      </View>

      {/* 2. SALON MANAGEMENT */}
      <View style={styles.sectionGap}>
        <ProfileShopsSection
          shops={shops}
          activeShopId={activeShop.id}
          onSelectShop={onSelectShop}
          onOpenAddShop={onOpenAddShop}
          onOpenEditShop={onOpenEditShop}
        />
      </View>

      <View
        style={styles.sectionGap}
        onLayout={e => {
          locationSectionYRef.current = e.nativeEvent.layout.y;
        }}
      >
        <SectionCard title="Salon Settings">
          <Pressable
            onPress={() => onOpenEditShop(activeShop)}
            style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="options-outline" size={20} color={theme.colors.textSecondary} />
            <View style={styles.rowTextCol}>
              <AppText variant="body" weight="600">Edit salon, type & facilities</AppText>
              <AppText variant="caption" color="secondary">
                Opening hours, photos & booking preferences
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable
            onPress={() => setHolidaysOpen(true)}
            style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="calendar-outline" size={20} color={theme.colors.textSecondary} />
            <View style={styles.rowTextCol}>
              <AppText variant="body" weight="600">Holiday management</AppText>
              <AppText variant="caption" color="secondary">
                {finance.holidays.length} upcoming holiday(s)
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable
            onPress={() => setLocationExpanded(prev => !prev)}
            style={styles.listRowNoBorder}
          >
            <Ionicons name="location-outline" size={20} color={theme.colors.textSecondary} />
            <View style={styles.rowTextCol}>
              <AppText variant="body" weight="600">Map location</AppText>
              <AppText variant="caption" color="secondary">
                {activeShop.latitude != null ? 'Pin set on map' : 'Not set yet'}
              </AppText>
            </View>
            <Ionicons
              name={locationExpanded ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={theme.colors.textMuted}
            />
          </Pressable>

          {locationExpanded ? (
            <View style={styles.locationExpand}>
              <LocationPicker value={draftLocation} onChange={setDraftLocation} />
              <Button
                label="Save Location"
                variant="primary"
                loading={savingLocation}
                onPress={() => void handleSaveLocation()}
                fullWidth
              />
            </View>
          ) : null}
        </SectionCard>
      </View>

      {/* 3. BUSINESS SETTINGS */}
      <View style={styles.sectionGap}>
        <SectionCard title="Business Settings">
          <Pressable
            onPress={() => void handleShareReferral()}
            style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="share-social-outline" size={20} color={theme.colors.textSecondary} />
            <View style={styles.rowTextCol}>
              <AppText variant="body" weight="600">Referral code</AppText>
              <AppText variant="caption" color="accent" weight="700">
                {shopReferralCode} · Tap to share
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable
            onPress={onOpenSettlements}
            style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="wallet-outline" size={20} color={theme.colors.textSecondary} />
            <AppText variant="body" weight="600" style={styles.flexLabel}>
              Settlement history
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable onPress={onOpenReports} style={styles.listRowNoBorder}>
            <Ionicons name="bar-chart-outline" size={20} color={theme.colors.textSecondary} />
            <AppText variant="body" weight="600" style={styles.flexLabel}>
              Reports
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>
        </SectionCard>
      </View>

      {/* 4. APPLICATION SETTINGS */}
      <View style={styles.sectionGap}>
        <SectionCard title="Application Settings">
          <Pressable
            onPress={() => onChangeLanguage(language === 'en' ? 'ta' : 'en')}
            style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="language-outline" size={20} color={theme.colors.textSecondary} />
            <View style={styles.rowTextCol}>
              <AppText variant="body" weight="600">Language</AppText>
              <AppText variant="caption" color="secondary">
                {language === 'ta' ? 'தமிழ் (Tamil)' : 'English'}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable
            onPress={() => change({ mode: display.mode === 'light' ? 'dark' : 'light' })}
            style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons
              name={display.mode === 'light' ? 'moon-outline' : 'sunny-outline'}
              size={20}
              color={theme.colors.textSecondary}
            />
            <View style={styles.rowTextCol}>
              <AppText variant="body" weight="600">Theme</AppText>
              <AppText variant="caption" color="secondary">
                {display.mode === 'dark' ? 'Dark mode' : 'Light mode'}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <View style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}>
            <Ionicons name="notifications-outline" size={20} color={theme.colors.textSecondary} />
            <View style={styles.rowTextCol}>
              <AppText variant="body" weight="600">Notifications</AppText>
              <AppText variant="caption" color="secondary">
                {notificationsEnabled ? 'Queue & appointment alerts on' : 'Muted'}
              </AppText>
            </View>
            <Switch
              value={notificationsEnabled}
              onValueChange={onToggleNotifications}
              trackColor={{ false: theme.colors.borderStrong, true: theme.colors.ink }}
              thumbColor={theme.colors.surface}
            />
          </View>

          <View style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}>
            <Ionicons name="sync-outline" size={20} color={theme.colors.textSecondary} />
            <View style={styles.rowTextCol}>
              <AppText variant="body" weight="600">Auto refresh</AppText>
              <AppText variant="caption" color="secondary">
                {autoRefreshQueue ? 'On · Realtime + fallback polling' : 'Off'}
              </AppText>
            </View>
            <Switch
              value={autoRefreshQueue}
              onValueChange={onToggleAutoRefresh}
              trackColor={{ false: theme.colors.borderStrong, true: theme.colors.ink }}
              thumbColor={theme.colors.surface}
            />
          </View>

          <Pressable
            onPress={() => setInfoModal('help')}
            style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="help-circle-outline" size={20} color={theme.colors.textSecondary} />
            <AppText variant="body" weight="600" style={styles.flexLabel}>
              Help and support
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable
            onPress={() => setInfoModal('privacy')}
            style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="shield-outline" size={20} color={theme.colors.textSecondary} />
            <AppText variant="body" weight="600" style={styles.flexLabel}>
              Privacy policy
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable onPress={() => setInfoModal('terms')} style={styles.listRowNoBorder}>
            <Ionicons name="document-text-outline" size={20} color={theme.colors.textSecondary} />
            <AppText variant="body" weight="600" style={styles.flexLabel}>
              Terms and conditions
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>
        </SectionCard>
      </View>

      {/* 5. ACCOUNT */}
      <View style={styles.sectionGap}>
        <SectionCard title="Account">
          <Pressable onPress={handleSignOutPress} style={styles.listRowNoBorder}>
            <Ionicons name="log-out-outline" size={20} color={theme.colors.status.danger.solid} />
            <AppText variant="body" weight="600" color="danger" style={styles.flexLabel}>
              Logout
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.status.danger.solid} />
          </Pressable>
        </SectionCard>
      </View>

      {/* Holiday Management Sheet */}
      <ModalSheet
        visible={holidaysOpen}
        onClose={() => setHolidaysOpen(false)}
        title="Shop Holidays"
        subtitle={activeShop.name}
      >
        <View style={styles.sheetGap}>
          <Input
            label="Holiday Date (YYYY-MM-DD)"
            value={finance.holidayDate}
            onChangeText={finance.setHolidayDate}
            placeholder="2026-12-25"
            maxLength={10}
          />
          <Input
            label="Reason (optional)"
            value={finance.holidayReason}
            onChangeText={finance.setHolidayReason}
            placeholder="Festival or maintenance"
          />
          <Button
            label="Add Holiday"
            variant="primary"
            fullWidth
            loading={finance.busy}
            onPress={finance.addHoliday}
          />
          {finance.holidays.map(h => (
            <View key={h.id} style={styles.holidayRow}>
              <View style={styles.rowTextCol}>
                <AppText variant="body" weight="700">{h.holiday_date}</AppText>
                <AppText variant="caption" color="secondary">{h.reason || 'Shop Holiday'}</AppText>
              </View>
              <Button
                label="Remove"
                variant="ghost"
                size="sm"
                onPress={() => finance.removeHoliday(h.id)}
              />
            </View>
          ))}
        </View>
      </ModalSheet>

      {/* Info Modal */}
      <ModalSheet
        visible={!!infoModal}
        onClose={() => setInfoModal(null)}
        title={
          infoModal === 'help'
            ? 'Help & Support'
            : infoModal === 'privacy'
              ? 'Privacy Policy'
              : 'Terms & Conditions'
        }
      >
        <AppText variant="body" color="secondary">
          {infoModal === 'help'
            ? 'Need assistance with settlements, staff accounts, or salon settings? Contact QuickCut Support via your registered owner email.'
            : infoModal === 'privacy'
              ? 'QuickCut protects customer and owner data. Customer phone numbers and names respect each customer’s privacy settings.'
              : 'Salon owners retain 100% of service revenue. Walk-in convenience fees collected on behalf of QuickCut are settled per your shop schedule.'}
        </AppText>
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    marginBottom: 14
  },
  identityCard: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 16
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  listRowNoBorder: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    minHeight: 48
  },
  rowTextCol: {
    flex: 1,
    gap: 2
  },
  flexLabel: {
    flex: 1
  },
  locationExpand: {
    marginTop: 10,
    gap: 10
  },
  sheetGap: {
    gap: 10
  },
  holidayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6
  }
});
