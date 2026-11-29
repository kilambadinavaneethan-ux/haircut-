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
import { ownerTheme } from '../theme';
import { LatLngPoint, LocationPicker } from './LocationPicker';

export interface AddShopModalProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (values: {
    name: string;
    address: string;
    phone: string | null;
    latitude: number | null;
    longitude: number | null;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export function AddShopModal({
  visible,
  onClose,
  onSubmit
}: AddShopModalProps) {
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState<LatLngPoint | null>(null);
  const [showLocationPicker, setShowLocationPicker] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setName('');
      setAddress('');
      setPhone('');
      setLocation(null);
      setShowLocationPicker(true);
      setErrorMsg(null);
      setSaving(false);
    }
  }, [visible]);

  const handleSubmit = async () => {
    if (!name.trim() || !address.trim()) {
      setErrorMsg('Please provide both shop name and address.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    const res = await onSubmit({
      name: name.trim(),
      address: address.trim(),
      phone: phone.trim() || null,
      latitude: location?.latitude ?? null,
      longitude: location?.longitude ?? null
    });
    setSaving(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Failed to register shop.');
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
            <Text style={styles.title}>Register Another Barbershop</Text>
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
              Add another branch to your owner account. Admin will approve it before customers can book.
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

            <Text style={styles.label}>BARBERSHOP NAME *</Text>
            <TextInput
              style={styles.input}
              placeholder="Crown & Blade - Indiranagar"
              placeholderTextColor={ownerTheme.textMuted}
              value={name}
              onChangeText={setName}
              editable={!saving}
            />

            <Text style={styles.label}>SHOP ADDRESS *</Text>
            <TextInput
              style={styles.input}
              placeholder="100ft Road, Indiranagar"
              placeholderTextColor={ownerTheme.textMuted}
              value={address}
              onChangeText={setAddress}
              editable={!saving}
            />

            <Text style={styles.label}>PHONE NUMBER (OPTIONAL)</Text>
            <TextInput
              style={styles.input}
              placeholder="+91 80 4999 8888"
              placeholderTextColor={ownerTheme.textMuted}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              editable={!saving}
            />

            <View style={styles.locHeader}>
              <Text style={styles.label}>SHOP LOCATION PIN</Text>
              {!showLocationPicker ? (
                <TouchableOpacity
                  onPress={() => setShowLocationPicker(true)}
                >
                  <Text style={styles.reopenLocText}>Set on map</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {showLocationPicker ? (
              <LocationPicker
                value={location}
                onChange={setLocation}
                allowSkip
                onSkip={() => setShowLocationPicker(false)}
                mapHeight={170}
              />
            ) : (
              <Text style={styles.skippedText}>
                Location skipped for now — you can set it anytime in Profile.
              </Text>
            )}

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
                  <Text style={styles.saveText}>Submit Shop</Text>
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
    padding: 16
  },
  card: {
    maxHeight: '88%',
    backgroundColor: ownerTheme.surface,
    borderRadius: ownerTheme.radii.xl,
    borderWidth: 1,
    borderColor: ownerTheme.borderStrong,
    padding: 18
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
  locHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  reopenLocText: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.accent
  },
  skippedText: {
    fontSize: 12,
    color: ownerTheme.textMuted,
    paddingVertical: 8
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14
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
