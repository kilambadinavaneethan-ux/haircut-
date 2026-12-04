import React from 'react';
import { StyleSheet, View } from 'react-native';
import { formatEstimatedWaitDisplay } from '@quickcut/shared';
import { Chip, ErrorBanner, SegmentedControl, StatusPill } from '@quickcut/ui';
import type { ShopWithQueueInfo } from '../../utils/geo';

export type ShopDetailTabKey = 'services' | 'queue' | 'info';

interface ShopDetailHeaderProps {
  shop: ShopWithQueueInfo;
  queueLength: number;
  estimatedWaitMinutes: number;
  activeTab: ShopDetailTabKey;
  onChangeTab: (tab: ShopDetailTabKey) => void;
  errorMsg: string | null;
  onRetry: () => void;
}

export function ShopDetailHeader({
  shop,
  queueLength,
  estimatedWaitMinutes,
  activeTab,
  onChangeTab,
  errorMsg,
  onRetry
}: ShopDetailHeaderProps) {
  const tabOptions = [
    { key: 'services' as const, label: 'Services' },
    { key: 'queue' as const, label: `Queue (${queueLength})` },
    { key: 'info' as const, label: 'Shop Info' }
  ];

  return (
    <View style={styles.heroMeta}>
      <View style={styles.badgeRow}>
        <StatusPill
          label={shop.is_queue_paused ? 'Queue Paused' : 'Open'}
          tone={shop.is_queue_paused ? 'warning' : 'success'}
          icon={shop.is_queue_paused ? 'pause' : 'checkmark-circle'}
        />
        <Chip
          label={`${queueLength} in line`}
          icon="people-outline"
          onPress={() => onChangeTab('queue')}
        />
        <Chip
          label={formatEstimatedWaitDisplay(estimatedWaitMinutes)}
          icon="time-outline"
          onPress={() => onChangeTab('queue')}
        />
      </View>

      <SegmentedControl options={tabOptions} value={activeTab} onChange={onChangeTab} />

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={onRetry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  heroMeta: {
    gap: 12,
    marginBottom: 16
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8
  }
});
