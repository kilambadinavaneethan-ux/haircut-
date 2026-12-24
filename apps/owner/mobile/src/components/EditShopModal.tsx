import React, { useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { SALON_FACILITY_DEFS, type SalonType, Shop } from '@quickcut/shared';
import { AppText, Button, Chip, ErrorBanner, Input, ModalSheet } from '@quickcut/ui';
import { fetchOwnerShopFacilities } from '../services/ownerShopService';
import { validateAndFormatTimeHHMMSS } from '../utils/stats';
import { SalonLogoManager } from './SalonLogoManager';
import { SalonTypeSelector } from './SalonTypeSelector';
import { ShopHoursPicker } from './ShopHoursPicker';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export interface EditShopModalProps {
  visible: boolean;
  shop: Shop | null;
  onClose: () => void;
  onLogoUpdated?: () => void;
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
    salon_type?: SalonType | null;
    supports_live_queue?: boolean;
    supports_appointments?: boolean;
    supports_walkins?: boolean;
    private_room_available?: boolean;
    facilities?: Record<string, boolean>;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export function EditShopModal({
  visible,
  shop,
  onClose,
  onLogoUpdated,
  onSave
}: EditShopModalProps) {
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
  const [salonType, setSalonType] = useState<SalonType | null>(null);
  const [supportsLiveQueue, setSupportsLiveQueue] = useState(true);
  const [supportsAppointments, setSupportsAppointments] = useState(true);
  const [supportsWalkins, setSupportsWalkins] = useState(true);
  const [privateRoomAvailable, setPrivateRoomAvailable] = useState(false);
  const [facilities, setFacilities] = useState<Record<string, boolean>>({});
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
      setSalonType((shop.salon_type as SalonType | null | undefined) ?? null);
      setSupportsLiveQueue(shop.supports_live_queue ?? true);
      setSupportsAppointments(shop.supports_appointments ?? true);
      setSupportsWalkins(shop.supports_walkins ?? true);
      setPrivateRoomAvailable(Boolean(shop.private_room_available));
      setFacilities({});
      setErrorMsg(null);
      setSaving(false);

      void fetchOwnerShopFacilities(shop.id).then(loaded => {
        if (!loaded) return;
        const map: Record<string, boolean> = {};
        for (const def of SALON_FACILITY_DEFS) {
          map[def.key] = Boolean(loaded[def.key]);
        }
        setFacilities(map);
      });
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
      weekly_holidays: weeklyHolidays,
      salon_type: salonType,
      supports_live_queue: supportsLiveQueue,
      supports_appointments: supportsAppointments,
      supports_walkins: supportsWalkins,
      private_room_available: privateRoomAvailable,
      facilities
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

        {shop ? (
          <SalonLogoManager
            shopId={shop.id}
            salonName={name || shop.name}
            logoUrl={shop.logo_url}
            logoPath={shop.logo_path}
            pendingLogoPath={shop.pending_logo_path}
            logoStatus={shop.logo_status}
            logoSizeBytes={shop.logo_size_bytes}
            rejectionReason={shop.logo_rejection_reason}
            coverPhotoUrl={shop.cover_photo_url}
            coverPhotoPath={shop.cover_photo_path}
            pendingCoverPhotoPath={shop.pending_cover_photo_path}
            coverPhotoStatus={shop.cover_photo_status}
            coverPhotoSizeBytes={shop.cover_photo_size_bytes}
            coverRejectionReason={shop.cover_photo_rejection_reason}
            onLogoUpdated={onLogoUpdated}
          />
        ) : null}

        <Input
          label="Shop Name *"
          placeholder="Shop name"
          value={name}
          onChangeText={setName}
          editable={!saving}
          leftIcon="storefront-outline"
        />

        <SalonTypeSelector
          value={salonType}
          onChange={setSalonType}
          disabled={saving}
          title={
            shop?.salon_type_confirmed
              ? 'Salon Type (changes to an active salon require admin approval)'
              : 'Select Your Salon Type *'
          }
        />

        <View style={styles.switchRow}>
          <AppText variant="body" weight="600" style={styles.flexOne}>
            Accept Live Queue Bookings
          </AppText>
          <Switch
            value={supportsLiveQueue}
            onValueChange={setSupportsLiveQueue}
            disabled={saving}
          />
        </View>

        <View style={styles.switchRow}>
          <AppText variant="body" weight="600" style={styles.flexOne}>
            Accept Advance Appointments
          </AppText>
          <Switch
            value={supportsAppointments}
            onValueChange={setSupportsAppointments}
            disabled={saving}
          />
        </View>

        <View style={styles.switchRow}>
          <AppText variant="body" weight="600" style={styles.flexOne}>
            Private / Bridal Room Available
          </AppText>
          <Switch
            value={privateRoomAvailable}
            onValueChange={setPrivateRoomAvailable}
            disabled={saving}
          />
        </View>

        <View style={styles.weekdaySection}>
          <AppText variant="caption" weight="700" color="secondary">
            Salon Facilities (shown to customers)
          </AppText>
          <View style={styles.weekdayWrap}>
            {SALON_FACILITY_DEFS.map(def => (
              <Chip
                key={def.key}
                label={def.label}
                selected={Boolean(facilities[def.key])}
                disabled={saving}
                onPress={() =>
                  setFacilities(prev => ({
                    ...prev,
                    [def.key]: !prev[def.key]
                  }))
                }
              />
            ))}
          </View>
        </View>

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
    flexWrap: 'wrap',
    gap: 10
  },
  footerBtn: { flexGrow: 1, flexShrink: 1, flexBasis: 154, minWidth: 0 },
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
