import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  normalizeIndianMobile,
  type SalonType,
  UI_ERROR_COLORS,
  validateOwnerShopStep
} from '@quickcut/shared';
import {
  AppText,
  Button,
  FieldError,
  FormErrorBanner,
  FormInput,
  ModalSheet,
  SubmitButton,
  usePreferences,
  useTheme,
  ValidationSummary
} from '@quickcut/ui';
import { validateAndFormatTimeHHMMSS } from '../utils/stats';
import { LatLngPoint, LocationPicker } from './LocationPicker';
import { SalonTypeSelector } from './SalonTypeSelector';
import { ShopHoursPicker } from './ShopHoursPicker';

export interface AddShopModalProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (values: {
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

export function AddShopModal({ visible, onClose, onSubmit }: AddShopModalProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const lang = 'en' as const;
  const isDark = display.mode === 'dark';

  const [name, setName] = useState('');
  const [salonType, setSalonType] = useState<SalonType | null>(null);
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [openingTime, setOpeningTime] = useState('09:00:00');
  const [closingTime, setClosingTime] = useState('21:00:00');
  const [location, setLocation] = useState<LatLngPoint | null>(null);
  const [showLocationPicker, setShowLocationPicker] = useState(true);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setName('');
      setSalonType(null);
      setAddress('');
      setPhone('');
      setOpeningTime('09:00:00');
      setClosingTime('21:00:00');
      setLocation(null);
      setShowLocationPicker(true);
      setHasAttemptedSubmit(false);
      setFieldErrors({});
      setErrorMsg(null);
      setSaving(false);
    }
  }, [visible]);

  const revalidate = (overrides: Record<string, unknown> = {}) => {
    const res = validateOwnerShopStep({
      salonType: ('salonType' in overrides ? overrides.salonType : salonType) as SalonType | null,
      shopName: ('name' in overrides ? overrides.name : name) as string,
      shopAddress: ('address' in overrides ? overrides.address : address) as string,
      shopPhone: ('phone' in overrides ? overrides.phone : phone) as string,
      openingTime: ('openingTime' in overrides ? overrides.openingTime : openingTime) as string,
      closingTime: ('closingTime' in overrides ? overrides.closingTime : closingTime) as string,
      lang
    });
    setFieldErrors(res.errors as Record<string, string>);
    return res;
  };

  const handleSubmit = async () => {
    if (saving) return;
    setHasAttemptedSubmit(true);
    setErrorMsg(null);

    const validation = revalidate();
    if (!validation.valid) {
      return;
    }

    const formattedOpen = validateAndFormatTimeHHMMSS(openingTime) || '09:00:00';
    const formattedClose = validateAndFormatTimeHHMMSS(closingTime) || '21:00:00';
    const normalizedPhone = phone.trim() ? normalizeIndianMobile(phone) : null;

    setSaving(true);
    try {
      const res = await onSubmit({
        name: name.trim(),
        salon_type: salonType,
        address: address.trim(),
        phone: normalizedPhone,
        opening_time: formattedOpen,
        closing_time: formattedClose,
        latitude: location?.latitude ?? null,
        longitude: location?.longitude ?? null
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Failed to register shop.');
      }
    } finally {
      setSaving(false);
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
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Register Another Salon"
      subtitle="Add another branch to your owner account. Admin approves before bookings open."
      footer={
        <View style={styles.footerRow}>
          <Button
            label="Cancel"
            variant="outline"
            disabled={saving}
            onPress={onClose}
            style={styles.footerBtn}
          />
          <SubmitButton
            label="Register Shop"
            loadingLabel="Creating Salon..."
            variant="primary"
            loading={saving}
            onPress={handleSubmit}
            style={styles.footerBtn}
          />
        </View>
      }
    >
      <View style={styles.formGap}>
        {errorMsg ? (
          <FormErrorBanner
            message={errorMsg}
            onRetry={() => setErrorMsg(null)}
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
            disabled={saving}
          />
          <FieldError message={fieldErrors.salonType} />
        </View>

        <FormInput
          label="Salon Name *"
          placeholder="Crown & Blade - Indiranagar"
          value={name}
          onChangeText={val => {
            setName(val);
            if (hasAttemptedSubmit || fieldErrors.shopName) revalidate({ name: val });
          }}
          errorText={fieldErrors.shopName}
          editable={!saving}
          leftIcon="storefront-outline"
        />

        <FormInput
          label="Shop Address *"
          placeholder="100ft Road, Indiranagar"
          value={address}
          onChangeText={val => {
            setAddress(val);
            if (hasAttemptedSubmit || fieldErrors.shopAddress) revalidate({ address: val });
          }}
          errorText={fieldErrors.shopAddress}
          editable={!saving}
          leftIcon="location-outline"
        />

        <FormInput
          label="Phone Number (Optional)"
          placeholder="+91 98765 43210"
          value={phone}
          onChangeText={val => {
            setPhone(val);
            if (hasAttemptedSubmit || fieldErrors.shopPhone) revalidate({ phone: val });
          }}
          errorText={fieldErrors.shopPhone}
          keyboardType="phone-pad"
          editable={!saving}
          leftIcon="call-outline"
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
            disabled={saving}
          />
          <FieldError message={fieldErrors.hours} />
        </View>

        <ValidationSummary errorCount={errorCount} />

        <View style={styles.locHeader}>
          <AppText variant="micro" color="muted" weight="700">
            SHOP LOCATION PIN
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
            onSkip={() => setShowLocationPicker(false)}
            mapHeight={170}
          />
        ) : (
          <AppText variant="caption" color="muted">
            Location skipped for now — you can set it anytime in Profile.
          </AppText>
        )}
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  formGap: {
    gap: 12
  },
  locHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  footerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  footerBtn: { flexGrow: 1, flexShrink: 1, flexBasis: 154, minWidth: 0 }
});
