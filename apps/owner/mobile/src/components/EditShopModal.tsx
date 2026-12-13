import React, { useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { Shop } from '@quickcut/shared';
import { AppText, Button, Chip, ErrorBanner, Input, ModalSheet } from '@quickcut/ui';
import { validateAndFormatTimeHHMMSS } from '../utils/stats';
import { ShopHoursPicker } from './ShopHoursPicker';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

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
    city?: string | null;
    district?: string | null;
    queue_capacity?: number | null;
    emergency_closed?: boolean;
    offer_label?: string | null;
    weekly_holidays?: number[];
  }) => Promise<{ ok: boolean; error?: string }>;
}

export function EditShopModal({ visible, shop, onClose, onSave }: EditShopModalProps) {
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [queueCapacity, setQueueCapacity] = useState('');
  const [offerLabel, setOfferLabel] = useState('');
  const [emergencyClosed, setEmergencyClosed] = useState(false);
  const [weeklyHolidays, setWeeklyHolidays] = useState<number[]>([]);
  const [openingTime, setOpeningTime] = useState('09:00:00');
  const [closingTime, setClosingTime] = useState('21:00:00');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible && shop) {
      setName(shop.name || '');
      setAddress(shop.address || '');
      setPhone(shop.phone || '');
      setCity(shop.city || '');
      setDistrict(shop.district || '');
      setQueueCapacity(shop.queue_capacity != null ? String(shop.queue_capacity) : '');
      setOfferLabel(shop.offer_label || '');
      setEmergencyClosed(Boolean(shop.emergency_closed));
      setWeeklyHolidays(shop.weekly_holidays || []);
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

    const parsedCap = queueCapacity.trim() ? Number(queueCapacity.trim()) : null;
    if (parsedCap !== null && (!Number.isInteger(parsedCap) || parsedCap <= 0)) {
      setErrorMsg('Queue capacity must be a positive whole number.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    const res = await onSave({
      name: name.trim(),
      address: address.trim(),
      phone: phone.trim() || null,
      opening_time: formattedOpen,
      closing_time: formattedClose,
      city: city.trim() || null,
      district: district.trim() || null,
      queue_capacity: parsedCap,
      emergency_closed: emergencyClosed,
      offer_label: offerLabel.trim() || null,
      weekly_holidays: weeklyHolidays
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

        <Input
          label="City (optional)"
          placeholder="e.g. Chennai"
          value={city}
          onChangeText={setCity}
          editable={!saving}
        />

        <Input
          label="District (optional)"
          placeholder="e.g. Chennai"
          value={district}
          onChangeText={setDistrict}
          editable={!saving}
        />

        <Input
          label="Max Queue Capacity (optional)"
          placeholder="Blank for unlimited"
          value={queueCapacity}
          onChangeText={setQueueCapacity}
          keyboardType="number-pad"
          editable={!saving}
        />

        <Input
          label="Special Offer Label (optional)"
          placeholder="e.g. ₹20 off morning cuts"
          value={offerLabel}
          onChangeText={setOfferLabel}
          maxLength={50}
          editable={!saving}
        />

        <View style={styles.switchRow}>
          <AppText variant="body" weight="600" style={styles.flexOne}>
            Emergency Closure (block bookings)
          </AppText>
          <Switch value={emergencyClosed} onValueChange={setEmergencyClosed} disabled={saving} />
        </View>

        <View style={styles.weekdaySection}>
          <AppText variant="caption" weight="700" color="secondary">
            Weekly Closed Days
          </AppText>
          <View style={styles.weekdayWrap}>
            {WEEKDAYS.map((label, idx) => (
              <Chip
                key={label}
                label={label}
                selected={weeklyHolidays.includes(idx)}
                disabled={saving}
                onPress={() =>
                  setWeeklyHolidays(prev =>
                    prev.includes(idx)
                      ? prev.filter(d => d !== idx)
                      : [...prev, idx].sort((a, b) => a - b)
                  )
                }
              />
            ))}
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
  footerRow: {
    flexDirection: 'row',
    gap: 10
  },
  footerBtn: {
    flex: 1
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 4
  },
  flexOne: {
    flex: 1
  },
  weekdaySection: {
    gap: 8
  },
  weekdayWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  }
});
