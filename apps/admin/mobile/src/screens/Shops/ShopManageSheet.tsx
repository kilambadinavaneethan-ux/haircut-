import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type Language, type Shop } from '@quickcut/shared';
import { AppText, ModalSheet, useTheme } from '@quickcut/ui';
import { hasValidShopCoordinates, tShops } from './shopFilters';

export type ShopDetailSectionKey = 'salon' | 'owner' | 'staff' | 'queue' | 'financial';

export type ShopConfirmActionType =
  | 'approve'
  | 'reinstate'
  | 'reject'
  | 'suspend'
  | 'pause_queue'
  | 'resume_queue';

interface ShopManageSheetProps {
  shop: Shop | null;
  lang: Language;
  onClose: () => void;
  onViewDetails: (shop: Shop, section?: ShopDetailSectionKey) => void;
  onViewLocation: (shop: Shop) => void;
  onTriggerAction: (shop: Shop, action: ShopConfirmActionType) => void;
}

interface ActionRowItem {
  key: string;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  tone?: 'default' | 'success' | 'warning' | 'danger';
  onPress: () => void;
}

export function ShopManageSheet({
  shop,
  lang,
  onClose,
  onViewDetails,
  onViewLocation,
  onTriggerAction
}: ShopManageSheetProps) {
  const theme = useTheme();

  if (!shop) {
    return (
      <ModalSheet visible={false} onClose={onClose} title={tShops('manage_salon', lang)}>
        <View />
      </ModalSheet>
    );
  }

  const hasCoords = hasValidShopCoordinates(shop);
  const actions: ActionRowItem[] = [];

  if (shop.status === 'pending') {
    actions.push(
      {
        key: 'details',
        label: 'View details',
        icon: 'document-text-outline',
        onPress: () => {
          onClose();
          onViewDetails(shop, 'salon');
        }
      },
      {
        key: 'review',
        label: 'Review registration information',
        icon: 'clipboard-outline',
        onPress: () => {
          onClose();
          onViewDetails(shop, 'owner');
        }
      },
      {
        key: 'approve',
        label: 'Approve salon',
        icon: 'checkmark-circle-outline',
        tone: 'success',
        onPress: () => {
          onClose();
          onTriggerAction(shop, 'approve');
        }
      },
      {
        key: 'reject',
        label: 'Reject salon',
        icon: 'close-circle-outline',
        tone: 'danger',
        onPress: () => {
          onClose();
          onTriggerAction(shop, 'reject');
        }
      }
    );
  } else if (shop.status === 'approved') {
    actions.push(
      {
        key: 'details',
        label: 'View details',
        icon: 'document-text-outline',
        onPress: () => {
          onClose();
          onViewDetails(shop, 'salon');
        }
      },
      {
        key: 'owner',
        label: 'View owner',
        icon: 'person-outline',
        onPress: () => {
          onClose();
          onViewDetails(shop, 'owner');
        }
      }
    );

    if (hasCoords) {
      actions.push({
        key: 'location',
        label: 'View location',
        icon: 'location-outline',
        onPress: () => {
          onClose();
          onViewLocation(shop);
        }
      });
    }

    actions.push(
      {
        key: 'staff',
        label: 'View staff',
        icon: 'people-outline',
        onPress: () => {
          onClose();
          onViewDetails(shop, 'staff');
        }
      },
      {
        key: 'services',
        label: 'View services',
        icon: 'cut-outline',
        onPress: () => {
          onClose();
          onViewDetails(shop, 'salon');
        }
      },
      {
        key: 'settlement',
        label: 'View settlement history',
        icon: 'cash-outline',
        onPress: () => {
          onClose();
          onViewDetails(shop, 'financial');
        }
      },
      {
        key: 'queue',
        label: shop.is_queue_paused ? 'Resume queue' : 'Pause queue',
        icon: shop.is_queue_paused ? 'play-circle-outline' : 'pause-circle-outline',
        tone: shop.is_queue_paused ? 'success' : 'warning',
        onPress: () => {
          onClose();
          onTriggerAction(shop, shop.is_queue_paused ? 'resume_queue' : 'pause_queue');
        }
      },
      {
        key: 'suspend',
        label: 'Suspend salon',
        icon: 'ban-outline',
        tone: 'danger',
        onPress: () => {
          onClose();
          onTriggerAction(shop, 'suspend');
        }
      }
    );
  } else {
    // Suspended
    actions.push(
      {
        key: 'details',
        label: 'View details',
        icon: 'document-text-outline',
        onPress: () => {
          onClose();
          onViewDetails(shop, 'salon');
        }
      },
      {
        key: 'owner',
        label: 'View owner',
        icon: 'person-outline',
        onPress: () => {
          onClose();
          onViewDetails(shop, 'owner');
        }
      },
      {
        key: 'reactivate',
        label: 'Reactivate salon',
        icon: 'refresh-circle-outline',
        tone: 'success',
        onPress: () => {
          onClose();
          onTriggerAction(shop, 'reinstate');
        }
      }
    );
    if (shop.is_queue_paused) {
      actions.push({
        key: 'resume',
        label: 'Resume queue',
        icon: 'play-circle-outline',
        tone: 'warning',
        onPress: () => {
          onClose();
          onTriggerAction(shop, 'resume_queue');
        }
      });
    }
  }

  const getToneColor = (tone?: ActionRowItem['tone']) => {
    if (tone === 'success') return theme.colors.status.success.solid;
    if (tone === 'warning') return theme.colors.status.warning.solid;
    if (tone === 'danger') return theme.colors.status.danger.solid;
    return theme.colors.text;
  };

  return (
    <ModalSheet
      visible={!!shop}
      onClose={onClose}
      title={tShops('manage_salon', lang)}
      subtitle={shop.name}
    >
      <View style={styles.list}>
        {actions.map((item, idx) => {
          const color = getToneColor(item.tone);
          return (
            <TouchableOpacity
              key={item.key}
              onPress={item.onPress}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              style={[
                styles.row,
                {
                  borderBottomColor: theme.colors.borderSubtle,
                  borderBottomWidth: idx === actions.length - 1 ? 0 : StyleSheet.hairlineWidth
                }
              ]}
            >
              <Ionicons name={item.icon} size={20} color={color} />
              <AppText variant="body" weight="600" style={[styles.rowLabel, { color }]}>
                {item.label}
              </AppText>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
            </TouchableOpacity>
          );
        })}
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingVertical: 4
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 50,
    paddingVertical: 12
  },
  rowLabel: {
    flex: 1
  }
});
