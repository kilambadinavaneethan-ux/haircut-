import React, { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, Share, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { PlatformSettings, Profile, Shop, formatCommissionNoticeForApp } from '@quickcut/shared';
import {
  AppText,
  Avatar,
  Button,
  Card,
  Screen,
  SectionCard,
  showConfirmDialog,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import { LatLngPoint, LocationPicker } from '../../components/LocationPicker';
import { ProfilePersonalSection } from './ProfilePersonalSection';
import { ProfileShopsSection } from './ProfileShopsSection';

export interface ProfileScreenProps {
  ownerEmail: string;
  ownerName: string;
  ownerProfile: Profile | null;
  shops: Shop[];
  activeShop: Shop;
  platformSettings: PlatformSettings;
  commissionThisMonth: number;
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

export function ProfileScreen({
  ownerEmail,
  ownerName,
  ownerProfile,
  shops,
  activeShop,
  platformSettings,
  commissionThisMonth,
  scrollToLocationSignal,
  onSelectShop,
  onOpenAddShop,
  onOpenEditShop,
  onSavePersonalDetails,
  onSaveShopLocation,
  onSignOut
}: ProfileScreenProps) {
  const theme = useTheme();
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
      title: 'Sign Out',
      message: 'Sign out of QuickCut Owner?',
      confirmLabel: 'Sign Out',
      cancelLabel: 'Cancel',
      destructive: true,
      onConfirm: onSignOut
    });
  };

  return (
    <Screen
      scroll
      scrollRef={scrollRef}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 32}
      edges={['left', 'right']}
    >
      <Card style={[styles.identityCard, styles.sectionGap]}>
        <Avatar name={displayName} size="lg" variant="ink" />
        <AppText variant="heading" weight="800">
          {displayName}
        </AppText>
        <StatusPill
          label="Shop owner"
          tone="accent"
          icon="shield-checkmark-outline"
          style={styles.roleBadge}
        />
        <AppText variant="caption" color="secondary" selectable>
          {ownerEmail}
        </AppText>
      </Card>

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
        <SectionCard title="Shop location" subtitle={`Set map pin for ${activeShop.name}`}>
          <LocationPicker
            value={draftLocation}
            onChange={setDraftLocation}
            onSave={coords => onSaveShopLocation(activeShop.id, coords)}
            mapHeight={220}
          />
        </SectionCard>
      </View>

      <View style={styles.sectionGap}>
        <SectionCard
          title="Shop owner referral code"
          subtitle={`Give this code to customers signing up for ${activeShop.name}.`}
        >
          <View style={styles.referralRow}>
            <Card
              muted
              padding={theme.spacing.sm}
              style={[styles.referralBox, { borderColor: theme.colors.accentBorder }]}
            >
              <AppText variant="subheading" color="accent" weight="800" selectable>
                {shopReferralCode}
              </AppText>
            </Card>
            <Button
              label="Share"
              variant="accent"
              size="sm"
              icon="share-social-outline"
              onPress={handleShareReferral}
            />
          </View>
        </SectionCard>
      </View>

      <Card
        style={[
          styles.sectionGap,
          {
            backgroundColor: theme.colors.status.success.bg,
            borderColor: theme.colors.status.success.border
          }
        ]}
      >
        <View style={styles.guaranteeHeader}>
          <Ionicons
            name="shield-checkmark-outline"
            size={18}
            color={theme.colors.status.success.text}
          />
          <AppText variant="body" color="success" weight="700">
            {platformSettings.commission_value > 0
              ? 'Platform Commission Policy'
              : 'QuickCut Zero-Fee Guarantee'}
          </AppText>
        </View>
        <AppText variant="caption" color="secondary" style={styles.guaranteeDesc}>
          {platformSettings.commission_value > 0
            ? formatCommissionNoticeForApp(platformSettings)
            : 'QuickCut operates on a strict ₹0 platform fee model. Every rupee paid by customers belongs 100% to your barbershop. There are no hidden fees, cuts, or percentages deducted.'}
        </AppText>
        <AppText variant="caption" color="accent" weight="700">
          Commission this month: Rs{' '}
          {Number.isInteger(commissionThisMonth)
            ? commissionThisMonth
            : commissionThisMonth.toFixed(2)}
        </AppText>
      </Card>

      <Button
        label="Sign Out"
        variant="danger"
        icon="log-out-outline"
        fullWidth
        onPress={handleSignOutPress}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    marginBottom: 16
  },
  identityCard: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 20
  },
  roleBadge: {
    alignSelf: 'center'
  },
  referralRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  referralBox: {
    flex: 1,
    alignItems: 'center'
  },
  guaranteeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4
  },
  guaranteeDesc: {
    lineHeight: 19,
    marginBottom: 6
  }
});
