import React, { useState } from 'react';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';
import type { MyProfessionalProfileState, WorkerAvailabilityStatus } from '@quickcut/shared';
import { AppText, FilterChips, ModalSheet, useTheme, trimlyAlert } from '@quickcut/ui';
import { updateMyPrivacySettings } from '../services/staffProfessionalService';

interface StaffPrivacySettingsSheetProps {
  visible: boolean;
  profile: MyProfessionalProfileState | null;
  onClose: () => void;
  onUpdated: (next: MyProfessionalProfileState) => void;
}

export function StaffPrivacySettingsSheet({
  visible,
  profile,
  onClose,
  onUpdated
}: StaffPrivacySettingsSheetProps) {
  const theme = useTheme();
  const [savingKey, setSavingKey] = useState<string | null>(null);

  if (!profile) {
    return (
      <ModalSheet visible={visible} onClose={onClose} title="Privacy Settings">
        <AppText variant="caption" color="secondary">
          Your professional profile is loading. Please try again shortly.
        </AppText>
      </ModalSheet>
    );
  }

  const updateField = async (key: string, patch: Parameters<typeof updateMyPrivacySettings>[0]) => {
    setSavingKey(key);
    const res = await updateMyPrivacySettings(patch);
    setSavingKey(null);
    if (!res.success || !res.profile) {
      trimlyAlert('Update Failed', res.message || 'Could not update privacy settings.');
      return;
    }
    onUpdated(res.profile);
  };

  const renderToggle = (
    key: string,
    title: string,
    subtitle: string,
    value: boolean,
    onToggle: (next: boolean) => void
  ) => (
    <View style={[styles.row, { borderBottomColor: theme.colors.borderSubtle }]}>
      <View style={styles.textCol}>
        <AppText variant="body" weight="600">
          {title}
        </AppText>
        <AppText variant="caption" color="secondary">
          {subtitle}
        </AppText>
      </View>
      <Switch
        value={value}
        disabled={savingKey !== null}
        onValueChange={next => onToggle(next)}
        trackColor={{ false: theme.colors.borderStrong, true: theme.colors.ink }}
        thumbColor={theme.colors.surface}
      />
    </View>
  );

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Privacy Settings"
      subtitle={`Worker ID: ${profile.professional_code}`}
    >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {renderToggle(
          'discover',
          'Worker ID Discoverability',
          'Allow salon owners to find my professional profile using my Worker ID.',
          profile.is_discoverable,
          next => void updateField('discover', { is_discoverable: next })
        )}
        {renderToggle(
          'photo',
          'Profile Photograph',
          'Show my profile photo in search previews.',
          profile.show_photo,
          next => void updateField('photo', { show_photo: next })
        )}
        {renderToggle(
          'skills',
          'Skills & Specializations',
          'Show verified completed service counts and tags.',
          profile.show_skills,
          next => void updateField('skills', { show_skills: next })
        )}
        {renderToggle(
          'perf',
          'Performance Summary',
          'Show score, ratings, and anonymized customer reviews.',
          profile.show_performance_summary,
          next => void updateField('perf', { show_performance_summary: next })
        )}
        {renderToggle(
          'hist',
          'Employment History',
          'When off, owners must request your approval to view previous salons.',
          profile.show_employment_history,
          next => void updateField('hist', { show_employment_history: next })
        )}

        <View style={styles.availabilityBlock}>
          <AppText variant="body" weight="700">
            Availability for Opportunities
          </AppText>
          <FilterChips
            scrollable
            options={[
              { key: 'open_to_work', label: 'Open to work' },
              { key: 'open_to_offers', label: 'Open to offers' },
              { key: 'not_looking', label: 'Not looking' }
            ]}
            value={profile.availability_status}
            onChange={v =>
              void updateField('avail', {
                availability_status: v as WorkerAvailabilityStatus
              })
            }
          />
        </View>

        <AppText variant="micro" color="muted">
          Phone number, email, salary, bank details, home address, and customer information are
          never shared with prospective owners.
        </AppText>
      </ScrollView>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: 4, paddingBottom: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  textCol: { flex: 1, gap: 2 },
  availabilityBlock: { gap: 8, paddingVertical: 14 }
});
