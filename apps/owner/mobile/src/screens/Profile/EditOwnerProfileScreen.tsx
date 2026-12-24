import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Profile } from '@quickcut/shared';
import {
  AppText,
  Avatar,
  Button,
  Card,
  ErrorBanner,
  Input,
  Screen,
  SectionCard,
  useTabBarHeight,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';

interface EditOwnerProfileScreenProps {
  ownerId?: string;
  ownerEmail: string;
  ownerName: string;
  ownerProfile: Profile | null;
  onBack: () => void;
  onSave: (updates: {
    full_name: string;
    phone: string | null;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export function EditOwnerProfileScreen({
  ownerId,
  ownerEmail,
  ownerName,
  ownerProfile,
  onBack,
  onSave
}: EditOwnerProfileScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const initialName = ownerProfile?.full_name?.trim() || ownerName || '';
  const initialPhone = ownerProfile?.phone || '';

  const [nameInput, setNameInput] = useState(initialName);
  const [phoneInput, setPhoneInput] = useState(initialPhone);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setNameInput(initialName);
    setPhoneInput(initialPhone);
  }, [initialName, initialPhone]);

  const hasUnsavedChanges =
    nameInput.trim() !== initialName.trim() || phoneInput.trim() !== initialPhone.trim();

  const handleBackPress = () => {
    if (saving) return;
    if (hasUnsavedChanges) {
      trimlyAlert('Discard changes?', 'You have unsaved profile changes. Discard them?', [
        { text: 'Keep Editing', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: onBack }
      ]);
      return;
    }
    onBack();
  };

  const handleSave = async () => {
    if (saving) return;
    const trimmedName = nameInput.trim();
    if (trimmedName.length < 2) {
      setErrorMsg('Full name must be at least 2 characters.');
      setSuccessMsg(null);
      return;
    }

    const trimmedPhone = phoneInput.trim();
    if (trimmedPhone && !/^[+\d\s()-]{7,18}$/.test(trimmedPhone)) {
      setErrorMsg('Please enter a valid phone number.');
      setSuccessMsg(null);
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    const res = await onSave({
      full_name: trimmedName,
      phone: trimmedPhone || null
    });
    setSaving(false);

    if (res.ok) {
      setSuccessMsg('Personal details updated.');
    } else {
      setErrorMsg(res.error || 'Could not update personal details.');
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Screen
        scroll
        bottomPadding={tabBarHeight + Math.max(insets.bottom, 12) + 20}
        edges={['left', 'right']}
      >
        <View style={styles.topHeader}>
          <Pressable onPress={handleBackPress} hitSlop={8} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
          </Pressable>
          <AppText variant="heading" weight="800" style={styles.headerTitle}>
            Edit Profile
          </AppText>
        </View>

        <View style={styles.avatarWrap}>
          <Avatar name={nameInput.trim() || ownerEmail} size="lg" variant="ink" />
        </View>

        {errorMsg ? (
          <View style={styles.sectionGap}>
            <ErrorBanner message={errorMsg} />
          </View>
        ) : null}

        {successMsg ? (
          <Card
            padding={theme.spacing.sm}
            style={[
              styles.sectionGap,
              {
                backgroundColor: theme.colors.status.success.bg,
                borderColor: theme.colors.status.success.border
              }
            ]}
          >
            <AppText variant="caption" color="success" weight="700">
              {successMsg}
            </AppText>
          </Card>
        ) : null}

        <SectionCard title="Owner Details">
          <View style={styles.formGap}>
            <Input
              label="Full name"
              value={nameInput}
              onChangeText={setNameInput}
              placeholder="Your full name"
              editable={!saving}
              leftIcon="person-outline"
            />

            <Input
              label="Phone number"
              value={phoneInput}
              onChangeText={setPhoneInput}
              placeholder="+91 98765 43210"
              keyboardType="phone-pad"
              editable={!saving}
              leftIcon="call-outline"
            />

            <View>
              <AppText variant="caption" weight="700" color="secondary" style={styles.fieldLabel}>
                Email address
              </AppText>
              <View
                style={[
                  styles.lockedField,
                  {
                    backgroundColor: theme.colors.surfaceMuted,
                    borderColor: theme.colors.border,
                    borderRadius: theme.radius.md
                  }
                ]}
              >
                <Ionicons name="mail-outline" size={18} color={theme.colors.textMuted} />
                <AppText variant="body" color="secondary" style={styles.flex} numberOfLines={1}>
                  {ownerEmail}
                </AppText>
                <Ionicons name="lock-closed-outline" size={16} color={theme.colors.textMuted} />
              </View>
            </View>

            {ownerId ? (
              <View style={styles.ownerIdRow}>
                <AppText variant="caption" color="secondary">
                  Owner ID
                </AppText>
                <AppText variant="caption" weight="700" selectable>
                  {ownerId.slice(0, 8).toUpperCase()}
                </AppText>
              </View>
            ) : null}
          </View>
        </SectionCard>

        <View style={styles.saveWrap}>
          <Button
            label="Save Changes"
            variant="primary"
            fullWidth
            loading={saving}
            disabled={saving}
            onPress={() => void handleSave()}
          />
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -8
  },
  headerTitle: {
    flex: 1
  },
  avatarWrap: {
    alignItems: 'center',
    marginBottom: 16
  },
  sectionGap: {
    marginBottom: 12
  },
  formGap: {
    gap: 12
  },
  fieldLabel: {
    marginBottom: 6
  },
  lockedField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    minHeight: 48
  },
  ownerIdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4
  },
  saveWrap: {
    marginTop: 16
  }
});
