import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Service } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Input,
  ModalSheet,
  useTheme
} from '@quickcut/ui';

interface AddWalkinModalProps {
  visible: boolean;
  services: Service[];
  onClose: () => void;
  onAddWalkin: (guestName: string, serviceId: string) => Promise<void>;
}

export function AddWalkinModal({ visible, services, onClose, onAddWalkin }: AddWalkinModalProps) {
  const theme = useTheme();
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
  }, [visible, services, selectedServiceId]);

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
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Add Walk-in"
      subtitle="Enqueue customer into live station queue"
      footer={
        <View style={styles.footerActions}>
          <Button
            label="Cancel"
            variant="outline"
            disabled={loading}
            onPress={onClose}
            style={styles.footerBtn}
          />
          <Button
            label="Add to Queue"
            variant="primary"
            icon="checkmark"
            loading={loading}
            disabled={!guestName.trim()}
            onPress={handleSubmit}
            style={styles.footerBtn}
          />
        </View>
      }
    >
      <View style={styles.contentGap}>
        {errorNotice ? <ErrorBanner message={errorNotice} /> : null}

        <Input
          label="Customer Name"
          placeholder="e.g. David Miller"
          value={guestName}
          onChangeText={text => {
            setGuestName(text);
            if (errorNotice) setErrorNotice(null);
          }}
          autoCapitalize="words"
          leftIcon="person-outline"
          returnKeyType="done"
        />

        <View style={styles.serviceList}>
          <AppText variant="micro" color="muted" weight="700" style={styles.sectionLabel}>
            SELECT SERVICE
          </AppText>

          {services.length === 0 ? (
            <EmptyState
              icon="cut-outline"
              title="No Services Configured"
              subtitle="Ask your shop owner to add active services."
            />
          ) : (
            services.map(svc => {
              const isSelected = activeServiceId === svc.id;
              return (
                <Card
                  key={svc.id}
                  highlighted={isSelected}
                  onPress={() => {
                    setSelectedServiceId(svc.id);
                    if (errorNotice) setErrorNotice(null);
                  }}
                  style={[
                    styles.serviceCard,
                    isSelected && { borderColor: theme.colors.accent, borderWidth: 1.5 }
                  ]}
                >
                  <View
                    style={[
                      styles.radioIndicator,
                      {
                        borderColor: isSelected ? theme.colors.ink : theme.colors.borderStrong,
                        backgroundColor: isSelected ? theme.colors.ink : theme.colors.surface
                      }
                    ]}
                  >
                    {isSelected ? (
                      <View
                        style={[styles.radioInnerDot, { backgroundColor: theme.colors.accent }]}
                      />
                    ) : null}
                  </View>

                  <View style={styles.serviceDetails}>
                    <AppText variant="body" weight="700">
                      {svc.name}
                    </AppText>
                    <View style={styles.durationRow}>
                      <Ionicons name="time-outline" size={12} color={theme.colors.textMuted} />
                      <AppText variant="caption" color="muted">
                        {svc.avg_minutes} mins
                      </AppText>
                    </View>
                  </View>

                  <AppText variant="subheading" color="accent" weight="800">
                    ₹{svc.price}
                  </AppText>
                </Card>
              );
            })
          )}
        </View>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  contentGap: {
    gap: 16
  },
  serviceList: {
    gap: 10
  },
  sectionLabel: {
    letterSpacing: 0.6
  },
  serviceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14
  },
  radioIndicator: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  radioInnerDot: {
    width: 10,
    height: 10,
    borderRadius: 5
  },
  serviceDetails: {
    flex: 1,
    gap: 3
  },
  durationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  footerActions: {
    flexDirection: 'row',
    gap: 10
  },
  footerBtn: {
    flex: 1
  }
});
