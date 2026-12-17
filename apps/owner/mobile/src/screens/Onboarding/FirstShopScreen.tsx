import React, { ComponentRef, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  normalizeIndianMobile,
  type SalonType,
  UI_ERROR_COLORS,
  validateOwnerShopStep
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  FieldError,
  FocusableInputHandle,
  FormErrorBanner,
  FormInput,
  Screen,
  SubmitButton,
  usePreferences,
  useTheme,
  ValidationSummary
} from '@quickcut/ui';
import { LatLngPoint, LocationPicker } from '../../components/LocationPicker';
import { SalonLogoManager } from '../../components/SalonLogoManager';
import { SalonTypeSelector } from '../../components/SalonTypeSelector';
import { type OptimizedSalonLogoPayload } from '../../services/salonLogoService';
import { ShopHoursPicker } from '../../components/ShopHoursPicker';
import type { AuthSignUpPayload } from '../../services/ownerAuthService';
import { validateAndFormatTimeHHMMSS } from '../../utils/stats';

type FirstShopField = 'salonType' | 'shopName' | 'shopAddress' | 'shopPhone' | 'hours';

interface FirstShopScreenProps {
  ownerName: string;
  initialDraft?: Partial<AuthSignUpPayload>;
  initialError?: string | null;
  onBack?: () => void;
  onSignOut: () => void;
  onCreateShop: (values: {
    name: string;
    salon_type?: SalonType | null;
    address: string;
    phone: string | null;
    opening_time: string;
    closing_time: string;
    latitude: number | null;
    longitude: number | null;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export function FirstShopScreen({
  ownerName,
  initialDraft,
  initialError,
  onBack,
  onSignOut,
  onCreateShop
}: FirstShopScreenProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const lang = 'en' as const;
  const isDark = display.mode === 'dark';

  const [name, setName] = useState(initialDraft?.shopName ?? '');
  const [salonType, setSalonType] = useState<SalonType | null>(initialDraft?.salonType ?? null);
  const [address, setAddress] = useState(initialDraft?.shopAddress ?? '');
  const [phone, setPhone] = useState(initialDraft?.shopPhone ?? '');
  const [openingTime, setOpeningTime] = useState(initialDraft?.openingTime ?? '09:00:00');
  const [closingTime, setClosingTime] = useState(initialDraft?.closingTime ?? '21:00:00');
  const [location, setLocation] = useState<LatLngPoint | null>(initialDraft?.location ?? null);
  const [draftLogo, setDraftLogo] = useState<OptimizedSalonLogoPayload | null>(null);
  const [showLocationPicker, setShowLocationPicker] = useState(true);
  const [creating, setCreating] = useState(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FirstShopField, string>>>({});
  const [serverError, setServerError] = useState<string | null>(initialError ?? null);

  const submitLockRef = useRef(false);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const shopNameRef = useRef<FocusableInputHandle>(null);
  const shopAddressRef = useRef<FocusableInputHandle>(null);
  const shopPhoneRef = useRef<FocusableInputHandle>(null);

  const revalidate = (overrides: {
    salonType?: SalonType | null;
    name?: string;
    address?: string;
    phone?: string;
    openingTime?: string;
    closingTime?: string;
  }) => {
    const res = validateOwnerShopStep({
      salonType: overrides.salonType !== undefined ? overrides.salonType : salonType,
      shopName: overrides.name !== undefined ? overrides.name : name,
      shopAddress: overrides.address !== undefined ? overrides.address : address,
      shopPhone: overrides.phone !== undefined ? overrides.phone : phone,
      openingTime: overrides.openingTime !== undefined ? overrides.openingTime : openingTime,
      closingTime: overrides.closingTime !== undefined ? overrides.closingTime : closingTime,
      lang
    });
    setFieldErrors(res.errors as Partial<Record<FirstShopField, string>>);
    return res;
  };

  const handleSubmit = async () => {
    if (submitLockRef.current || creating) return;
    setHasAttemptedSubmit(true);
    setServerError(null);

    const validation = revalidate({});
    if (!validation.valid) {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      if (validation.firstErrorField === 'shopName') shopNameRef.current?.focus();
      else if (validation.firstErrorField === 'shopAddress') shopAddressRef.current?.focus();
      else if (validation.firstErrorField === 'shopPhone') shopPhoneRef.current?.focus();
      return;
    }

    const formattedOpen = validateAndFormatTimeHHMMSS(openingTime) || '09:00:00';
    const formattedClose = validateAndFormatTimeHHMMSS(closingTime) || '21:00:00';
    const normalizedPhone = phone.trim() ? normalizeIndianMobile(phone) : null;

    submitLockRef.current = true;
    setCreating(true);
    try {
      const res = await onCreateShop({
        name: name.trim(),
        salon_type: salonType,
        address: address.trim(),
        phone: normalizedPhone,
        opening_time: formattedOpen,
        closing_time: formattedClose,
        latitude: showLocationPicker && location ? location.latitude : null,
        longitude: showLocationPicker && location ? location.longitude : null
      });
      if (!res.ok) {
        setServerError(res.error || 'Could not register shop.');
      }
    } finally {
      submitLockRef.current = false;
      setCreating(false);
    }
  };

  const errorCount = Object.values(fieldErrors).filter(Boolean).length;
  const boxErrorStyle = {
    borderWidth: 1,
    borderRadius: theme.radius.md,
    borderColor: isDark ? theme.colors.status.danger.border : UI_ERROR_COLORS.border,
    backgroundColor: isDark ? theme.colors.status.danger.bg : UI_ERROR_COLORS.background,
    padding: 8
  };

  return (
    <Screen
      scroll
      scrollRef={scrollRef}
      paddingHorizontal={theme.spacing.lg}
      paddingTop={theme.spacing.md}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardWrap}
      >
        <View style={styles.topBar}>
          {onBack ? (
            <Button label="Apps" variant="ghost" size="sm" icon="arrow-back" onPress={onBack} />
          ) : (
            <View />
          )}
          <AppText variant="subheading" weight="800">
            Trimly Partner
          </AppText>
          <Button label="Sign Out" variant="ghost" size="sm" onPress={onSignOut} />
        </View>

        <Card style={styles.card}>
          <View
            style={[
              styles.iconCircle,
              { backgroundColor: theme.colors.ink, borderColor: theme.colors.accent }
            ]}
          >
            <Ionicons name="storefront-outline" size={28} color={theme.colors.accent} />
          </View>

          <AppText variant="title" weight="800" align="center">
            Welcome, {ownerName}!
          </AppText>
          <AppText variant="body" color="secondary" align="center">
            Register your salon below to open your live queue, appointments, staff roster, and
            analytics.
          </AppText>

          <View style={styles.formGap}>
            {serverError ? (
              <FormErrorBanner
                message={serverError}
                onRetry={() => setServerError(null)}
                retryLabel="Dismiss"
              />
            ) : null}

            <View style={fieldErrors.salonType ? boxErrorStyle : undefined}>
              <SalonTypeSelector
                value={salonType}
                onChange={val => {
                  setSalonType(val);
                  if (hasAttemptedSubmit || fieldErrors.salonType) revalidate({ salonType: val });
                }}
                disabled={creating}
              />
              <FieldError message={fieldErrors.salonType} />
            </View>

            <FormInput
              ref={shopNameRef}
              label="Salon Name *"
              placeholder="e.g. Royal Cuts Lounge"
              value={name}
              onChangeText={val => {
                setName(val);
                if (hasAttemptedSubmit || fieldErrors.shopName) revalidate({ name: val });
              }}
              errorText={fieldErrors.shopName}
              editable={!creating}
            />
            <FormInput
              ref={shopAddressRef}
              label="Shop Address *"
              placeholder="e.g. 15 CMH Road, Bengaluru"
              value={address}
              onChangeText={val => {
                setAddress(val);
                if (hasAttemptedSubmit || fieldErrors.shopAddress) revalidate({ address: val });
              }}
              errorText={fieldErrors.shopAddress}
              editable={!creating}
            />
            <FormInput
              ref={shopPhoneRef}
              label="Shop Phone (Optional)"
              placeholder="+91 98765 43210"
              value={phone}
              onChangeText={val => {
                setPhone(val);
                if (hasAttemptedSubmit || fieldErrors.shopPhone) revalidate({ phone: val });
              }}
              errorText={fieldErrors.shopPhone}
              keyboardType="phone-pad"
              editable={!creating}
            />

            <View style={fieldErrors.hours ? boxErrorStyle : undefined}>
              <ShopHoursPicker
                openingTime={openingTime}
                closingTime={closingTime}
                onChangeOpeningTime={val => {
                  setOpeningTime(val);
                  if (hasAttemptedSubmit || fieldErrors.hours) revalidate({ openingTime: val });
                }}
                onChangeClosingTime={val => {
                  setClosingTime(val);
                  if (hasAttemptedSubmit || fieldErrors.hours) revalidate({ closingTime: val });
                }}
                disabled={creating}
              />
              <FieldError message={fieldErrors.hours} />
            </View>

            <View style={styles.locHeader}>
              <AppText variant="micro" color="muted" weight="700">
                SHOP MAP PIN (OPTIONAL)
              </AppText>
              {!showLocationPicker ? (
                <Button
                  label="Set on map"
                  variant="ghost"
                  size="sm"
                  onPress={() => setShowLocationPicker(true)}
                />
              ) : null}
            </View>

            {showLocationPicker ? (
              <LocationPicker
                value={location}
                onChange={setLocation}
                allowSkip
                onSkip={() => {
                  setLocation(null);
                  setShowLocationPicker(false);
                }}
                mapHeight={170}
              />
            ) : null}

            <ValidationSummary errorCount={errorCount} />

            <SalonLogoManager
              salonName={name || 'New Salon'}
              draftLogo={draftLogo}
              onDraftLogoChange={setDraftLogo}
            />

            <SubmitButton
              label="Register My Salon"
              loadingLabel="Creating Salon..."
              variant="primary"
              size="lg"
              loading={creating}
              fullWidth
              onPress={handleSubmit}
            />
          </View>
        </Card>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  keyboardWrap: {
    flex: 1
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16
  },
  card: {
    alignItems: 'center',
    gap: 10,
    padding: 18
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center'
  },
  formGap: {
    width: '100%',
    gap: 12,
    marginTop: 8
  },
  locHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  }
});
