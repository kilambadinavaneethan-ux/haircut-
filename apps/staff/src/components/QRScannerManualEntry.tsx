import React from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { Button, Card, IconButton, Input, useTheme } from '@quickcut/ui';

interface QRScannerManualEntryProps {
  showManualInput: boolean;
  manualCode: string;
  verifying: boolean;
  onShowManual: (show: boolean) => void;
  onChangeManualCode: (val: string) => void;
  onSubmitManual: () => void;
}

export function QRScannerManualEntry({
  showManualInput,
  manualCode,
  verifying,
  onShowManual,
  onChangeManualCode,
  onSubmitManual
}: QRScannerManualEntryProps) {
  const theme = useTheme();

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[
        styles.bottomSection,
        {
          backgroundColor: theme.colors.surface,
          borderTopColor: theme.colors.border
        }
      ]}
    >
      {!showManualInput ? (
        <Button
          label="Enter code manually"
          variant="outline"
          icon="keypad-outline"
          fullWidth
          onPress={() => onShowManual(true)}
        />
      ) : (
        <Card muted style={styles.manualCard}>
          <View style={styles.manualHeader}>
            <View style={styles.inputCol}>
              <Input
                label="Manual Code Entry"
                placeholder="Enter pass token or ID"
                value={manualCode}
                onChangeText={onChangeManualCode}
                autoCapitalize="none"
                autoCorrect={false}
                leftIcon="ticket-outline"
                returnKeyType="done"
                onSubmitEditing={onSubmitManual}
              />
            </View>
            <IconButton
              icon="close"
              variant="subtle"
              accessibilityLabel="Close manual entry"
              onPress={() => onShowManual(false)}
            />
          </View>

          <Button
            label="Verify Pass"
            variant="primary"
            loading={verifying}
            disabled={!manualCode.trim()}
            fullWidth
            onPress={onSubmitManual}
          />
        </Card>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  bottomSection: {
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14
  },
  manualCard: {
    gap: 12
  },
  manualHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8
  },
  inputCol: {
    flex: 1
  }
});
