import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Shop } from '@quickcut/shared';
import { Button, DetailRow, ModalSheet, useTheme } from '@quickcut/ui';
import { ShopDetailStats } from '../../constants/admin';

interface ShopDetailModalProps {
  shop: Shop | null;
  detailStats: ShopDetailStats | null;
  loadingDetail: boolean;
  onClose: () => void;
  onApproveShop: (shop: Shop) => Promise<void>;
  onSuspendShop: (shop: Shop) => void;
  onToggleEmergencyPause: (shop: Shop) => Promise<void>;
}

export function ShopDetailModal({
  shop,
  detailStats,
  loadingDetail,
  onClose,
  onApproveShop,
  onSuspendShop,
  onToggleEmergencyPause
}: ShopDetailModalProps) {
  const theme = useTheme();

  return (
    <ModalSheet
      visible={!!shop}
      onClose={onClose}
      title={shop?.name || 'Shop Details'}
      subtitle={shop ? `Status: ${shop.status.toUpperCase()}` : undefined}
      footer={
        shop ? (
          <View style={styles.sheetActions}>
            {shop.status !== 'approved' ? (
              <Button
                label={shop.status === 'suspended' ? 'Reinstate Shop' : 'Approve Shop'}
                variant="accent"
                onPress={() => {
                  void onApproveShop(shop);
                  onClose();
                }}
                style={styles.actionBtn}
              />
            ) : (
              <Button
                label="Suspend Shop"
                variant="danger"
                onPress={() => {
                  onClose();
                  onSuspendShop(shop);
                }}
                style={styles.actionBtn}
              />
            )}

            <Button
              label={shop.is_queue_paused ? 'Resume Queue' : 'Pause Queue'}
              variant="outline"
              onPress={() => void onToggleEmergencyPause(shop)}
              style={styles.actionBtn}
            />
          </View>
        ) : undefined
      }
    >
      {shop ? (
        <>
          <DetailRow label="Status" value={shop.status.toUpperCase()} />
          <DetailRow label="Address" value={shop.address} />
          <DetailRow label="Shop Phone" value={shop.phone || 'Not set'} />
          <DetailRow
            label="Hours"
            value={`${shop.opening_time.slice(0, 5)} – ${shop.closing_time.slice(0, 5)}`}
          />
          <DetailRow label="Queue Status" value={shop.is_queue_paused ? 'Paused' : 'Open'} />
          <DetailRow
            label="Location"
            value={
              shop.latitude != null && shop.longitude != null
                ? `Coordinates set (${shop.latitude.toFixed(4)}, ${shop.longitude.toFixed(4)})`
                : 'Location missing'
            }
            isLast={!loadingDetail && !detailStats}
          />

          {loadingDetail ? (
            <ActivityIndicator size="small" color={theme.colors.ink} style={styles.loader} />
          ) : detailStats ? (
            <>
              <DetailRow
                label="Owner"
                value={
                  detailStats.ownerName +
                  (detailStats.ownerPhone ? ` • ${detailStats.ownerPhone}` : '')
                }
              />
              <DetailRow
                label="Menu Services"
                value={`${detailStats.servicesActive} active / ${detailStats.servicesTotal} total`}
              />
              <DetailRow label="Staff Chairs" value={String(detailStats.staffCount)} />
              <DetailRow
                label="Completed (Last 30d)"
                value={String(detailStats.completed30d)}
                isLast
              />
            </>
          ) : null}
        </>
      ) : null}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  loader: {
    marginVertical: 14
  },
  sheetActions: {
    flexDirection: 'row',
    gap: 10
  },
  actionBtn: {
    flex: 1
  }
});
