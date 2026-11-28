import React, { useState, useEffect } from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Alert
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Service } from '@quickcut/shared';

interface AddWalkinModalProps {
  visible: boolean;
  services: Service[];
  onClose: () => void;
  onAddWalkin: (guestName: string, serviceId: string) => Promise<void>;
}

export function AddWalkinModal({
  visible,
  services,
  onClose,
  onAddWalkin
}: AddWalkinModalProps) {
  const [guestName, setGuestName] = useState('');
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setGuestName('');
      setErrorNotice(null);
      if (services.length > 0 && !selectedServiceId) {
        setSelectedServiceId(services[0].id);
      }
    }
  }, [visible, services]);

  const activeServiceId = selectedServiceId || (services.length > 0 ? services[0].id : '');

  const handleSubmit = async () => {
    if (!guestName.trim()) {
      setErrorNotice('Please enter the customer name.');
      return;
    }
    if (!activeServiceId && services.length > 0) {
      setErrorNotice('Please select a service.');
      return;
    }

    setLoading(true);
    setErrorNotice(null);
    try {
      await onAddWalkin(guestName.trim(), activeServiceId);
      setGuestName('');
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not add walk-in customer';
      setErrorNotice(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={onClose}
        />

        <View style={styles.sheet}>
          {/* Drag Handle */}
          <View style={styles.dragHandle} />

          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <TouchableOpacity
                onPress={onClose}
                style={styles.modalBackBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                activeOpacity={0.7}
              >
                <Ionicons name="arrow-back" size={18} color="#C8A96E" />
              </TouchableOpacity>
              <View style={styles.iconContainer}>
                <Ionicons name="person-add-outline" size={20} color="#C8A96E" />
              </View>
              <View>
                <Text style={styles.title}>Add Walk-in</Text>
                <Text style={styles.subtitle}>Enqueue customer into live station queue</Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="close" size={22} color="#A0A0A0" />
            </TouchableOpacity>
          </View>

          {/* Error Notice */}
          {errorNotice && (
            <View style={styles.errorAlert}>
              <Ionicons name="alert-circle-outline" size={18} color="#EF4444" />
              <Text style={styles.errorAlertText}>{errorNotice}</Text>
            </View>
          )}

          {/* Guest Name Input */}
          <View style={styles.inputSection}>
            <Text style={styles.sectionLabel}>CUSTOMER NAME</Text>
            <View style={styles.inputWrapper}>
              <Ionicons
                name="person-outline"
                size={18}
                color="#A0A0A0"
                style={styles.inputIcon}
              />
              <TextInput
                style={styles.textInput}
                placeholder="e.g. David Miller"
                placeholderTextColor="#6B7280"
                value={guestName}
                onChangeText={(text) => {
                  setGuestName(text);
                  if (errorNotice) setErrorNotice(null);
                }}
                autoCapitalize="words"
                returnKeyType="done"
              />
              {guestName.length > 0 && (
                <TouchableOpacity
                  onPress={() => setGuestName('')}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close-circle" size={18} color="#6B7280" />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Service Selection Radio Cards */}
          <View style={styles.servicesSection}>
            <Text style={styles.sectionLabel}>SELECT SERVICE</Text>
            <ScrollView
              style={styles.serviceScrollView}
              contentContainerStyle={styles.serviceScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {services.map((svc) => {
                const isSelected = activeServiceId === svc.id;
                return (
                  <TouchableOpacity
                    key={svc.id}
                    style={[
                      styles.serviceCard,
                      isSelected && styles.serviceCardSelected
                    ]}
                    onPress={() => {
                      setSelectedServiceId(svc.id);
                      if (errorNotice) setErrorNotice(null);
                    }}
                    activeOpacity={0.75}
                  >
                    {/* Radio Indicator */}
                    <View
                      style={[
                        styles.radioIndicator,
                        isSelected && styles.radioIndicatorSelected
                      ]}
                    >
                      {isSelected && (
                        <View style={styles.radioInnerDot} />
                      )}
                    </View>

                    {/* Service Info */}
                    <View style={styles.serviceDetails}>
                      <Text
                        style={[
                          styles.serviceTitle,
                          isSelected && styles.serviceTitleSelected
                        ]}
                      >
                        {svc.name}
                      </Text>
                      <View style={styles.badgeRow}>
                        <View style={styles.durationBadge}>
                          <Ionicons name="time-outline" size={12} color="#A0A0A0" />
                          <Text style={styles.durationBadgeText}>
                            {svc.avg_minutes} mins
                          </Text>
                        </View>
                      </View>
                    </View>

                    {/* Price */}
                    <View style={styles.priceContainer}>
                      <Text
                        style={[
                          styles.priceText,
                          isSelected && styles.priceTextSelected
                        ]}
                      >
                        ₹{svc.price}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Action Row */}
          <View style={styles.actionsRow}>
            <TouchableOpacity
              style={styles.cancelTextBtn}
              onPress={onClose}
              disabled={loading}
              activeOpacity={0.7}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.submitBtn,
                (!guestName.trim() || loading) && styles.submitBtnDisabled
              ]}
              onPress={handleSubmit}
              disabled={loading || !guestName.trim()}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator color="#0F0F0F" size="small" />
              ) : (
                <View style={styles.submitBtnInner}>
                  <Text style={styles.submitBtnText}>Add to Queue</Text>
                  <Ionicons name="checkmark" size={18} color="#0F0F0F" />
                </View>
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
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.75)'
  },
  backdrop: {
    flex: 1
  },
  sheet: {
    backgroundColor: '#1A1A1A',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
    maxHeight: '85%',
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: '#242424',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 8
  },
  dragHandle: {
    width: 36,
    height: 4,
    backgroundColor: '#333333',
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 16
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  modalBackBtn: {
    padding: 6,
    marginRight: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(200, 169, 110, 0.12)'
  },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#242424',
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 110, 0.3)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#F5F5F5'
  },
  subtitle: {
    fontSize: 12,
    color: '#A0A0A0',
    marginTop: 2
  },
  closeBtn: {
    padding: 6
  },
  errorAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    marginBottom: 16,
    gap: 8
  },
  errorAlertText: {
    color: '#EF4444',
    fontSize: 13,
    fontWeight: '500',
    flex: 1
  },
  inputSection: {
    marginBottom: 18
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#A0A0A0',
    letterSpacing: 1,
    marginBottom: 8
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F0F0F',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#242424',
    paddingHorizontal: 14
  },
  inputIcon: {
    marginRight: 10
  },
  textInput: {
    flex: 1,
    color: '#F5F5F5',
    fontSize: 15,
    paddingVertical: 13
  },
  servicesSection: {
    marginBottom: 20
  },
  serviceScrollView: {
    maxHeight: 210
  },
  serviceScrollContent: {
    gap: 8,
    paddingBottom: 4
  },
  serviceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F0F0F',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#242424'
  },
  serviceCardSelected: {
    borderColor: '#C8A96E',
    backgroundColor: 'rgba(200, 169, 110, 0.08)'
  },
  radioIndicator: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#6B7280',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12
  },
  radioIndicatorSelected: {
    borderColor: '#C8A96E'
  },
  radioInnerDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#C8A96E'
  },
  serviceDetails: {
    flex: 1
  },
  serviceTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#F5F5F5'
  },
  serviceTitleSelected: {
    color: '#C8A96E'
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4
  },
  durationBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1A1A1A',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    gap: 4
  },
  durationBadgeText: {
    fontSize: 11,
    color: '#A0A0A0',
    fontWeight: '500'
  },
  priceContainer: {
    marginLeft: 12
  },
  priceText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#F5F5F5'
  },
  priceTextSelected: {
    color: '#C8A96E'
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 8
  },
  cancelTextBtn: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center'
  },
  cancelBtnText: {
    color: '#A0A0A0',
    fontSize: 14,
    fontWeight: '600'
  },
  submitBtn: {
    flex: 1,
    backgroundColor: '#C8A96E',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#C8A96E',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2
  },
  submitBtnDisabled: {
    opacity: 0.5
  },
  submitBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  submitBtnText: {
    color: '#0F0F0F',
    fontSize: 15,
    fontWeight: '700'
  }
});
