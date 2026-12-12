import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Service } from '@quickcut/shared';
import { Button, ErrorBanner, Input, ModalSheet } from '@quickcut/ui';

export interface ServiceModalProps {
  visible: boolean;
  editingService: Service | null;
  onClose: () => void;
  onSave: (values: {
    name: string;
    price: number;
    avg_minutes: number;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export function ServiceModal({ visible, editingService, onClose, onSave }: ServiceModalProps) {
  const [name, setName] = useState('');
  const [priceStr, setPriceStr] = useState('250');
  const [durationStr, setDurationStr] = useState('25');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setName(editingService?.name || '');
      setPriceStr(editingService ? String(editingService.price) : '250');
      setDurationStr(editingService ? String(editingService.avg_minutes) : '25');
      setErrorMsg(null);
      setSaving(false);
    }
  }, [editingService, visible]);

  const handleSubmit = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg('Please enter a service name.');
      return;
    }

    const parsedPrice = Number(priceStr);
    if (!Number.isFinite(parsedPrice) || !/^\d+(?:\.\d{1,2})?$/.test(priceStr.trim())) {
      setErrorMsg('Enter zero or a positive price with up to two decimals.');
      return;
    }

    const parsedMinutes = Number(durationStr);
    if (!Number.isInteger(parsedMinutes) || parsedMinutes < 5 || parsedMinutes > 180) {
      setErrorMsg('Duration must be a whole number between 5 and 180 minutes.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    const res = await onSave({
      name: trimmedName,
      price: parsedPrice,
      avg_minutes: parsedMinutes
    });
    setSaving(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Could not save service.');
    }
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title={editingService ? 'Edit Service' : 'Add Haircut Service'}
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
            label={editingService ? 'Save Changes' : 'Save Service'}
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
          label="Service Name"
          placeholder="Classic Fade & Beard Trim"
          value={name}
          onChangeText={setName}
          editable={!saving}
          leftIcon="cut-outline"
        />

        <Input
          label="Price (INR)"
          placeholder="250"
          value={priceStr}
          onChangeText={setPriceStr}
          keyboardType="numeric"
          editable={!saving}
          leftIcon="cash-outline"
        />

        <Input
          label="Estimated Duration (5-180 mins)"
          placeholder="25"
          value={durationStr}
          onChangeText={setDurationStr}
          keyboardType="numeric"
          editable={!saving}
          leftIcon="time-outline"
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
