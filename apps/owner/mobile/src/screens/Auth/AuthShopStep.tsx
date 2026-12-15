import React, { RefObject } from 'react';
import { LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { type SalonType, UI_ERROR_COLORS } from '@quickcut/shared';
import {
  AppText,
  Button,
  FieldError,
  FocusableInputHandle,
  FormInput,
  usePreferences,
  useTheme
} from '@quickcut/ui';
import { LatLngPoint, LocationPicker } from '../../components/LocationPicker';
import { SalonTypeSelector } from '../../components/SalonTypeSelector';
import { ShopHoursPicker } from '../../components/ShopHoursPicker';

export type OwnerShopField =
  'salonType' | 'shopName' | 'shopAddress' | 'shopPhone' | 'pinCode' | 'hours' | 'shopLocation';

interface AuthShopStepProps {
  shopName: string;
  onChangeShopName: (v: string) => void;
  salonType: SalonType | null;
  onChangeSalonType: (v: SalonType) => void;
  shopAddress: string;
  onChangeShopAddress: (v: string) => void;
  shopPhone: string;
  onChangeShopPhone: (v: string) => void;
  pinCode: string;
  onChangePinCode: (v: string) => void;
  openingTime: string;
  onChangeOpeningTime: (v: string) => void;
  closingTime: string;
  onChangeClosingTime: (v: string) => void;
  shopLocation: LatLngPoint | null;
  onChangeLocation: (coords: LatLngPoint | null) => void;
  showLocationPicker: boolean;
  onToggleLocationPicker: (show: boolean) => void;
  fieldErrors: Partial<Record<OwnerShopField, string>>;
  fieldRefs?: Partial<Record<OwnerShopField, RefObject<FocusableInputHandle | null>>>;
  onFieldLayout?: (field: OwnerShopField, event: LayoutChangeEvent) => void;
  loggingIn: boolean;
}

export function AuthShopStep({
  shopName,
  onChangeShopName,
  salonType,
  onChangeSalonType,
  shopAddress,
  onChangeShopAddress,
  shopPhone,
  onChangeShopPhone,
  pinCode,
  onChangePinCode,
  openingTime,
  onChangeOpeningTime,
  closingTime,
  onChangeClosingTime,
  shopLocation,
  onChangeLocation,
  showLocationPicker,
  onToggleLocationPicker,
  fieldErrors,
  fieldRefs,
  onFieldLayout,
  loggingIn
}: AuthShopStepProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const isDark = display.mode === 'dark';

  const boxErrorStyle = {
    borderWidth: 1,
    borderRadius: theme.radius.md,
    borderColor: isDark ? theme.colors.status.danger.border : UI_ERROR_COLORS.border,
    backgroundColor: isDark ? theme.colors.status.danger.bg : UI_ERROR_COLORS.background,
    padding: 8
  };

  return (
    <View style={styles.section}>
      <AppText variant="micro" color="accent" weight="800" style={styles.sectionLabel}>
        2. YOUR SALON DETAILS
      </AppText>

      <View
        onLayout={e => onFieldLayout?.('salonType', e)}
        style={fieldErrors.salonType ? boxErrorStyle : undefined}
      >
        <SalonTypeSelector value={salonType} onChange={onChangeSalonType} disabled={loggingIn} />
        <FieldError message={fieldErrors.salonType} />
      </View>

      <FormInput
        ref={fieldRefs?.shopName}
        onWrapperLayout={e => onFieldLayout?.('shopName', e)}
        label="Salon Name *"
        placeholder="e.g. Royal Cuts & Beauty Lounge"
        value={shopName}
        onChangeText={onChangeShopName}
        errorText={fieldErrors.shopName}
        editable={!loggingIn}
        leftIcon="storefront-outline"
      />

      <FormInput
        ref={fieldRefs?.shopAddress}
        onWrapperLayout={e => onFieldLayout?.('shopAddress', e)}
        label="Shop Address *"
        placeholder="e.g. Shop 4, 100ft Road, Indiranagar"
        value={shopAddress}
        onChangeText={onChangeShopAddress}
        errorText={fieldErrors.shopAddress}
        editable={!loggingIn}
        leftIcon="location-outline"
      />

      <FormInput
        ref={fieldRefs?.pinCode}
        onWrapperLayout={e => onFieldLayout?.('pinCode', e)}
        label="PIN Code (Optional)"
        placeholder="560038"
        value={pinCode}
        onChangeText={onChangePinCode}
        errorText={fieldErrors.pinCode}
        keyboardType="number-pad"
        maxLength={6}
        editable={!loggingIn}
        leftIcon="pin-outline"
      />

      <FormInput
        ref={fieldRefs?.shopPhone}
        onWrapperLayout={e => onFieldLayout?.('shopPhone', e)}
        label="Shop Contact Phone (Optional)"
        placeholder="+91 98765 43210"
        value={shopPhone}
        onChangeText={onChangeShopPhone}
        errorText={fieldErrors.shopPhone}
        keyboardType="phone-pad"
        editable={!loggingIn}
        leftIcon="call-outline"
      />

      <View
        onLayout={e => onFieldLayout?.('hours', e)}
        style={fieldErrors.hours ? boxErrorStyle : undefined}
      >
        <ShopHoursPicker
          openingTime={openingTime}
          closingTime={closingTime}
          onChangeOpeningTime={onChangeOpeningTime}
          onChangeClosingTime={onChangeClosingTime}
          disabled={loggingIn}
        />
        <FieldError message={fieldErrors.hours} />
      </View>

      <View style={styles.locHeader} onLayout={e => onFieldLayout?.('shopLocation', e)}>
        <AppText variant="micro" color="muted" weight="700">
          SHOP MAP LOCATION (OPTIONAL)
        </AppText>
        {!showLocationPicker ? (
          <Button
            label="Set pin on map"
            variant="ghost"
            size="sm"
            onPress={() => onToggleLocationPicker(true)}
          />
        ) : null}
      </View>

      {showLocationPicker ? (
        <LocationPicker
          value={shopLocation}
          onChange={onChangeLocation}
          allowSkip
          onSkip={() => {
            onChangeLocation(null);
            onToggleLocationPicker(false);
          }}
          mapHeight={170}
        />
      ) : (
        <AppText variant="caption" color="muted">
          Skipped for now — you can set your shop pin later in Profile.
        </AppText>
      )}
      <FieldError message={fieldErrors.shopLocation} />
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 12,
    marginTop: 6
  },
  sectionLabel: {
    letterSpacing: 0.7
  },
  locHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  }
});
