import React from 'react';
import { StyleSheet, View } from 'react-native';
import { type SalonType } from '@quickcut/shared';
import { AppText, Button, Input } from '@quickcut/ui';
import { LatLngPoint, LocationPicker } from '../../components/LocationPicker';
import { SalonTypeSelector } from '../../components/SalonTypeSelector';
import { ShopHoursPicker } from '../../components/ShopHoursPicker';

interface AuthShopStepProps {
  shopName: string;
  onChangeShopName: (v: string) => void;
  salonType: SalonType | null;
  onChangeSalonType: (v: SalonType) => void;
  shopAddress: string;
  onChangeShopAddress: (v: string) => void;
  shopPhone: string;
  onChangeShopPhone: (v: string) => void;
  openingTime: string;
  onChangeOpeningTime: (v: string) => void;
  closingTime: string;
  onChangeClosingTime: (v: string) => void;
  shopLocation: LatLngPoint | null;
  onChangeLocation: (coords: LatLngPoint | null) => void;
  showLocationPicker: boolean;
  onToggleLocationPicker: (show: boolean) => void;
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
  openingTime,
  onChangeOpeningTime,
  closingTime,
  onChangeClosingTime,
  shopLocation,
  onChangeLocation,
  showLocationPicker,
  onToggleLocationPicker,
  loggingIn
}: AuthShopStepProps) {
  return (
    <View style={styles.section}>
      <AppText variant="micro" color="accent" weight="800" style={styles.sectionLabel}>
        2. YOUR SALON DETAILS
      </AppText>

      <SalonTypeSelector value={salonType} onChange={onChangeSalonType} disabled={loggingIn} />

      <Input
        label="Salon Name *"
        placeholder="e.g. Royal Cuts & Beauty Lounge"
        value={shopName}
        onChangeText={onChangeShopName}
        editable={!loggingIn}
        leftIcon="storefront-outline"
      />

      <Input
        label="Shop Address *"
        placeholder="e.g. Shop 4, 100ft Road, Indiranagar"
        value={shopAddress}
        onChangeText={onChangeShopAddress}
        editable={!loggingIn}
        leftIcon="location-outline"
      />

      <Input
        label="Shop Contact Phone (Optional)"
        placeholder="+91 80 4111 2222"
        value={shopPhone}
        onChangeText={onChangeShopPhone}
        keyboardType="phone-pad"
        editable={!loggingIn}
        leftIcon="call-outline"
      />

      <ShopHoursPicker
        openingTime={openingTime}
        closingTime={closingTime}
        onChangeOpeningTime={onChangeOpeningTime}
        onChangeClosingTime={onChangeClosingTime}
        disabled={loggingIn}
      />

      <View style={styles.locHeader}>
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
