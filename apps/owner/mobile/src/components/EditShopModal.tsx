import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Shop } from '@quickcut/shared';
import { Button, ErrorBanner, Input, ModalSheet } from '@quickcut/ui';
import { validateAndFormatTimeHHMMSS } from '../utils/stats';
import { ShopHoursPicker } from './ShopHoursPicker';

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
  const [openingTime, setOpeningTime] = useState('09:00:00');
  const [closingTime, setClosingTime] = useState('21:00:00');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible && shop) {
      setName(shop.name || '');
      setAddress(shop.address || '');
      setPhone(shop.phone || '');
      setOpeningTime(shop.opening_time || '09:00:00');
      setClosingTime(shop.closing_time || '21:00:00');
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

        <ShopHoursPicker
          openingTime={openingTime}
          closingTime={closingTime}
          onChangeOpeningTime={setOpeningTime}
          onChangeClosingTime={setClosingTime}
          disabled={saving}
        />
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  formGap: {
    gap: 12
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10
  },
  footerBtn: {
    flex: 1
  }
});
