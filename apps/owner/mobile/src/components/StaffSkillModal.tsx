import React, { useEffect, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Barber, Service, StaffService } from '@quickcut/shared';
import { AppText, Button, Chip, Input, ModalSheet, useTheme } from '@quickcut/ui';

export interface StaffSkillModalProps {
  visible: boolean;
  barber: Barber | null;
  services: Service[];
  existingSkills: StaffService[];
  onClose: () => void;
  onSave: (
    barber: Barber,
    payload: {
      gender: 'male' | 'female' | 'non_binary' | 'prefer_not_to_say' | null;
      specialization: string | null;
      serviceIds: string[];
    }
  ) => Promise<{ ok: boolean; error?: string }>;
}

const GENDER_CHOICES: {
  key: 'unspecified' | 'male' | 'female' | 'non_binary' | 'prefer_not_to_say';
  label: string;
}[] = [
  { key: 'unspecified', label: 'Unspecified' },
  { key: 'male', label: 'Male Stylist' },
  { key: 'female', label: 'Female Stylist' },
  { key: 'non_binary', label: 'Non-binary' },
  { key: 'prefer_not_to_say', label: 'Prefer not to say' }
];

export function StaffSkillModal({
  visible,
  barber,
  services,
  existingSkills,
  onClose,
  onSave
}: StaffSkillModalProps) {
  const theme = useTheme();
  const [gender, setGender] = useState<
    'unspecified' | 'male' | 'female' | 'non_binary' | 'prefer_not_to_say'
  >('unspecified');
  const [specialization, setSpecialization] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !barber) return;
    setGender(barber.gender ?? 'unspecified');
    setSpecialization(barber.specialization || '');
    const assigned = existingSkills
      .filter(s => s.barber_id === barber.id && s.is_active)
      .map(s => s.service_id);
    setSelectedIds(assigned);
    setErrorMsg(null);
  }, [visible, barber, existingSkills]);

  const toggleService = (serviceId: string) => {
    setSelectedIds(prev =>
      prev.includes(serviceId) ? prev.filter(id => id !== serviceId) : [...prev, serviceId]
    );
  };

  const handleSave = async () => {
    if (!barber) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await onSave(barber, {
        gender: gender === 'unspecified' ? null : gender,
        specialization: specialization.trim() || null,
        serviceIds: selectedIds
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not update stylist profile.');
      } else {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const activeServices = services.filter(s => s.is_active !== false);

  return (
    <ModalSheet
      visible={visible && !!barber}
      onClose={onClose}
      title={barber ? `${barber.name} · Skills & Profile` : 'Stylist Skills'}
      subtitle="Assign services this stylist can perform and voluntary profile preferences."
      footer={
        <View style={styles.footerRow}>
          <Button label="Cancel" variant="outline" onPress={onClose} style={styles.footerBtn} />
          <Button
            label={saving ? 'Saving...' : 'Save Changes'}
            variant="accent"
            loading={saving}
            onPress={() => void handleSave()}
            style={styles.footerBtn}
          />
        </View>
      }
    >
      {errorMsg ? (
        <AppText variant="caption" color="danger" weight="700" style={styles.errorText}>
          {errorMsg}
        </AppText>
      ) : null}

      <AppText variant="micro" color="muted" weight="700" style={styles.label}>
        VOLUNTARY STYLIST GENDER
      </AppText>
      <View style={styles.chipRow}>
        {GENDER_CHOICES.map(choice => (
          <Chip
            key={choice.key}
            label={choice.label}
            selected={gender === choice.key}
            onPress={() => setGender(choice.key)}
          />
        ))}
      </View>

      <Input
        label="Specialization Note (Optional)"
        placeholder="e.g. Bridal Makeup, Fade Specialist, Hair Coloring"
        value={specialization}
        onChangeText={setSpecialization}
      />

      <AppText variant="micro" color="muted" weight="700" style={styles.label}>
        QUALIFIED SERVICES ({selectedIds.length} SELECTED)
      </AppText>
      {activeServices.length === 0 ? (
        <AppText variant="caption" color="muted">
          Add services in the Services tab to assign stylist skills.
        </AppText>
      ) : (
        <View style={styles.svcList}>
          {activeServices.map(svc => {
            const checked = selectedIds.includes(svc.id);
            return (
              <TouchableOpacity
                key={svc.id}
                onPress={() => toggleService(svc.id)}
                activeOpacity={0.8}
                style={[
                  styles.svcRow,
                  {
                    borderColor: checked ? theme.colors.accent : theme.colors.border,
                    backgroundColor: checked ? theme.colors.accentSoft : theme.colors.surface,
                    borderRadius: theme.radius.md
                  }
                ]}
              >
                <View style={styles.svcInfo}>
                  <AppText variant="body" weight="700" numberOfLines={1}>
                    {svc.name}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    ₹{svc.price} · {svc.avg_minutes} min ·{' '}
                    {(svc.service_audience || 'all').toUpperCase()}
                  </AppText>
                </View>
                <Ionicons
                  name={checked ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={checked ? theme.colors.ink : theme.colors.textMuted}
                />
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  errorText: {
    marginBottom: 10
  },
  label: {
    marginBottom: 6,
    letterSpacing: 0.4
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14
  },
  svcList: {
    gap: 8
  },
  svcRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  svcInfo: {
    flex: 1,
    gap: 2
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10
  },
  footerBtn: {
    flex: 1
  }
});
