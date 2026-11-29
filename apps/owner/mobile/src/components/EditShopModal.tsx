import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Shop } from '@quickcut/shared';
import { ownerTheme } from '../theme';
import {
  formatTimeHHMM,
  validateAndFormatTimeHHMMSS
} from '../utils/stats';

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

export function EditShopModal({
  visible,
  shop,
  onClose,
  onSave
}: EditShopModalProps) {
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [openingTime, setOpeningTime] = useState('09:00');
  const [closingTime, setClosingTime] = useState('21:00');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible && shop) {
      setName(shop.name || '');
      setAddress(shop.address || '');
      setPhone(shop.phone || '');
      setOpeningTime(formatTimeHHMM(shop.opening_time));
      setClosingTime(formatTimeHHMM(shop.closing_time));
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
      setErrorMsg('Opening time must be in 24-hour HH:MM format (e.g. 09:00).');
      return;
    }

    const formattedClose = validateAndFormatTimeHHMMSS(closingTime);
    if (!formattedClose) {
      setErrorMsg('Closing time must be in 24-hour HH:MM format (e.g. 21:00).');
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
            <Text style={styles.title}>Edit Shop Details</Text>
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

            <Text style={styles.label}>SHOP NAME *</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="Shop name"
              placeholderTextColor={ownerTheme.textMuted}
              editable={!saving}
            />

            <Text style={styles.label}>ADDRESS *</Text>
            <TextInput
              style={styles.input}
              value={address}
              onChangeText={setAddress}
              placeholder="Full shop address"
              placeholderTextColor={ownerTheme.textMuted}
              editable={!saving}
            />

            <Text style={styles.label}>PHONE</Text>
            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              placeholder="+91 98765 43210"
              placeholderTextColor={ownerTheme.textMuted}
              keyboardType="phone-pad"
              editable={!saving}
            />

            <View style={styles.hoursRow}>
              <View style={styles.hourCol}>
                <Text style={styles.label}>OPENING TIME (HH:MM)</Text>
                <TextInput
                  style={styles.input}
                  value={openingTime}
                  onChangeText={setOpeningTime}
                  placeholder="09:00"
                  placeholderTextColor={ownerTheme.textMuted}
                  autoCapitalize="none"
                  editable={!saving}
                />
              </View>

              <View style={styles.hourCol}>
                <Text style={styles.label}>CLOSING TIME (HH:MM)</Text>
                <TextInput
                  style={styles.input}
                  value={closingTime}
                  onChangeText={setClosingTime}
                  placeholder="21:00"
                  placeholderTextColor={ownerTheme.textMuted}
                  autoCapitalize="none"
                  editable={!saving}
                />
              </View>
            </View>

            <View style={styles.btnRow}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={onClose}
                disabled={saving}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, saving && styles.btnDisabled]}
                onPress={handleSubmit}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator
                    size="small"
                    color={ownerTheme.accentText}
                  />
                ) : (
                  <Text style={styles.saveText}>Save Shop</Text>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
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
    maxHeight: '85%',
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
    marginBottom: 14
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
  hoursRow: {
    flexDirection: 'row',
    gap: 10
  },
  hourCol: {
    flex: 1
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6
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
  }
});
