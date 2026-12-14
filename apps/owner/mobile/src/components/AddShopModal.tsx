import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { type SalonType } from '@quickcut/shared';
import { AppText, Button, ErrorBanner, Input, ModalSheet } from '@quickcut/ui';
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
  const [name, setName] = useState('');
  const [salonType, setSalonType] = useState<SalonType | null>(null);
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [openingTime, setOpeningTime] = useState('09:00:00');
  const [closingTime, setClosingTime] = useState('21:00:00');
  const [location, setLocation] = useState<LatLngPoint | null>(null);
  const [showLocationPicker, setShowLocationPicker] = useState(true);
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
      setErrorMsg(null);
      setSaving(false);
    }
  }, [visible]);

  const handleSubmit = async () => {
    if (!salonType) {
      setErrorMsg("Please select your salon type (Men's, Women's, or Unisex).");
      return;
    }
    if (!name.trim() || !address.trim()) {
      setErrorMsg('Please provide both salon name and address.');
      return;
    }

    const formattedOpen = validateAndFormatTimeHHMMSS(openingTime);
    if (!formattedOpen) {
      setErrorMsg('Opening time must be valid (e.g. 09:00 or 9:00 AM).');
      return;
    }

    const formattedClose = validateAndFormatTimeHHMMSS(closingTime);
    if (!formattedClose) {
      setErrorMsg('Closing time must be valid (e.g. 21:00 or 9:00 PM).');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    const res = await onSubmit({
      name: name.trim(),
      salon_type: salonType,
      address: address.trim(),
      phone: phone.trim() || null,
      opening_time: formattedOpen,
      closing_time: formattedClose,
      latitude: location?.latitude ?? null,
      longitude: location?.longitude ?? null
    });
    setSaving(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Failed to register shop.');
    }
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Register Another Barbershop"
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
          <Button
            label="Register Shop"
            variant="primary"
            loading={saving}
            onPress={handleSubmit}
            style={styles.footerBtn}
          />
        </View>
      }
    >
      <View style={styles.formGap}>
        {errorMsg ? <ErrorBanner message={errorMsg} /> : null}

        <SalonTypeSelector value={salonType} onChange={setSalonType} disabled={saving} />

        <Input
          label="Salon Name *"
          placeholder="Crown & Blade - Indiranagar"
          value={name}
          onChangeText={setName}
          editable={!saving}
          leftIcon="storefront-outline"
        />

        <Input
          label="Shop Address *"
          placeholder="100ft Road, Indiranagar"
          value={address}
          onChangeText={setAddress}
          editable={!saving}
          leftIcon="location-outline"
        />

        <Input
          label="Phone Number (Optional)"
          placeholder="+91 80 4999 8888"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          editable={!saving}
          leftIcon="call-outline"
        />

        <ShopHoursPicker
          openingTime={openingTime}
          closingTime={closingTime}
          onChangeOpeningTime={setOpeningTime}
          onChangeClosingTime={setClosingTime}
          disabled={saving}
        />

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
    gap: 10
  },
  footerBtn: {
    flex: 1
  }
});
