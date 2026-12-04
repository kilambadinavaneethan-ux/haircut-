import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Shop } from '@quickcut/shared';
import { AppText, Button, Card, SectionCard, StatusPill, useTheme } from '@quickcut/ui';
import { formatTimeHHMM } from '../../utils/stats';

interface ProfileShopsSectionProps {
  shops: Shop[];
  activeShopId: string;
  onSelectShop: (shopId: string) => void;
  onOpenAddShop: () => void;
  onOpenEditShop: (shop: Shop) => void;
}

function getShopStatusMeta(status: Shop['status']) {
  if (status === 'approved') {
    return { label: 'Approved', tone: 'success' as const };
  }
  if (status === 'suspended') {
    return { label: 'Suspended', tone: 'danger' as const };
  }
  return { label: 'Pending', tone: 'warning' as const };
}

export function ProfileShopsSection({
  shops,
  activeShopId,
  onSelectShop,
  onOpenAddShop,
  onOpenEditShop
}: ProfileShopsSectionProps) {
  const theme = useTheme();

  return (
    <SectionCard
      title={`My shops (${shops.length})`}
      subtitle="Tap a shop card to make it active across the app."
      rightAction={
        <Button label="Add shop" variant="primary" size="sm" icon="add" onPress={onOpenAddShop} />
      }
    >
      <View style={styles.listGap}>
        {shops.map(shop => {
          const isActive = shop.id === activeShopId;
          const statusMeta = getShopStatusMeta(shop.status);
          const hours = `${formatTimeHHMM(shop.opening_time)} – ${formatTimeHHMM(
            shop.closing_time
          )}`;

          return (
            <Card
              key={shop.id}
              highlighted={isActive}
              onPress={() => onSelectShop(shop.id)}
              style={[
                styles.shopCard,
                isActive && { borderColor: theme.colors.accent, borderWidth: 1.5 }
              ]}
            >
              <View style={styles.headerRow}>
                <View style={styles.titleWrap}>
                  <AppText variant="subheading" weight="700" numberOfLines={1}>
                    {shop.name}
                  </AppText>
                  {isActive ? <StatusPill label="ACTIVE" tone="accent" /> : null}
                </View>
                <StatusPill label={statusMeta.label} tone={statusMeta.tone} />
              </View>

              <AppText variant="caption" color="secondary" numberOfLines={2}>
                {shop.address}
              </AppText>
              <AppText variant="caption" color="muted">
                {shop.phone ? `${shop.phone} • ` : ''}Hours: {hours} • Queue:{' '}
                {shop.is_queue_paused ? 'Paused' : 'Open'}
              </AppText>

              <View style={styles.editWrap}>
                <Button
                  label="Edit shop details"
                  variant="outline"
                  size="sm"
                  icon="create-outline"
                  onPress={() => onOpenEditShop(shop)}
                />
              </View>
            </Card>
          );
        })}
      </View>
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  listGap: {
    gap: 10
  },
  shopCard: {
    gap: 6
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  titleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  editWrap: {
    alignSelf: 'flex-start',
    marginTop: 4
  }
});
