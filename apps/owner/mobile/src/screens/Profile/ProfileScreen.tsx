import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, Share, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type Language, Profile, Shop } from '@quickcut/shared';
import {
  AppText,
  WebsiteLink,
  Avatar,
  Button,
  Card,
  Input,
  ModalSheet,
  Screen,
  SectionCard,
  showConfirmDialog,
  useTabBarHeight,
  usePreferences,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import { useFinance } from '../../../../src/utils/finance';
import { LatLngPoint, LocationPicker } from '../../components/LocationPicker';

export interface ProfileScreenProps {
  ownerEmail: string;
  ownerName: string;
  ownerProfile: Profile | null;
  shops: Shop[];
  activeShop: Shop;
  scrollToLocationSignal: number;
  openHolidaysSignal?: number;
  onConsumeLocationSignal?: () => void;
  onConsumeHolidaysSignal?: () => void;
  language: Language;
  notificationsEnabled: boolean;
  autoRefreshQueue: boolean;
  onChangeLanguage: (lang: Language) => void;
  onToggleNotifications: (enabled: boolean) => void;
  onToggleAutoRefresh: (enabled: boolean) => void;
  onOpenEditProfile: () => void;
  onOpenMySalons: () => void;
  onOpenSalonSettings: () => void;
  onOpenSettlements: () => void;
  onOpenWallet?: () => void;
  onOpenReports: () => void;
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
  openHolidaysSignal = 0,
  onConsumeLocationSignal,
  onConsumeHolidaysSignal,
  language,
  notificationsEnabled,
  autoRefreshQueue,
  onChangeLanguage,
  onToggleNotifications,
  onToggleAutoRefresh,
  onOpenEditProfile,
  onOpenMySalons,
  onOpenSalonSettings,
  onOpenSettlements,
  onOpenWallet,
  onOpenReports,
  onSaveShopLocation,
  onSignOut
}: ProfileScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { display, change } = usePreferences();
  const finance = useFinance(activeShop.id, url => Linking.openURL(url));

  const displayName =
    ownerProfile?.full_name?.trim() || ownerName || ownerEmail.split('@')[0] || 'Shop Owner';

  // Bottom sheets
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [holidaysOpen, setHolidaysOpen] = useState(false);
  const [holidayCalendarOpen, setHolidayCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date());
  const [referralOpen, setReferralOpen] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [appSettingsOpen, setAppSettingsOpen] = useState(false);
  const [helpLegalOpen, setHelpLegalOpen] = useState(false);
  const [legalDetail, setLegalDetail] = useState<'help' | 'privacy' | 'terms' | 'about' | null>(
    null
  );
  const [accountSecurityOpen, setAccountSecurityOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [savingLocation, setSavingLocation] = useState(false);

  const [draftLocation, setDraftLocation] = useState<LatLngPoint | null>(
    activeShop.latitude != null && activeShop.longitude != null
      ? { latitude: activeShop.latitude, longitude: activeShop.longitude }
      : null
  );

  useEffect(() => {
    setDraftLocation(
      activeShop.latitude != null && activeShop.longitude != null
        ? { latitude: activeShop.latitude, longitude: activeShop.longitude }
        : null
    );
  }, [activeShop.id, activeShop.latitude, activeShop.longitude]);

  useEffect(() => {
    if (scrollToLocationSignal > 0) {
      setLocationModalOpen(true);
      onConsumeLocationSignal?.();
    }
  }, [onConsumeLocationSignal, scrollToLocationSignal]);

  useEffect(() => {
    if (openHolidaysSignal > 0) {
      setHolidaysOpen(true);
      onConsumeHolidaysSignal?.();
    }
  }, [onConsumeHolidaysSignal, openHolidaysSignal]);

  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    return { year, month, cells };
  }, [calendarMonth]);

  const handleSaveLocation = async () => {
    if (!draftLocation) {
      trimlyAlert('Select Location', 'Tap or search on the map to set your shop pin.');
      return;
    }
    setSavingLocation(true);
    const res = await onSaveShopLocation(activeShop.id, draftLocation);
    setSavingLocation(false);
    if (res.ok) {
      trimlyAlert('Location Saved', `${activeShop.name} map location has been updated.`);
      setLocationModalOpen(false);
    } else {
      trimlyAlert('Could Not Save', res.error || 'Please try again.');
    }
  };

  const shopReferralCode =
    activeShop.referral_code || `${activeShop.name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}2026`;

  const handleCopyReferral = async () => {
    await Clipboard.setStringAsync(shopReferralCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleShareReferral = async () => {
    try {
      await Share.share({
        message: `Join ${activeShop.name} on Trimmly! Use my owner referral code ${shopReferralCode} when signing up in the Trimmly App.`
      });
    } catch {
      trimlyAlert('Share Failed', 'Could not open share dialog.');
    }
  };

  const handleSignOutPress = () => {
    showConfirmDialog({
      title: 'Logout',
      message: 'Are you sure you want to log out?',
      confirmLabel: 'Logout',
      cancelLabel: 'Cancel',
      destructive: true,
      onConfirm: onSignOut
    });
  };

  const holidaySubtitle =
    finance.holidays.length === 0
      ? 'No upcoming holidays'
      : finance.holidays.length === 1
        ? '1 upcoming holiday'
        : `${finance.holidays.length} upcoming holidays`;

  const salonCountLabel = `${shops.length}`;
  const locationSubtitle =
    activeShop.latitude != null ? 'Location configured' : 'Set your salon location';

  return (
    <Screen
      scroll
      bottomPadding={tabBarHeight + Math.max(insets.bottom, 12) + 20}
      edges={['left', 'right']}
    >
      {/* 1. COMPACT OWNER HEADER */}
      <Card onPress={onOpenEditProfile} padding={14} style={[styles.ownerCard, styles.sectionGap]}>
        <Avatar name={displayName} size="md" variant="ink" />
        <View style={styles.ownerInfoCol}>
          <AppText variant="subheading" weight="800" numberOfLines={1}>
            {displayName}
          </AppText>
          <AppText variant="caption" color="accent" weight="700" numberOfLines={1}>
            Salon Owner
          </AppText>
          <AppText variant="caption" color="secondary" numberOfLines={1}>
            {ownerEmail}
          </AppText>
        </View>
        <Pressable
          onPress={onOpenEditProfile}
          hitSlop={8}
          accessibilityLabel="Edit profile"
          style={styles.editIconBtn}
        >
          <Ionicons name="create-outline" size={20} color={theme.colors.textSecondary} />
        </Pressable>
      </Card>

      {/* 2. BUSINESS */}
      <View style={styles.sectionGap}>
        <SectionCard title="Business">
          <Pressable
            onPress={onOpenMySalons}
            style={[styles.menuRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="storefront-outline" size={20} color={theme.colors.textSecondary} />
            <AppText variant="body" weight="600" style={styles.menuTitle}>
              My Salons ({salonCountLabel})
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable
            onPress={onOpenWallet ?? onOpenSettlements}
            style={[styles.menuRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="wallet-outline" size={20} color="#E4BA68" />
            <View style={styles.menuTitleCol}>
              <AppText variant="body" weight="700">
                Trimmly Business Wallet
              </AppText>
              <AppText variant="caption" color="secondary" numberOfLines={1}>
                Earnings, withdrawals, bank & statements
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable
            onPress={onOpenSalonSettings}
            style={[styles.menuRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="settings-outline" size={20} color={theme.colors.textSecondary} />
            <View style={styles.menuTitleCol}>
              <AppText variant="body" weight="600">
                Salon Settings
              </AppText>
              <AppText variant="caption" color="secondary" numberOfLines={1}>
                {activeShop.name}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable
            onPress={() => setLocationModalOpen(true)}
            style={[styles.menuRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="location-outline" size={20} color={theme.colors.textSecondary} />
            <View style={styles.menuTitleCol}>
              <AppText variant="body" weight="600">
                Salon Location
              </AppText>
              <AppText variant="caption" color="secondary">
                {locationSubtitle}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable
            onPress={() => setHolidaysOpen(true)}
            style={[styles.menuRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="calendar-outline" size={20} color={theme.colors.textSecondary} />
            <View style={styles.menuTitleCol}>
              <AppText variant="body" weight="600">
                Holiday Management
              </AppText>
              <AppText variant="caption" color="secondary">
                {holidaySubtitle}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable onPress={() => setReferralOpen(true)} style={styles.menuRowNoBorder}>
            <Ionicons name="share-social-outline" size={20} color={theme.colors.textSecondary} />
            <AppText variant="body" weight="600" style={styles.menuTitle}>
              Referral Code
            </AppText>
            <AppText variant="caption" color="accent" weight="700">
              Share
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>
        </SectionCard>
      </View>

      {/* 3. FINANCE */}
      <View style={styles.sectionGap}>
        <SectionCard title="Finance">
          <Pressable
            onPress={onOpenReports}
            style={[styles.menuRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="bar-chart-outline" size={20} color={theme.colors.textSecondary} />
            <AppText variant="body" weight="600" style={styles.menuTitle}>
              Reports
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable onPress={onOpenSettlements} style={styles.menuRowNoBorder}>
            <Ionicons name="wallet-outline" size={20} color={theme.colors.textSecondary} />
            <AppText variant="body" weight="600" style={styles.menuTitle}>
              Settlement History
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>
        </SectionCard>
      </View>

      {/* 4. PREFERENCES */}
      <View style={styles.sectionGap}>
        <SectionCard title="Preferences">
          <Pressable
            onPress={() => setLanguageOpen(true)}
            style={[styles.menuRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="language-outline" size={20} color={theme.colors.textSecondary} />
            <AppText variant="body" weight="600" style={styles.menuTitle}>
              Language
            </AppText>
            <AppText variant="caption" color="secondary">
              {language === 'ta' ? 'தமிழ்' : 'English'}
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable
            onPress={() => setThemeOpen(true)}
            style={[styles.menuRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons
              name={display.mode === 'dark' ? 'moon-outline' : 'sunny-outline'}
              size={20}
              color={theme.colors.textSecondary}
            />
            <AppText variant="body" weight="600" style={styles.menuTitle}>
              Theme
            </AppText>
            <AppText variant="caption" color="secondary">
              {display.mode === 'dark' ? 'Dark' : 'Light'}
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable
            onPress={() => setNotificationsOpen(true)}
            style={[styles.menuRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="notifications-outline" size={20} color={theme.colors.textSecondary} />
            <AppText variant="body" weight="600" style={styles.menuTitle}>
              Notifications
            </AppText>
            <AppText variant="caption" color="secondary">
              {notificationsEnabled ? 'On' : 'Off'}
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable onPress={() => setAppSettingsOpen(true)} style={styles.menuRowNoBorder}>
            <Ionicons name="options-outline" size={20} color={theme.colors.textSecondary} />
            <AppText variant="body" weight="600" style={styles.menuTitle}>
              App Settings
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>
        </SectionCard>
      </View>

      {/* 5. SUPPORT AND ACCOUNT */}
      <View style={styles.sectionGap}>
        <SectionCard title="Support & Account">
          <WebsiteLink page="owner" label="Owner web (staging)" />
          <Pressable
            onPress={() => {
              setLegalDetail(null);
              setHelpLegalOpen(true);
            }}
            style={[styles.menuRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="help-circle-outline" size={20} color={theme.colors.textSecondary} />
            <AppText variant="body" weight="600" style={styles.menuTitle}>
              Help & Legal
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable onPress={() => setAccountSecurityOpen(true)} style={styles.menuRowNoBorder}>
            <Ionicons
              name="shield-checkmark-outline"
              size={20}
              color={theme.colors.textSecondary}
            />
            <AppText variant="body" weight="600" style={styles.menuTitle}>
              Account & Security
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>
        </SectionCard>
      </View>

      {/* 6. LOGOUT */}
      <Pressable
        onPress={handleSignOutPress}
        accessibilityRole="button"
        style={[
          styles.logoutRow,
          {
            backgroundColor: theme.colors.status.danger.bg,
            borderColor: theme.colors.status.danger.border,
            borderRadius: theme.radius.lg
          }
        ]}
      >
        <Ionicons name="log-out-outline" size={20} color={theme.colors.status.danger.solid} />
        <AppText variant="body" weight="700" color="danger">
          Logout
        </AppText>
      </Pressable>

      {/* Salon Location Modal */}
      <ModalSheet
        visible={locationModalOpen}
        onClose={() => setLocationModalOpen(false)}
        title="Salon Location"
        subtitle={activeShop.name}
      >
        <View style={styles.sheetGap}>
          <AppText variant="caption" color="secondary">
            {activeShop.address}
          </AppText>
          <LocationPicker value={draftLocation} onChange={setDraftLocation} />
          <Button
            label="Save Location"
            variant="primary"
            fullWidth
            loading={savingLocation}
            onPress={() => void handleSaveLocation()}
          />
        </View>
      </ModalSheet>

      {/* Holiday Management Modal */}
      <ModalSheet
        visible={holidaysOpen}
        onClose={() => setHolidaysOpen(false)}
        title="Holiday Management"
        subtitle={activeShop.name}
      >
        <View style={styles.sheetGap}>
          <Pressable
            onPress={() => setHolidayCalendarOpen(prev => !prev)}
            style={[
              styles.dropdownTrigger,
              {
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surfaceMuted,
                borderRadius: theme.radius.md
              }
            ]}
          >
            <Ionicons name="calendar-outline" size={18} color={theme.colors.textSecondary} />
            <AppText variant="body" weight="600" style={styles.menuTitle}>
              {finance.holidayDate || 'Select holiday date'}
            </AppText>
            <Ionicons
              name={holidayCalendarOpen ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={theme.colors.textSecondary}
            />
          </Pressable>

          {holidayCalendarOpen ? (
            <View
              style={[
                styles.calendarCard,
                {
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface,
                  borderRadius: theme.radius.md
                }
              ]}
            >
              <View style={styles.calendarHeader}>
                <Pressable
                  onPress={() =>
                    setCalendarMonth(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
                  }
                  hitSlop={8}
                >
                  <Ionicons name="chevron-back" size={20} color={theme.colors.text} />
                </Pressable>
                <AppText variant="body" weight="700">
                  {calendarMonth.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
                </AppText>
                <Pressable
                  onPress={() =>
                    setCalendarMonth(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
                  }
                  hitSlop={8}
                >
                  <Ionicons name="chevron-forward" size={20} color={theme.colors.text} />
                </Pressable>
              </View>
              <View style={styles.calendarGrid}>
                {calendarDays.cells.map((day, idx) => {
                  if (!day) return <View key={`empty-${idx}`} style={styles.calendarCell} />;
                  const iso = `${calendarDays.year}-${String(calendarDays.month + 1).padStart(
                    2,
                    '0'
                  )}-${String(day).padStart(2, '0')}`;
                  const isSelected = iso === finance.holidayDate;
                  return (
                    <Pressable
                      key={iso}
                      onPress={() => {
                        finance.setHolidayDate(iso);
                        setHolidayCalendarOpen(false);
                      }}
                      style={[
                        styles.calendarCell,
                        isSelected && {
                          backgroundColor: theme.colors.ink,
                          borderRadius: theme.radius.sm
                        }
                      ]}
                    >
                      <AppText
                        variant="caption"
                        weight={isSelected ? '800' : '500'}
                        color={isSelected ? 'onInk' : 'primary'}
                      >
                        {day}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          <Input
            label="Holiday description (optional)"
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

          {finance.holidays.length === 0 ? (
            <AppText variant="caption" color="muted">
              No upcoming holidays
            </AppText>
          ) : (
            finance.holidays.map(h => (
              <View key={h.id} style={styles.holidayRow}>
                <View style={styles.menuTitleCol}>
                  <AppText variant="body" weight="700">
                    {h.holiday_date}
                  </AppText>
                  <AppText variant="caption" color="secondary">
                    {h.reason || 'Shop Holiday'}
                  </AppText>
                </View>
                <Button
                  label="Remove"
                  variant="ghost"
                  size="sm"
                  onPress={() => finance.removeHoliday(h.id)}
                />
              </View>
            ))
          )}
        </View>
      </ModalSheet>

      {/* Referral Code Sheet */}
      <ModalSheet
        visible={referralOpen}
        onClose={() => setReferralOpen(false)}
        title="Referral Code"
        subtitle={activeShop.name}
      >
        <View style={styles.sheetGap}>
          <Card
            style={[
              styles.refCodeCard,
              { backgroundColor: theme.colors.ink, borderColor: theme.colors.accent }
            ]}
          >
            <AppText variant="title" color="accent" weight="800" align="center" selectable>
              {shopReferralCode}
            </AppText>
          </Card>
          <View style={styles.actionPair}>
            <Button
              label={copiedCode ? 'Copied' : 'Copy Code'}
              variant="outline"
              icon={copiedCode ? 'checkmark' : 'copy-outline'}
              onPress={() => void handleCopyReferral()}
              style={styles.flexBtn}
            />
            <Button
              label="Share"
              variant="accent"
              icon="share-social-outline"
              onPress={() => void handleShareReferral()}
              style={styles.flexBtn}
            />
          </View>
        </View>
      </ModalSheet>

      {/* Language Sheet */}
      <ModalSheet visible={languageOpen} onClose={() => setLanguageOpen(false)} title="Language">
        <View style={styles.sheetGap}>
          {(
            [
              { key: 'en', label: 'English' },
              { key: 'ta', label: 'தமிழ் (Tamil)' }
            ] as const
          ).map(opt => (
            <Pressable
              key={opt.key}
              onPress={() => {
                onChangeLanguage(opt.key);
                setLanguageOpen(false);
              }}
              style={[styles.sheetOptionRow, { borderColor: theme.colors.border }]}
            >
              <AppText
                variant="body"
                weight={language === opt.key ? '700' : '500'}
                style={styles.menuTitle}
              >
                {opt.label}
              </AppText>
              {language === opt.key ? (
                <Ionicons name="checkmark" size={18} color={theme.colors.ink} />
              ) : null}
            </Pressable>
          ))}
        </View>
      </ModalSheet>

      {/* Theme Sheet */}
      <ModalSheet visible={themeOpen} onClose={() => setThemeOpen(false)} title="Theme">
        <View style={styles.sheetGap}>
          {(
            [
              { key: 'light', label: 'Light' },
              { key: 'dark', label: 'Dark' }
            ] as const
          ).map(opt => (
            <Pressable
              key={opt.key}
              onPress={() => {
                change({ mode: opt.key });
                setThemeOpen(false);
              }}
              style={[styles.sheetOptionRow, { borderColor: theme.colors.border }]}
            >
              <AppText
                variant="body"
                weight={display.mode === opt.key ? '700' : '500'}
                style={styles.menuTitle}
              >
                {opt.label}
              </AppText>
              {display.mode === opt.key ? (
                <Ionicons name="checkmark" size={18} color={theme.colors.ink} />
              ) : null}
            </Pressable>
          ))}
        </View>
      </ModalSheet>

      {/* Notifications Sheet */}
      <ModalSheet
        visible={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        title="Notifications"
      >
        <View style={styles.sheetGap}>
          <View style={styles.switchRow}>
            <View style={styles.menuTitleCol}>
              <AppText variant="body" weight="600">
                Salon alerts & updates
              </AppText>
              <AppText variant="caption" color="secondary">
                Queue, appointment, staff and settlement reminders
              </AppText>
            </View>
            <Switch
              value={notificationsEnabled}
              onValueChange={onToggleNotifications}
              trackColor={{ false: theme.colors.borderStrong, true: theme.colors.ink }}
              thumbColor={notificationsEnabled ? theme.colors.accent : theme.colors.surface}
            />
          </View>
        </View>
      </ModalSheet>

      {/* App Settings Sheet */}
      <ModalSheet
        visible={appSettingsOpen}
        onClose={() => setAppSettingsOpen(false)}
        title="App Settings"
      >
        <View style={styles.sheetGap}>
          <View style={styles.switchRow}>
            <View style={styles.menuTitleCol}>
              <AppText variant="body" weight="600">
                Auto refresh
              </AppText>
              <AppText variant="caption" color="secondary">
                Automatically update salon information.
              </AppText>
            </View>
            <Switch
              value={autoRefreshQueue}
              onValueChange={onToggleAutoRefresh}
              trackColor={{ false: theme.colors.borderStrong, true: theme.colors.ink }}
              thumbColor={autoRefreshQueue ? theme.colors.accent : theme.colors.surface}
            />
          </View>
          <View style={[styles.versionRow, { borderTopColor: theme.colors.borderSubtle }]}>
            <AppText variant="caption" color="secondary">
              Application version
            </AppText>
            <AppText variant="caption" weight="700">
              1.0.0
            </AppText>
          </View>
        </View>
      </ModalSheet>

      {/* Help & Legal Sheet */}
      <ModalSheet
        visible={helpLegalOpen}
        onClose={() => setHelpLegalOpen(false)}
        title={
          legalDetail === 'help'
            ? 'Help & Support'
            : legalDetail === 'privacy'
              ? 'Privacy Policy'
              : legalDetail === 'terms'
                ? 'Terms & Conditions'
                : legalDetail === 'about'
                  ? 'About Trimmly'
                  : 'Help & Legal'
        }
      >
        {legalDetail ? (
          <View style={styles.sheetGap}>
            {legalDetail === 'help' && <WebsiteLink page="contact" label="Contact Trimmly" />}
            {legalDetail === 'about' && <WebsiteLink page="about" label="About Trimmly online" />}
            <AppText variant="body" color="secondary">
              {legalDetail === 'help'
                ? 'For assistance with salon settings, staff accounts, or settlements, reach out through your registered Trimmly Owner email.'
                : legalDetail === 'privacy'
                  ? 'Trimmly protects customer, staff, and owner data. Customer names and phone numbers respect each customer’s privacy settings.'
                  : legalDetail === 'terms'
                    ? 'Salon owners retain 100% of service revenue. Walk-in convenience fees collected on behalf of Trimmly are settled per your shop schedule.'
                    : 'Trimmly Owner Mobile — Version 1.0.0'}
            </AppText>
            <Button label="Back" variant="outline" onPress={() => setLegalDetail(null)} />
          </View>
        ) : (
          <View style={styles.sheetGap}>
            {(
              [
                { key: 'help', label: 'Help & Support', icon: 'help-circle-outline' },
                { key: 'privacy', label: 'Privacy Policy', icon: 'shield-outline' },
                { key: 'terms', label: 'Terms & Conditions', icon: 'document-text-outline' },
                {
                  key: 'about',
                  label: 'About Trimmly (v1.0.0)',
                  icon: 'information-circle-outline'
                }
              ] as const
            ).map(item => (
              <Pressable
                key={item.key}
                onPress={() => setLegalDetail(item.key)}
                style={[styles.sheetOptionRow, { borderColor: theme.colors.border }]}
              >
                <Ionicons name={item.icon} size={20} color={theme.colors.textSecondary} />
                <AppText variant="body" weight="600" style={styles.menuTitle}>
                  {item.label}
                </AppText>
                <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
              </Pressable>
            ))}
          </View>
        )}
      </ModalSheet>

      {/* Account & Security Sheet */}
      <ModalSheet
        visible={accountSecurityOpen}
        onClose={() => setAccountSecurityOpen(false)}
        title="Account & Security"
        subtitle={ownerEmail}
      >
        <View style={styles.sheetGap}>
          <Pressable
            onPress={() => {
              setAccountSecurityOpen(false);
              onOpenEditProfile();
            }}
            style={[styles.sheetOptionRow, { borderColor: theme.colors.border }]}
          >
            <Ionicons name="person-outline" size={20} color={theme.colors.textSecondary} />
            <AppText variant="body" weight="600" style={styles.menuTitle}>
              Personal details
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>
          <AppText variant="caption" color="secondary">
            Email changes and password resets are managed securely through your registered sign-in
            account.
          </AppText>
        </View>
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    marginBottom: 14
  },
  ownerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  ownerInfoCol: {
    flex: 1,
    gap: 1
  },
  editIconBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center'
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    minHeight: 50,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  menuRowNoBorder: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    minHeight: 50
  },
  menuTitle: {
    flex: 1
  },
  menuTitleCol: {
    flex: 1,
    gap: 1
  },
  logoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    minHeight: 50,
    marginBottom: 8
  },
  sheetGap: {
    gap: 10
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    minHeight: 48
  },
  calendarCard: {
    borderWidth: 1,
    padding: 10,
    gap: 8
  },
  calendarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap'
  },
  calendarCell: {
    width: '14.28%',
    height: 36,
    alignItems: 'center',
    justifyContent: 'center'
  },
  holidayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4
  },
  refCodeCard: {
    borderWidth: 1.5,
    paddingVertical: 16
  },
  actionPair: {
    flexDirection: 'row',
    gap: 10
  },
  flexBtn: {
    flex: 1
  },
  sheetOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  versionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    marginTop: 4
  }
});
