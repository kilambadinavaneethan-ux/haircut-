import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Button, ErrorBanner, Input, ModalSheet } from '@quickcut/ui';
import { LatLngPoint, LocationPicker } from './LocationPicker';

export interface AddShopModalProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (values: {
    name: string;
    address: string;
    phone: string | null;
    latitude: number | null;
    longitude: number | null;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export function AddShopModal({ visible, onClose, onSubmit }: AddShopModalProps) {
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState<LatLngPoint | null>(null);
  const [showLocationPicker, setShowLocationPicker] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setName('');
      setAddress('');
      setPhone('');
      setLocation(null);
      setShowLocationPicker(true);
      setErrorMsg(null);
      setSaving(false);
    }
  }, [visible]);

  const handleSubmit = async () => {
    if (!name.trim() || !address.trim()) {
      setErrorMsg('Please provide both shop name and address.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    const res = await onSubmit({
      name: name.trim(),
      address: address.trim(),
      phone: phone.trim() || null,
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

        <Input
          label="Barbershop Name *"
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
