import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Shop } from '@quickcut/shared';
import { Button, ErrorBanner, Input, ModalSheet } from '@quickcut/ui';
import { formatTimeHHMM, validateAndFormatTimeHHMMSS } from '../utils/stats';

export interface EditShopModalProps {
  visible: boolean;
  shop: Shop | null;
  onClose: () => void;
  onSave: (values: {
    name: string;
    address: string;
    phone: string | null;
    opening_time: string;
    closing_time: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export function EditShopModal({ visible, shop, onClose, onSave }: EditShopModalProps) {
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [openingTime, setOpeningTime] = useState('09:00');
  const [closingTime, setClosingTime] = useState('21:00');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible && shop) {
      setName(shop.name || '');
      setAddress(shop.address || '');
      setPhone(shop.phone || '');
      setOpeningTime(formatTimeHHMM(shop.opening_time));
      setClosingTime(formatTimeHHMM(shop.closing_time));
      setErrorMsg(null);
      setSaving(false);
    }
  }, [shop, visible]);

  const handleSubmit = async () => {
    if (!name.trim()) {
      setErrorMsg('Shop name is required.');
      return;
    }
    if (!address.trim()) {
      setErrorMsg('Shop address is required.');
      return;
    }

    const formattedOpen = validateAndFormatTimeHHMMSS(openingTime);
    if (!formattedOpen) {
      setErrorMsg('Opening time must be in 24-hour HH:MM format (e.g. 09:00).');
      return;
    }

    const formattedClose = validateAndFormatTimeHHMMSS(closingTime);
    if (!formattedClose) {
      setErrorMsg('Closing time must be in 24-hour HH:MM format (e.g. 21:00).');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    const res = await onSave({
      name: name.trim(),
      address: address.trim(),
      phone: phone.trim() || null,
      opening_time: formattedOpen,
      closing_time: formattedClose
    });
    setSaving(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Could not update shop details.');
    }
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Edit Shop Details"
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
            label="Save Changes"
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
          label="Shop Name *"
          placeholder="Shop name"
          value={name}
          onChangeText={setName}
          editable={!saving}
          leftIcon="storefront-outline"
        />

        <Input
          label="Address *"
          placeholder="Full shop address"
          value={address}
          onChangeText={setAddress}
          editable={!saving}
          leftIcon="location-outline"
        />

        <Input
          label="Phone"
          placeholder="+91 98765 43210"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          editable={!saving}
          leftIcon="call-outline"
        />

        <View style={styles.hoursRow}>
          <View style={styles.hourCol}>
            <Input
              label="Opening (HH:MM)"
              placeholder="09:00"
              value={openingTime}
              onChangeText={setOpeningTime}
              autoCapitalize="none"
              editable={!saving}
            />
          </View>
          <View style={styles.hourCol}>
            <Input
              label="Closing (HH:MM)"
              placeholder="21:00"
              value={closingTime}
              onChangeText={setClosingTime}
              autoCapitalize="none"
              editable={!saving}
            />
          </View>
        </View>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  formGap: {
    gap: 12
  },
  hoursRow: {
    flexDirection: 'row',
    gap: 10
  },
  hourCol: {
    flex: 1
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10
  },
  footerBtn: {
    flex: 1
  }
});
