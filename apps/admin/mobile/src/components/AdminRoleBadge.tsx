import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getAdminRoleMeta, type Language } from '@quickcut/shared';
import { AppText } from '@quickcut/ui';

interface AdminRoleBadgeProps {
  scope: string | null | undefined;
  lang?: Language;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function AdminRoleBadge({
  scope,
  lang = 'en',
  compact = false,
  style
}: AdminRoleBadgeProps) {
  const meta = getAdminRoleMeta(scope, lang);

  return (
    <View
      style={[
        styles.badge,
        compact ? styles.badgeCompact : null,
        {
          backgroundColor: meta.bgColor,
          borderColor: meta.borderColor
        },
        style
      ]}
      accessibilityLabel={meta.localizedLabel}
    >
      <Ionicons name={meta.icon} size={compact ? 12 : 14} color={meta.color} />
      <AppText
        variant="micro"
        weight="700"
        style={{ color: meta.color }}
        numberOfLines={1}
      >
        {meta.localizedLabel}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    alignSelf: 'flex-start'
  },
  badgeCompact: {
    paddingHorizontal: 7,
    paddingVertical: 2
  }
});
