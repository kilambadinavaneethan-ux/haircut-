import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Service } from '@quickcut/shared';
import { ownerTheme } from '../theme';

export interface ServiceModalProps {
  visible: boolean;
  editingService: Service | null;
  onClose: () => void;
  onSave: (values: {
    name: string;
    price: number;
    avg_minutes: number;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export function ServiceModal({
  visible,
  editingService,
  onClose,
  onSave
}: ServiceModalProps) {
  const [name, setName] = useState('');
  const [priceStr, setPriceStr] = useState('250');
  const [durationStr, setDurationStr] = useState('25');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setName(editingService?.name || '');
      setPriceStr(editingService ? String(editingService.price) : '250');
      setDurationStr(
        editingService ? String(editingService.avg_minutes) : '25'
      );
      setErrorMsg(null);
      setSaving(false);
    }
  }, [editingService, visible]);

  const handleSubmit = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg('Please enter a service name.');
      return;
    }

    const parsedPrice = Number(priceStr);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setErrorMsg('Price must be greater than 0.');
      return;
    }

    const parsedMinutes = Number(durationStr);
    if (
      !Number.isInteger(parsedMinutes) ||
      parsedMinutes < 5 ||
      parsedMinutes > 180
    ) {
      setErrorMsg('Duration must be a whole number between 5 and 180 minutes.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    const res = await onSave({
      name: trimmedName,
      price: parsedPrice,
      avg_minutes: parsedMinutes
    });
    setSaving(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Could not save service.');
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
            <Text style={styles.title}>
              {editingService ? 'Edit Service' : 'Add Haircut Service'}
            </Text>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Ionicons
                name="close"
                size={18}
                color={ownerTheme.textSecondary}
              />
            </TouchableOpacity>
          </View>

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

          <Text style={styles.label}>SERVICE NAME</Text>
          <TextInput
            style={styles.input}
            placeholder="Classic Fade & Beard Trim"
            placeholderTextColor={ownerTheme.textMuted}
            value={name}
            onChangeText={setName}
            editable={!saving}
          />

          <Text style={styles.label}>PRICE (INR)</Text>
          <TextInput
            style={styles.input}
            placeholder="250"
            placeholderTextColor={ownerTheme.textMuted}
            value={priceStr}
            onChangeText={setPriceStr}
            keyboardType="numeric"
            editable={!saving}
          />

          <Text style={styles.label}>ESTIMATED DURATION (5–180 MINS)</Text>
          <TextInput
            style={styles.input}
            placeholder="25"
            placeholderTextColor={ownerTheme.textMuted}
            value={durationStr}
            onChangeText={setDurationStr}
            keyboardType="numeric"
            editable={!saving}
          />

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
                <Text style={styles.saveText}>
                  {editingService ? 'Save Changes' : 'Add Service'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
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
    padding: 20
  },
  card: {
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
