import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ownerTheme } from '../theme';
import { generateTemporaryPassword } from '../utils/stats';

export type ProvisionableStaffRole = 'barber' | 'senior_barber' | 'manager';

export interface IssuedStaffCredentials {
  name: string;
  email: string;
  password: string;
  role: string;
  shopName: string;
}

export interface StaffAccountModalProps {
  visible: boolean;
  shopName: string;
  onClose: () => void;
  onCreate: (values: {
    name: string;
    email: string;
    password: string;
    phone: string | null;
    role: ProvisionableStaffRole;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export function StaffAccountModal({
  visible,
  shopName,
  onClose,
  onCreate
}: StaffAccountModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState(() => generateTemporaryPassword(10));
  const [showPassword, setShowPassword] = useState(true);
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<ProvisionableStaffRole>('barber');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (visible) {
      setName('');
      setEmail('');
      setPassword(generateTemporaryPassword(10));
      setShowPassword(true);
      setPhone('');
      setRole('barber');
      setErrorMsg(null);
      setCreating(false);
    }
  }, [visible]);

  const handleSubmit = async () => {
    if (!name.trim()) {
      setErrorMsg('Please enter the barber staff full name.');
      return;
    }
    if (!email.trim()) {
      setErrorMsg('Please enter the staff login email.');
      return;
    }
    if (!password || password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }

    setCreating(true);
    setErrorMsg(null);
    const res = await onCreate({
      name: name.trim(),
      email: email.trim(),
      password,
      phone: phone.trim() || null,
      role
    });
    setCreating(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Failed to create staff account.');
    }
  };

  const handleDevAutofill = () => {
    const suffix = Math.floor(100 + Math.random() * 900);
    setName(`Barber Staff ${suffix}`);
    setEmail(`staff.barber${suffix}@quickcut.com`);
    setPassword(generateTemporaryPassword(10));
    setPhone('+91 97777 33333');
    setRole('barber');
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>Give Staff Account</Text>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Ionicons
                name="close"
                size={18}
                color={ownerTheme.textSecondary}
              />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.subtitle}>
              Create a login for &quot;{shopName}&quot;. They sign into the QuickCut Staff App with these credentials.
            </Text>

            {errorMsg ? (
              <View style={styles.errorBox}>
                <Ionicons
                  name="alert-circle-outline"
                  size={15}
                  color={ownerTheme.danger}
                />
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}

            <Text style={styles.label}>FULL NAME *</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Sam Wilson"
              placeholderTextColor={ownerTheme.textMuted}
              value={name}
              onChangeText={setName}
              editable={!creating}
            />

            <Text style={styles.label}>LOGIN EMAIL *</Text>
            <TextInput
              style={styles.input}
              placeholder="staff.sam@quickcut.com"
              placeholderTextColor={ownerTheme.textMuted}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              editable={!creating}
            />

            <View style={styles.passwordLabelRow}>
              <Text style={styles.label}>TEMPORARY PASSWORD *</Text>
              <TouchableOpacity
                onPress={() => setPassword(generateTemporaryPassword(10))}
                disabled={creating}
              >
                <Text style={styles.regenText}>Regenerate</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.passwordWrap}>
              <TextInput
                style={styles.passwordInput}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                editable={!creating}
              />
              <TouchableOpacity
                style={styles.eyeBtn}
                onPress={() => setShowPassword((prev) => !prev)}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={18}
                  color={ownerTheme.textSecondary}
                />
              </TouchableOpacity>
            </View>

            <Text style={styles.label}>PHONE (OPTIONAL)</Text>
            <TextInput
              style={styles.input}
              placeholder="+91 97777 33333"
              placeholderTextColor={ownerTheme.textMuted}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              editable={!creating}
            />

            <Text style={styles.label}>ROLE</Text>
            <View style={styles.roleRow}>
              {(
                [
                  { id: 'barber', label: 'Barber' },
                  { id: 'senior_barber', label: 'Senior' },
                  { id: 'manager', label: 'Manager' }
                ] as const
              ).map((r) => {
                const active = role === r.id;
                return (
                  <TouchableOpacity
                    key={r.id}
                    style={[styles.roleChip, active && styles.roleChipActive]}
                    onPress={() => setRole(r.id)}
                    disabled={creating}
                  >
                    <Text
                      style={[
                        styles.roleChipText,
                        active && styles.roleChipTextActive
                      ]}
                    >
                      {r.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {__DEV__ ? (
              <TouchableOpacity
                style={styles.devBtn}
                onPress={handleDevAutofill}
                disabled={creating}
              >
                <Text style={styles.devBtnText}>
                  Autofill Dev Staff Credentials
                </Text>
              </TouchableOpacity>
            ) : null}

            <View style={styles.btnRow}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={onClose}
                disabled={creating}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, creating && styles.btnDisabled]}
                onPress={handleSubmit}
                disabled={creating}
              >
                {creating ? (
                  <ActivityIndicator
                    size="small"
                    color={ownerTheme.accentText}
                  />
                ) : (
                  <Text style={styles.saveText}>Create Account</Text>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export interface StaffCredentialsReceiptModalProps {
  credentials: IssuedStaffCredentials | null;
  onClose: () => void;
}

export function StaffCredentialsReceiptModal({
  credentials,
  onClose
}: StaffCredentialsReceiptModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [credentials]);

  if (!credentials) return null;

  const receiptText = [
    `QuickCut Staff Login (${credentials.shopName})`,
    `Name: ${credentials.name}`,
    `Role: ${credentials.role}`,
    `Email: ${credentials.email}`,
    `Temporary Password: ${credentials.password}`,
    `Note: Ask them to change the password after first login.`
  ].join('\n');

  const handleCopy = async () => {
    await Clipboard.setStringAsync(receiptText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    try {
      await Share.share({ message: receiptText });
    } catch {
      Alert.alert('Share Failed', 'Could not open share dialog.');
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.receiptIconWrap}>
            <Ionicons
              name="checkmark-circle"
              size={34}
              color={ownerTheme.success}
            />
          </View>
          <Text style={styles.receiptTitle}>Staff Account Created</Text>
          <Text style={styles.receiptSubtitle}>
            Share these credentials with your barber for the QuickCut Staff App.
          </Text>

          <View style={styles.receiptBox}>
            <View style={styles.receiptRow}>
              <Text style={styles.receiptLabel}>BARBER NAME</Text>
              <Text style={styles.receiptValue}>{credentials.name}</Text>
            </View>
            <View style={styles.receiptRow}>
              <Text style={styles.receiptLabel}>LOGIN EMAIL</Text>
              <Text style={styles.receiptHighlight} selectable>
                {credentials.email}
              </Text>
            </View>
            <View style={styles.receiptRow}>
              <Text style={styles.receiptLabel}>TEMPORARY PASSWORD</Text>
              <Text style={styles.receiptHighlight} selectable>
                {credentials.password}
              </Text>
            </View>
            <View style={styles.receiptRow}>
              <Text style={styles.receiptLabel}>SHOP & ROLE</Text>
              <Text style={styles.receiptValue}>
                {credentials.shopName} • {credentials.role.toUpperCase()}
              </Text>
            </View>
          </View>

          <View style={styles.noteBox}>
            <Ionicons
              name="shield-checkmark-outline"
              size={16}
              color={ownerTheme.warning}
            />
            <Text style={styles.noteText}>
              Ask them to change the password after first login.
            </Text>
          </View>

          <View style={styles.receiptActionRow}>
            <TouchableOpacity
              style={styles.receiptCopyBtn}
              onPress={handleCopy}
              activeOpacity={0.85}
            >
              <Ionicons
                name={copied ? 'checkmark' : 'copy-outline'}
                size={15}
                color={ownerTheme.accentText}
              />
              <Text style={styles.receiptCopyText}>
                {copied ? 'Copied' : 'Copy'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.receiptShareBtn}
              onPress={handleShare}
              activeOpacity={0.85}
            >
              <Ionicons
                name="share-social-outline"
                size={15}
                color={ownerTheme.accent}
              />
              <Text style={styles.receiptShareText}>Share</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={styles.doneBtn} onPress={onClose}>
            <Text style={styles.doneBtnText}>Done</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'center',
    padding: 18
  },
  card: {
    maxHeight: '90%',
    backgroundColor: ownerTheme.surface,
    borderRadius: ownerTheme.radii.xl,
    borderWidth: 1,
    borderColor: ownerTheme.borderStrong,
    padding: 20
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: ownerTheme.textPrimary
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.surface2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  subtitle: {
    fontSize: 12,
    color: ownerTheme.textSecondary,
    lineHeight: 17,
    marginBottom: 14
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.dangerBg,
    borderWidth: 1,
    borderColor: ownerTheme.dangerBorder,
    marginBottom: 12
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: ownerTheme.danger
  },
  label: {
    fontSize: 10,
    fontWeight: '800',
    color: ownerTheme.textMuted,
    letterSpacing: 0.6,
    marginBottom: 6
  },
  input: {
    backgroundColor: ownerTheme.background,
    borderWidth: 1,
    borderColor: ownerTheme.borderStrong,
    borderRadius: ownerTheme.radii.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    color: ownerTheme.textPrimary,
    marginBottom: 12
  },
  passwordLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  regenText: {
    fontSize: 11,
    fontWeight: '700',
    color: ownerTheme.accent,
    marginBottom: 6
  },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ownerTheme.background,
    borderWidth: 1,
    borderColor: ownerTheme.borderStrong,
    borderRadius: ownerTheme.radii.md,
    marginBottom: 12
  },
  passwordInput: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    color: ownerTheme.textPrimary
  },
  eyeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  roleRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12
  },
  roleChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.background,
    borderWidth: 1,
    borderColor: ownerTheme.border,
    alignItems: 'center'
  },
  roleChipActive: {
    backgroundColor: ownerTheme.accentSoft,
    borderColor: ownerTheme.accent
  },
  roleChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.textSecondary
  },
  roleChipTextActive: {
    color: ownerTheme.accent
  },
  devBtn: {
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.background,
    borderWidth: 1,
    borderColor: ownerTheme.borderStrong,
    marginBottom: 10
  },
  devBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.accent
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4
  },
  cancelBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.surface2,
    borderWidth: 1,
    borderColor: ownerTheme.border
  },
  cancelText: {
    fontSize: 13,
    fontWeight: '700',
    color: ownerTheme.textSecondary
  },
  saveBtn: {
    flex: 1.4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.accent
  },
  btnDisabled: {
    opacity: 0.55
  },
  saveText: {
    fontSize: 13,
    fontWeight: '800',
    color: ownerTheme.accentText
  },
  receiptIconWrap: {
    alignSelf: 'center',
    marginBottom: 8
  },
  receiptTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: ownerTheme.textPrimary,
    textAlign: 'center'
  },
  receiptSubtitle: {
    fontSize: 12,
    color: ownerTheme.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 14,
    lineHeight: 17
  },
  receiptBox: {
    backgroundColor: ownerTheme.background,
    borderRadius: ownerTheme.radii.md,
    borderWidth: 1,
    borderColor: ownerTheme.border,
    padding: 14,
    gap: 10,
    marginBottom: 12
  },
  receiptRow: {
    gap: 2
  },
  receiptLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: ownerTheme.textMuted,
    letterSpacing: 0.5
  },
  receiptValue: {
    fontSize: 13,
    fontWeight: '700',
    color: ownerTheme.textPrimary
  },
  receiptHighlight: {
    fontSize: 15,
    fontWeight: '800',
    color: ownerTheme.accent
  },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: ownerTheme.warningBg,
    borderWidth: 1,
    borderColor: ownerTheme.warningBorder,
    borderRadius: ownerTheme.radii.sm,
    padding: 10,
    marginBottom: 14
  },
  noteText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: ownerTheme.warning
  },
  receiptActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10
  },
  receiptCopyBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.accent
  },
  receiptCopyText: {
    fontSize: 13,
    fontWeight: '800',
    color: ownerTheme.accentText
  },
  receiptShareBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.accentSoft,
    borderWidth: 1,
    borderColor: ownerTheme.accentBorder
  },
  receiptShareText: {
    fontSize: 13,
    fontWeight: '800',
    color: ownerTheme.accent
  },
  doneBtn: {
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.surface2,
    borderWidth: 1,
    borderColor: ownerTheme.border
  },
  doneBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: ownerTheme.textPrimary
  }
});
