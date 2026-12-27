import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import {
  formatCurrencyIndianPaise,
  formatPhoneDisplay,
  formatTrimlyIdentifier
} from '@quickcut/shared';
import { useTheme } from '../../theme';
import { AppText } from '../AppText';

export function FormattedCurrency({
  paise,
  decimals,
  showSign,
  variant = 'body',
  weight = '700',
  color = 'primary'
}: {
  paise: number;
  decimals?: 0 | 2;
  showSign?: boolean;
  variant?: 'display' | 'title' | 'heading' | 'subheading' | 'body' | 'caption' | 'micro';
  weight?: '500' | '600' | '700' | '800';
  color?: 'primary' | 'secondary' | 'muted' | 'success' | 'danger' | 'warning' | 'accent' | 'ink';
}) {
  return (
    <AppText variant={variant} weight={weight} color={color}>
      {formatCurrencyIndianPaise(paise, { decimals, showSign })}
    </AppText>
  );
}

export function FormattedPhoneNumber({
  value,
  variant = 'caption',
  color = 'secondary'
}: {
  value: string | null | undefined;
  variant?: 'body' | 'caption' | 'micro';
  color?: 'primary' | 'secondary' | 'muted';
}) {
  const formatted = formatPhoneDisplay(value);
  if (!formatted) return null;
  return (
    <AppText variant={variant} color={color}>
      {formatted}
    </AppText>
  );
}

export function FormattedIdentifier({
  kind,
  value,
  label,
  copyable = true
}: {
  kind: 'worker' | 'customer' | 'booking' | 'wallet';
  value: string | null | undefined;
  label?: string;
  copyable?: boolean;
}) {
  const theme = useTheme();
  const [copied, setCopied] = useState(false);
  const formatted = formatTrimlyIdentifier(kind, value);

  const handleCopy = async () => {
    if (!copyable || !value) return;
    try {
      await Clipboard.setStringAsync(formatted);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures on restricted runtimes
    }
  };

  return (
    <View style={styles.idRow}>
      <AppText variant="caption" color="secondary">
        {label ? `${label}: ` : ''}
      </AppText>
      <AppText variant="caption" weight="700" color="primary">
        {formatted}
      </AppText>
      {copyable && value ? (
        <Pressable
          onPress={() => void handleCopy()}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={`Copy ${label || kind} ID`}
          style={[
            styles.copyBtn,
            { backgroundColor: copied ? theme.colors.status.success.bg : theme.colors.surfaceMuted }
          ]}
        >
          <Ionicons
            name={copied ? 'checkmark' : 'copy-outline'}
            size={12}
            color={copied ? theme.colors.status.success.text : theme.colors.textSecondary}
          />
          {copied ? (
            <AppText variant="micro" weight="700" color="success">
              Copied
            </AppText>
          ) : null}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  idRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginLeft: 2
  }
});
