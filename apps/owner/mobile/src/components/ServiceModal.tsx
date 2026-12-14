import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import {
  SALON_SERVICE_TEMPLATES,
  type SalonType,
  Service,
  type ServiceAudience
} from '@quickcut/shared';
import { AppText, Button, Chip, ErrorBanner, FilterChips, Input, ModalSheet } from '@quickcut/ui';

export interface ServiceModalProps {
  visible: boolean;
  editingService: Service | null;
  salonType?: SalonType | string | null;
  onClose: () => void;
  onSave: (values: {
    name: string;
    price: number;
    avg_minutes: number;
    service_audience: ServiceAudience;
    supports_live_queue: boolean;
    supports_appointments: boolean;
    required_resource: string | null;
  }) => Promise<{ ok: boolean; error?: string }>;
}

const AUDIENCE_OPTIONS = [
  { key: 'all' as const, label: 'Common (All)' },
  { key: 'men' as const, label: 'Men' },
  { key: 'women' as const, label: 'Women' }
];

export function ServiceModal({
  visible,
  editingService,
  salonType,
  onClose,
  onSave
}: ServiceModalProps) {
  const [name, setName] = useState('');
  const [priceStr, setPriceStr] = useState('');
  const [durationStr, setDurationStr] = useState('30');
  const [audience, setAudience] = useState<ServiceAudience>('all');
  const [supportsLiveQueue, setSupportsLiveQueue] = useState(true);
  const [supportsAppointments, setSupportsAppointments] = useState(true);
  const [requiresPrivateRoom, setRequiresPrivateRoom] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const defaultAudience: ServiceAudience =
    salonType === 'men' ? 'men' : salonType === 'women' ? 'women' : 'all';

  useEffect(() => {
    if (visible) {
      setName(editingService?.name || '');
      setPriceStr(editingService ? String(editingService.price) : '');
      setDurationStr(editingService ? String(editingService.avg_minutes) : '30');
      setAudience((editingService?.service_audience as ServiceAudience) ?? defaultAudience);
      setSupportsLiveQueue(editingService?.supports_live_queue ?? true);
      setSupportsAppointments(editingService?.supports_appointments ?? true);
      setRequiresPrivateRoom(
        editingService?.required_resource === 'private_room' ||
          editingService?.required_resource === 'bridal_room'
      );
      setErrorMsg(null);
      setSaving(false);
    }
  }, [editingService, visible, defaultAudience]);

  const templates = useMemo(() => {
    if (salonType === 'men') {
      return SALON_SERVICE_TEMPLATES.filter(t => t.audience === 'men' || t.audience === 'all');
    }
    if (salonType === 'women') {
      return SALON_SERVICE_TEMPLATES.filter(t => t.audience === 'women' || t.audience === 'all');
    }
    return SALON_SERVICE_TEMPLATES;
  }, [salonType]);

  const handleSubmit = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg('Please enter a service name.');
      return;
    }

    const parsedPrice = Number(priceStr);
    if (
      !priceStr.trim() ||
      !Number.isFinite(parsedPrice) ||
      !/^\d+(?:\.\d{1,2})?$/.test(priceStr.trim())
    ) {
      setErrorMsg('Confirm and enter a real price (0 or positive with up to two decimals).');
      return;
    }

    const parsedMinutes = Number(durationStr);
    if (!Number.isInteger(parsedMinutes) || parsedMinutes < 5 || parsedMinutes > 360) {
      setErrorMsg('Duration must be between 5 and 360 minutes.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    const res = await onSave({
      name: trimmedName,
      price: parsedPrice,
      avg_minutes: parsedMinutes,
      service_audience: audience,
      supports_live_queue: supportsLiveQueue,
      supports_appointments: supportsAppointments,
      required_resource: requiresPrivateRoom ? 'private_room' : null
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
      title={editingService ? 'Edit Salon Service' : 'Add Salon Service'}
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

        {!editingService ? (
          <View style={styles.templateSection}>
            <AppText variant="caption" weight="700" color="secondary">
              Quick Templates (confirm your own price below)
            </AppText>
            <View style={styles.templateChips}>
              {templates.slice(0, 12).map(tpl => (
                <Chip
                  key={tpl.name}
                  label={tpl.name}
                  selected={name === tpl.name}
                  onPress={() => {
                    setName(tpl.name);
                    setDurationStr(String(tpl.recommendedMinutes));
                    setAudience(tpl.audience);
                    setSupportsLiveQueue(tpl.supportsLiveQueue);
                    setSupportsAppointments(tpl.supportsAppointments);
                    setRequiresPrivateRoom(
                      tpl.requiredResource === 'private_room' ||
                        tpl.requiredResource === 'bridal_room'
                    );
                  }}
                />
              ))}
            </View>
          </View>
        ) : null}

        <Input
          label="Service Name"
          placeholder="Haircut / Facial / Bridal Makeup"
          value={name}
          onChangeText={setName}
          editable={!saving}
          leftIcon="cut-outline"
        />

        <View style={styles.templateSection}>
          <AppText variant="caption" weight="700" color="secondary">
            Service Audience
          </AppText>
          <FilterChips options={AUDIENCE_OPTIONS} value={audience} onChange={setAudience} />
        </View>

        <Input
          label="Price (INR) *"
          placeholder="Confirm salon price (e.g. 200)"
          value={priceStr}
          onChangeText={setPriceStr}
          keyboardType="numeric"
          editable={!saving}
          leftIcon="cash-outline"
        />

        <Input
          label="Estimated Duration (5-360 mins)"
          placeholder="30"
          value={durationStr}
          onChangeText={setDurationStr}
          keyboardType="numeric"
          editable={!saving}
          leftIcon="time-outline"
        />

        <View style={styles.switchRow}>
          <AppText variant="caption" weight="600" style={styles.flexOne}>
            Available in Live Queue
          </AppText>
          <Switch
            value={supportsLiveQueue}
            onValueChange={setSupportsLiveQueue}
            disabled={saving}
          />
        </View>

        <View style={styles.switchRow}>
          <AppText variant="caption" weight="600" style={styles.flexOne}>
            Available for Advance Appointment
          </AppText>
          <Switch
            value={supportsAppointments}
            onValueChange={setSupportsAppointments}
            disabled={saving}
          />
        </View>

        <View style={styles.switchRow}>
          <AppText variant="caption" weight="600" style={styles.flexOne}>
            Requires Private / Bridal Room
          </AppText>
          <Switch
            value={requiresPrivateRoom}
            onValueChange={setRequiresPrivateRoom}
            disabled={saving}
          />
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
  templateSection: {
    gap: 6
  },
  templateChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  flexOne: {
    flex: 1
  }
});
