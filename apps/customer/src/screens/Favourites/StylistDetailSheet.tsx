import React from 'react';
import { Image, Modal, ScrollView, StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type FavouriteAlertPreference,
  type FavouriteStylistItem,
  getStylistAvailabilityInfo
} from '@quickcut/shared';
import { AppText, Avatar, Button, useTheme } from '@quickcut/ui';
import type { ShopWithQueueInfo } from '../../utils/geo';
import { FavouriteHeartButton } from './FavouriteHeartButton';

interface StylistDetailSheetProps {
  item: FavouriteStylistItem<ShopWithQueueInfo> | null;
  isFavourite: boolean;
  alertPref?: FavouriteAlertPreference;
  onClose: () => void;
  onToggleFavourite: () => void;
  onToggleAlert?: (pref: FavouriteAlertPreference) => void;
  onOpenSalon: (shop: ShopWithQueueInfo, mode: 'live_queue' | 'appointment') => void;
}

export function StylistDetailSheet({
  item,
  isFavourite,
  alertPref,
  onClose,
  onToggleFavourite,
  onToggleAlert,
  onOpenSalon
}: StylistDetailSheetProps) {
  const theme = useTheme();
  if (!item) return null;

  const { barber, shop, serviceNames, estimatedWaitMinutes } = item;
  const displayName = barber.display_name || barber.name;
  const avatarUrl = (barber as { avatar_url?: string | null }).avatar_url;
  const avail = getStylistAvailabilityInfo(barber, shop);
  const alertsEnabled = Boolean(alertPref?.is_enabled);

  return (
    <Modal visible={Boolean(item)} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <TouchableOpacity style={styles.dismissArea} activeOpacity={1} onPress={onClose} />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
          ]}
        >
          <View style={[styles.handle, { backgroundColor: theme.colors.borderStrong }]} />

          <View style={styles.headerRow}>
            <View style={styles.identityRow}>
              {avatarUrl ? (
                <Image source={{ uri: avatarUrl }} style={styles.avatar} />
              ) : (
                <Avatar name={displayName} size="lg" variant="ink" />
              )}
              <View style={styles.headerMeta}>
                <AppText variant="heading" weight="800" color="primary" numberOfLines={1}>
                  {displayName}
                </AppText>
                {barber.specialization ? (
                  <AppText variant="caption" color="secondary" numberOfLines={2}>
                    {barber.specialization}
                  </AppText>
                ) : null}
                <View style={styles.availRow}>
                  <View style={[styles.availDot, { backgroundColor: avail.color }]} />
                  <AppText variant="caption" weight="700" style={{ color: avail.color }}>
                    {avail.label}
                  </AppText>
                  {estimatedWaitMinutes !== null && avail.state === 'available' ? (
                    <AppText variant="caption" color="secondary">
                      · Est. {estimatedWaitMinutes} min
                    </AppText>
                  ) : null}
                </View>
              </View>
            </View>
            <View style={styles.headerActions}>
              <FavouriteHeartButton isFavourite={isFavourite} onPress={onToggleFavourite} />
              <TouchableOpacity onPress={onClose} hitSlop={8} style={styles.closeBtn}>
                <Ionicons name="close" size={20} color={theme.colors.text} />
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
            <View
              style={[
                styles.infoCard,
                { backgroundColor: theme.colors.background, borderColor: theme.colors.borderSubtle }
              ]}
            >
              <AppText variant="micro" weight="700" color="muted">
                ASSOCIATED SALON
              </AppText>
              <AppText variant="subheading" weight="700" color="primary">
                {shop ? shop.name : 'Salon currently unavailable'}
              </AppText>
              {shop?.address ? (
                <AppText variant="caption" color="secondary">
                  {shop.address}
                </AppText>
              ) : null}
            </View>

            {serviceNames.length > 0 ? (
              <View
                style={[
                  styles.infoCard,
                  {
                    backgroundColor: theme.colors.background,
                    borderColor: theme.colors.borderSubtle
                  }
                ]}
              >
                <AppText variant="micro" weight="700" color="muted">
                  SUPPORTED SERVICES
                </AppText>
                <View style={styles.serviceChips}>
                  {serviceNames.map(name => (
                    <View
                      key={name}
                      style={[
                        styles.serviceChip,
                        {
                          backgroundColor: theme.colors.surface,
                          borderColor: theme.colors.border
                        }
                      ]}
                    >
                      <AppText variant="caption" weight="600" color="primary">
                        {name}
                      </AppText>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {onToggleAlert ? (
              <View
                style={[
                  styles.alertRow,
                  {
                    backgroundColor: theme.colors.background,
                    borderColor: theme.colors.borderSubtle
                  }
                ]}
              >
                <Ionicons name="notifications-outline" size={20} color={theme.colors.ink} />
                <View style={{ flex: 1 }}>
                  <AppText variant="body" weight="700" color="primary">
                    Availability Alerts
                  </AppText>
                  <AppText variant="caption" color="secondary">
                    Notify when this stylist or slot becomes available
                  </AppText>
                </View>
                <Switch
                  value={alertsEnabled}
                  onValueChange={val =>
                    onToggleAlert({
                      target_type: 'stylist',
                      target_id: barber.id,
                      is_enabled: val,
                      alert_on_open: val,
                      alert_on_queue_reopen: val,
                      alert_on_short_wait: false,
                      alert_on_stylist_available: val,
                      alert_on_slot_available: val
                    })
                  }
                />
              </View>
            ) : null}
          </ScrollView>

          {shop ? (
            <View style={styles.ctaRow}>
              <Button
                label="Book Appointment"
                variant="outline"
                onPress={() => {
                  onClose();
                  onOpenSalon(shop, 'appointment');
                }}
                style={{ flex: 1 }}
              />
              <Button
                label="Join Queue"
                variant="primary"
                disabled={avail.state !== 'available'}
                onPress={() => {
                  onClose();
                  onOpenSalon(shop, 'live_queue');
                }}
                style={{ flex: 1 }}
              />
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(33, 28, 24, 0.56)',
    justifyContent: 'flex-end'
  },
  dismissArea: { flex: 1 },
  sheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 24,
    maxHeight: '85%'
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1.5,
    borderColor: '#C9A968'
  },
  headerMeta: { flex: 1, gap: 2 },
  availRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2
  },
  availDot: {
    width: 8,
    height: 8,
    borderRadius: 4
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center'
  },
  body: { gap: 12, paddingBottom: 12 },
  infoCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 4
  },
  serviceChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6
  },
  serviceChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5
  },
  alertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14
  },
  ctaRow: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 10
  }
});
