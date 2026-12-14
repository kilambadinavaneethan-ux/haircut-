import React from 'react';
import { StyleSheet, View } from 'react-native';
import { formatEstimatedWaitDisplay, type ShopOpenEvaluation } from '@quickcut/shared';
import { Chip, ErrorBanner, SalonTypeBadge, SegmentedControl, StatusPill } from '@quickcut/ui';
import { formatTime12h, type ShopWithQueueInfo } from '../../utils/geo';

export type ShopDetailTabKey = 'services' | 'stylists' | 'queue' | 'reviews' | 'info';

interface ShopDetailHeaderProps {
  shop: ShopWithQueueInfo;
  openEvaluation: ShopOpenEvaluation;
  queueLength: number | null;
  estimatedWaitMinutes: number;
  activeTab: ShopDetailTabKey;
  onChangeTab: (tab: ShopDetailTabKey) => void;
  errorMsg: string | null;
  onRetry: () => void;
}

export function ShopDetailHeader({
  shop,
  openEvaluation,
  queueLength,
  estimatedWaitMinutes,
  activeTab,
  onChangeTab,
  errorMsg,
  onRetry
}: ShopDetailHeaderProps) {
  const showLiveEstimates =
    openEvaluation.withinHours &&
    openEvaluation.reason !== 'holiday' &&
    openEvaluation.reason !== 'emergency_closed' &&
    openEvaluation.reason !== 'unapproved';

  const tabOptions = [
    { key: 'services' as const, label: 'Services' },
    { key: 'stylists' as const, label: 'Stylists' },
    {
      key: 'queue' as const,
      label: showLiveEstimates ? `Queue (${queueLength ?? '—'})` : 'Queue'
    },
    { key: 'reviews' as const, label: 'Reviews' },
    { key: 'info' as const, label: 'Info' }
  ];

  const pillTone =
    openEvaluation.reason === 'emergency_closed' || openEvaluation.reason === 'unapproved'
      ? 'danger'
      : openEvaluation.reason === 'paused' || openEvaluation.reason === 'queue_full'
        ? 'warning'
        : openEvaluation.isOpen
          ? 'success'
          : 'neutral';

  const pillLabel =
    openEvaluation.reason === 'paused'
      ? 'Queue Paused'
      : openEvaluation.reason === 'emergency_closed'
        ? 'Closed Today'
        : openEvaluation.reason === 'holiday'
          ? 'Holiday · Closed'
          : openEvaluation.reason === 'queue_full'
            ? 'Queue Full'
            : openEvaluation.isOpen
              ? `Open till ${formatTime12h(shop.closing_time)}`
              : `Closed · opens ${formatTime12h(shop.opening_time)}`;

  const pillIcon =
    openEvaluation.reason === 'paused'
      ? 'pause'
      : openEvaluation.isOpen
        ? 'checkmark-circle'
        : 'time-outline';

  return (
    <View style={styles.heroMeta}>
      <View style={styles.badgeRow}>
        <SalonTypeBadge salonType={shop.salon_type} />
        <StatusPill label={pillLabel} tone={pillTone} icon={pillIcon} />
        <Chip
          label={
            openEvaluation.withinHours
              ? `Closes ${formatTime12h(shop.closing_time)}`
              : `Hours ${formatTime12h(shop.opening_time)} – ${formatTime12h(shop.closing_time)}`
          }
          icon="moon-outline"
          onPress={() => onChangeTab('info')}
        />
        {showLiveEstimates ? (
          <>
            <Chip
              label={queueLength == null ? 'Queue unavailable' : `${queueLength} in line`}
              icon="people-outline"
              onPress={() => onChangeTab('queue')}
            />
            <Chip
              label={
                queueLength == null
                  ? 'Wait unknown'
                  : formatEstimatedWaitDisplay(estimatedWaitMinutes)
              }
              icon="time-outline"
              onPress={() => onChangeTab('queue')}
            />
          </>
        ) : null}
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
