import React, { useState } from 'react';
import { Image, StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { classifyCustomerGender, type Language } from '@quickcut/shared';
import { AppText, Button, Card, StatusPill, useTheme } from '@quickcut/ui';
import {
  type AdminMapAccountItem,
  type AdminMapAccountState,
  formatRelativeTimeShort,
  getRolePinVisual
} from '../../utils/accountMapUtils';
import { tAccounts } from './accountFilters';

interface AccountMapPreviewCardProps {
  account: AdminMapAccountItem;
  isSelected?: boolean;
  cardWidth?: number;
  lang?: Language;
  onPress: () => void;
  onViewDetails: () => void;
  onClose?: () => void;
  style?: StyleProp<ViewStyle>;
}

function getStateBadge(state: AdminMapAccountState): {
  label: string;
  tone: 'success' | 'warning' | 'danger';
} {
  switch (state) {
    case 'suspended':
      return { label: 'Suspended', tone: 'danger' };
    case 'deactivated':
      return { label: 'Deactivated', tone: 'warning' };
    case 'deletion_requested':
      return { label: 'Deletion Pending', tone: 'warning' };
    default:
      return { label: 'Active', tone: 'success' };
  }
}

export function AccountMapPreviewCard({
  account,
  isSelected = false,
  cardWidth,
  lang = 'en',
  onPress,
  onViewDetails,
  onClose,
  style
}: AccountMapPreviewCardProps) {
  const theme = useTheme();
  const [imgFailed, setImgFailed] = useState(false);
  const roleVisual = getRolePinVisual(account.role);
  const stateBadge = getStateBadge(account.accountState);
  const hasAvatarUri = Boolean(
    account.avatarUrl && /^https?:\/\//i.test(account.avatarUrl) && !imgFailed
  );

  const genderBucket = classifyCustomerGender(account.gender);
  const genderLabel =
    genderBucket === 'male'
      ? tAccounts('male', lang)
      : genderBucket === 'female'
        ? tAccounts('female', lang)
        : tAccounts('unspecified', lang);

  const avatarBg =
    genderBucket === 'male' ? '#DBEAFE' : genderBucket === 'female' ? '#FCE7F3' : '#F3F4F6';
  const avatarTextColor =
    genderBucket === 'male' ? '#1D4ED8' : genderBucket === 'female' ? '#BE185D' : '#4B5563';
  const genderIconColor =
    genderBucket === 'male' ? '#2563EB' : genderBucket === 'female' ? '#DB2777' : '#6B7280';

  const initials = account.fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(p => p[0]?.toUpperCase() || '')
    .join('');

  const locationShort =
    account.role === 'owner' && account.shopName
      ? `${account.shopName} · ${account.locationLabel}`
      : account.locationLabel;

  const updatedStr = formatRelativeTimeShort(account.locationUpdatedAt);

  return (
    <Card
      onPress={onPress}
      padding={12}
      accessibilityLabel={`Inspect ${account.fullName} account`}
      style={[
        styles.card,
        { borderRadius: 16 },
        cardWidth ? { width: cardWidth, marginBottom: 0 } : null,
        isSelected ? { borderColor: theme.colors.accent, borderWidth: 2 } : null,
        style
      ]}
    >
      <View style={styles.topRow}>
        {hasAvatarUri ? (
          <Image
            source={{ uri: account.avatarUrl! }}
            style={[styles.avatarImg, { borderColor: genderIconColor }]}
            onError={() => setImgFailed(true)}
          />
        ) : (
          <View style={[styles.avatarFallback, { backgroundColor: avatarBg }]}>
            <AppText variant="body" weight="800" style={{ color: avatarTextColor }}>
              {initials || 'U'}
            </AppText>
          </View>
        )}

        <View style={styles.infoCol}>
          <View style={styles.nameStatusRow}>
            <AppText
              variant="body"
              weight="800"
              color="primary"
              numberOfLines={1}
              style={styles.nameText}
            >
              {account.fullName}
            </AppText>
            <StatusPill label={stateBadge.label} tone={stateBadge.tone} />
            {onClose ? (
              <TouchableOpacity
                onPress={onClose}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Close preview card"
                style={styles.closeBtn}
              >
                <Ionicons name="close" size={16} color={theme.colors.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>

          <AppText variant="micro" weight="700" color="secondary" numberOfLines={1}>
            {roleVisual.label} · {account.accountCode}
          </AppText>

          <View style={styles.genderLocationRow}>
            {genderBucket === 'male' || genderBucket === 'female' ? (
              <Ionicons
                name={genderBucket === 'male' ? 'male' : 'female'}
                size={12}
                color={genderIconColor}
              />
            ) : null}
            <AppText
              variant="micro"
              weight="700"
              style={{ color: genderIconColor }}
              numberOfLines={1}
            >
              {genderLabel}
            </AppText>
            <AppText variant="micro" color="muted">
              ·
            </AppText>
            <AppText
              variant="micro"
              color="secondary"
              numberOfLines={1}
              style={styles.locationText}
            >
              {locationShort}
            </AppText>
          </View>

          {updatedStr ? (
            <AppText variant="micro" color="muted" numberOfLines={1}>
              {updatedStr}
            </AppText>
          ) : null}
        </View>
      </View>

      <Button
        label={tAccounts('view_details', lang)}
        variant="primary"
        size="sm"
        onPress={onViewDetails}
        fullWidth
        style={styles.detailsBtn}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 10,
    gap: 10
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10
  },
  avatarImg: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2
  },
  avatarFallback: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center'
  },
  infoCol: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  nameStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  nameText: {
    flex: 1,
    minWidth: 0
  },
  closeBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -4
  },
  genderLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 1
  },
  locationText: {
    flex: 1,
    minWidth: 0
  },
  detailsBtn: {
    minHeight: 38
  }
});
