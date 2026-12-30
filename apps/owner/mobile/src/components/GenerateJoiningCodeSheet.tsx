import React, { useEffect, useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatShopJoinCode, StaffJoinCodeRole } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  Input,
  ModalSheet,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import { generateOwnerJoinCode } from '../services/ownerOperationsService';
import { formatSwitchCodeDateTime } from './SwitchCodesList';

const ROLE_OPTIONS: { value: StaffJoinCodeRole; label: string }[] = [
  { value: 'barber', label: 'Stylist' },
  { value: 'senior_barber', label: 'Senior Stylist' },
  { value: 'manager', label: 'Manager' }
];

const VALIDITY_OPTIONS: { minutes: number; label: string }[] = [
  { minutes: 60, label: '1 hour' },
  { minutes: 1440, label: '24 hours' },
  { minutes: 10080, label: '7 days' }
];

interface GenerateJoiningCodeSheetProps {
  visible: boolean;
  shopId: string;
  shopName: string;
  onClose: () => void;
  onGenerated?: () => void;
}

export function GenerateJoiningCodeSheet({
  visible,
  shopId,
  shopName,
  onClose,
  onGenerated
}: GenerateJoiningCodeSheetProps) {
  const theme = useTheme();
  const [label, setLabel] = useState('');
  const [role, setRole] = useState<StaffJoinCodeRole>('barber');
  const [validMinutes, setValidMinutes] = useState<number>(1440);
  const [roleDropdownOpen, setRoleDropdownOpen] = useState(false);
  const [validityDropdownOpen, setValidityDropdownOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedJustNow, setCopiedJustNow] = useState(false);

  const [generated, setGenerated] = useState<{
    code: string;
    expiresAt: string;
    label: string | null;
    roleLabel: string;
    validityLabel: string;
  } | null>(null);

  useEffect(() => {
    if (visible) {
      setLabel('');
      setRole('barber');
      setValidMinutes(1440);
      setRoleDropdownOpen(false);
      setValidityDropdownOpen(false);
      setErrorMsg(null);
      setCopiedJustNow(false);
      setGenerated(null);
    }
  }, [visible]);

  const selectedRoleLabel = ROLE_OPTIONS.find(r => r.value === role)?.label || 'Stylist';
  const selectedValidityLabel =
    VALIDITY_OPTIONS.find(v => v.minutes === validMinutes)?.label || '24 hours';

  const handleGenerate = async () => {
    if (generating) return;
    setGenerating(true);
    setErrorMsg(null);
    setCopiedJustNow(false);
    setRoleDropdownOpen(false);
    setValidityDropdownOpen(false);

    const res = await generateOwnerJoinCode({
      shopId,
      validMinutes,
      label: label.trim() || null,
      staffRole: role
    });

    if (!res.success || !res.code || !res.expires_at) {
      setErrorMsg(res.message || 'Could not generate joining code. Please try again.');
      setGenerating(false);
      return;
    }

    setGenerated({
      code: res.code,
      expiresAt: res.expires_at,
      label: res.label ?? null,
      roleLabel: selectedRoleLabel,
      validityLabel: selectedValidityLabel
    });
    setGenerating(false);
    onGenerated?.();
  };

  const handleCopyCode = async () => {
    if (!generated) return;
    await Clipboard.setStringAsync(formatShopJoinCode(generated.code));
    setCopiedJustNow(true);
    setTimeout(() => setCopiedJustNow(false), 2000);
  };

  const handleShareCode = async () => {
    if (!generated) return;
    const formatted = formatShopJoinCode(generated.code);
    const expiryDisplay = formatSwitchCodeDateTime(generated.expiresAt);
    try {
      await Share.share({
        message: [
          `You have been invited to join ${shopName} on Trimmly.`,
          '',
          'Open the Trimmly Staff App and enter your joining code to join the salon.',
          '',
          `Code: ${formatted}`,
          `Role: ${generated.roleLabel}`,
          `Valid until: ${expiryDisplay}`
        ].join('\n')
      });
    } catch {
      trimlyAlert('Share Failed', 'Could not open share dialog.');
    }
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title={generated ? 'Joining Code Created' : 'Generate Joining Code'}
      subtitle={
        generated
          ? 'Share this one-time code with your staff member.'
          : 'Share this one-time code with a staff member to join your salon.'
      }
    >
      {generated ? (
        <View style={styles.successGap}>
          <Card
            style={[
              styles.codeCard,
              {
                backgroundColor: theme.colors.ink,
                borderColor: theme.colors.accent
              }
            ]}
          >
            <AppText variant="title" color="accent" weight="800" align="center" selectable>
              {formatShopJoinCode(generated.code)}
            </AppText>
            {generated.label ? (
              <AppText variant="caption" color="onInk" align="center">
                For: {generated.label}
              </AppText>
            ) : null}
          </Card>

          <View style={[styles.metaBox, { borderColor: theme.colors.border }]}>
            <View style={styles.metaRow}>
              <AppText variant="caption" color="secondary">
                Salon
              </AppText>
              <AppText variant="body" weight="700">
                {shopName}
              </AppText>
            </View>
            <View style={styles.metaRow}>
              <AppText variant="caption" color="secondary">
                Role
              </AppText>
              <AppText variant="body" weight="700">
                {generated.roleLabel}
              </AppText>
            </View>
            <View style={styles.metaRow}>
              <AppText variant="caption" color="secondary">
                Valid for
              </AppText>
              <AppText variant="body" weight="700">
                {generated.validityLabel}
              </AppText>
            </View>
          </View>

          <View style={styles.actionPair}>
            <Button
              label={copiedJustNow ? 'Copied' : 'Copy Code'}
              variant="accent"
              icon={copiedJustNow ? 'checkmark' : 'copy-outline'}
              onPress={() => void handleCopyCode()}
              style={styles.flexBtn}
            />
            <Button
              label="Share Code"
              variant="outline"
              icon="share-social-outline"
              onPress={() => void handleShareCode()}
              style={styles.flexBtn}
            />
          </View>

          <Button label="Done" variant="primary" fullWidth onPress={onClose} />
        </View>
      ) : (
        <View style={styles.formGap}>
          {errorMsg ? <ErrorBanner message={errorMsg} /> : null}

          <Input
            label="Staff name or label (Optional)"
            placeholder="Enter staff name"
            value={label}
            onChangeText={setLabel}
            editable={!generating}
          />

          {/* Staff Role Dropdown */}
          <View>
            <AppText variant="caption" weight="700" color="secondary" style={styles.fieldLabel}>
              Staff role
            </AppText>
            <Pressable
              onPress={() => {
                setValidityDropdownOpen(false);
                setRoleDropdownOpen(prev => !prev);
              }}
              disabled={generating}
              style={[
                styles.dropdownTrigger,
                {
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surfaceMuted,
                  borderRadius: theme.radius.md
                }
              ]}
            >
              <AppText variant="body" weight="600" style={styles.flexText}>
                {selectedRoleLabel}
              </AppText>
              <Ionicons
                name={roleDropdownOpen ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={theme.colors.textSecondary}
              />
            </Pressable>
            {roleDropdownOpen ? (
              <View
                style={[
                  styles.dropdownMenu,
                  {
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.surface,
                    borderRadius: theme.radius.md
                  }
                ]}
              >
                {ROLE_OPTIONS.map(opt => (
                  <Pressable
                    key={opt.value}
                    onPress={() => {
                      setRole(opt.value);
                      setRoleDropdownOpen(false);
                    }}
                    style={[
                      styles.dropdownOption,
                      { borderBottomColor: theme.colors.borderSubtle }
                    ]}
                  >
                    <AppText variant="body" weight={role === opt.value ? '700' : '500'}>
                      {opt.label}
                    </AppText>
                    {role === opt.value ? (
                      <Ionicons name="checkmark" size={18} color={theme.colors.ink} />
                    ) : null}
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>

          {/* Validity Dropdown */}
          <View>
            <AppText variant="caption" weight="700" color="secondary" style={styles.fieldLabel}>
              Validity
            </AppText>
            <Pressable
              onPress={() => {
                setRoleDropdownOpen(false);
                setValidityDropdownOpen(prev => !prev);
              }}
              disabled={generating}
              style={[
                styles.dropdownTrigger,
                {
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surfaceMuted,
                  borderRadius: theme.radius.md
                }
              ]}
            >
              <AppText variant="body" weight="600" style={styles.flexText}>
                {selectedValidityLabel}
              </AppText>
              <Ionicons
                name={validityDropdownOpen ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={theme.colors.textSecondary}
              />
            </Pressable>
            {validityDropdownOpen ? (
              <View
                style={[
                  styles.dropdownMenu,
                  {
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.surface,
                    borderRadius: theme.radius.md
                  }
                ]}
              >
                {VALIDITY_OPTIONS.map(opt => (
                  <Pressable
                    key={opt.minutes}
                    onPress={() => {
                      setValidMinutes(opt.minutes);
                      setValidityDropdownOpen(false);
                    }}
                    style={[
                      styles.dropdownOption,
                      { borderBottomColor: theme.colors.borderSubtle }
                    ]}
                  >
                    <AppText variant="body" weight={validMinutes === opt.minutes ? '700' : '500'}>
                      {opt.label}
                    </AppText>
                    {validMinutes === opt.minutes ? (
                      <Ionicons name="checkmark" size={18} color={theme.colors.ink} />
                    ) : null}
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>

          <Button
            label="Generate Code"
            variant="primary"
            icon="key-outline"
            fullWidth
            loading={generating}
            disabled={generating}
            onPress={() => void handleGenerate()}
          />
        </View>
      )}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  formGap: {
    gap: 14
  },
  fieldLabel: {
    marginBottom: 6
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
    minHeight: 48
  },
  flexText: {
    flex: 1
  },
  dropdownMenu: {
    borderWidth: 1,
    marginTop: 6,
    overflow: 'hidden'
  },
  dropdownOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  successGap: {
    gap: 14
  },
  codeCard: {
    borderWidth: 1.5,
    paddingVertical: 18,
    gap: 4
  },
  metaBox: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 6
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  actionPair: {
    flexDirection: 'row',
    gap: 10
  },
  flexBtn: {
    flex: 1
  }
});
