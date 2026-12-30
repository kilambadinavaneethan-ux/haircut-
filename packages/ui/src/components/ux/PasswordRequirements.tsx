import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { evaluatePasswordPolicy } from '@quickcut/shared';
import { useTheme } from '../../theme';
import { AppText } from '../AppText';

/**
 * Dynamic inline password requirements checklist matching Trimmly's existing policy.
 */
export function PasswordRequirements({ password }: { password: string }) {
  const theme = useTheme();
  if (!password) return null;
  const { checks, strengthLabel } = evaluatePasswordPolicy(password);

  const badgeTone =
    strengthLabel === 'Strong'
      ? theme.colors.status.success.text
      : strengthLabel === 'Fair'
        ? theme.colors.status.warning.text
        : theme.colors.status.danger.text;

  return (
    <View
      style={[
        styles.wrap,
        { backgroundColor: theme.colors.surfaceMuted, borderColor: theme.colors.border }
      ]}
    >
      <View style={styles.headerRow}>
        <AppText variant="micro" weight="700" color="secondary">
          Password requirements
        </AppText>
        <AppText variant="micro" weight="800" style={{ color: badgeTone }}>
          {strengthLabel}
        </AppText>
      </View>
      {checks.map(check => (
        <View key={check.id} style={styles.row}>
          <Ionicons
            name={check.met ? 'checkmark-circle' : 'ellipse-outline'}
            size={14}
            color={check.met ? theme.colors.status.success.text : theme.colors.textMuted}
          />
          <AppText
            variant="micro"
            color={check.met ? 'success' : 'secondary'}
          >
            {check.label}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 4
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 }
});
