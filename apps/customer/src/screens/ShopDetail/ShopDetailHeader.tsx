import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type Barber,
  getApprovedSalonCoverUrl,
  getSalonTypeBadge,
  type ShopOpenEvaluation
} from '@quickcut/shared';
import {
  AppText,
  ErrorBanner,
  FullscreenImageViewer,
  SalonCoverPhoto,
  useTheme
} from '@quickcut/ui';
import { formatCompactDistance, formatShortTime12h } from '../../utils/discoveryFilters';
import type { ShopWithQueueInfo } from '../../utils/geo';
import { ShopBarbersQueueSection } from './ShopBarbersQueueSection';

export type ShopDetailTabKey = 'services' | 'reviews' | 'analysis' | 'info';

interface ShopDetailHeaderProps {
  shop: ShopWithQueueInfo;
  favourite: boolean;
  onToggleFavourite: (shopId: string) => void;
  onClose: () => void;
  openEvaluation: ShopOpenEvaluation;
  queueLength: number | null;
  estimatedWaitMinutes: number;
  barbers: Barber[];
  distanceKm?: number | null;
  distanceUnit?: 'km' | 'mi';
  activeTab: ShopDetailTabKey;
  onChangeTab: (tab: ShopDetailTabKey) => void;
  errorMsg: string | null;
  onRetry: () => void;
}

const TABS: readonly { key: ShopDetailTabKey; label: string }[] = [
  { key: 'services', label: 'Services' },
  { key: 'reviews', label: 'Reviews' },
  { key: 'analysis', label: 'Analysis' },
  { key: 'info', label: 'Info' }
];

export function ShopDetailHeader({
  shop,
  favourite,
  onToggleFavourite,
  onClose,
  openEvaluation,
  queueLength,
  estimatedWaitMinutes,
  barbers,
  distanceKm = null,
  distanceUnit = 'km',
  activeTab,
  onChangeTab,
  errorMsg,
  onRetry
}: ShopDetailHeaderProps) {
  const theme = useTheme();
  const [queueExpanded, setQueueExpanded] = useState(false);
  const [coverViewerOpen, setCoverViewerOpen] = useState(false);
  const approvedCoverUrl = getApprovedSalonCoverUrl(shop);

  const typeLabel = getSalonTypeBadge(shop.salon_type, 'en').shortLabel;
  const distText = formatCompactDistance(distanceKm, distanceUnit);

  const statusText =
    openEvaluation.reason === 'emergency_closed'
      ? 'Closed today'
      : openEvaluation.reason === 'holiday'
        ? 'Holiday · Closed'
        : openEvaluation.reason === 'paused'
          ? 'Queue Paused'
          : openEvaluation.reason === 'queue_full'
            ? 'Queue Full'
            : openEvaluation.isOpen
              ? `Open until ${formatShortTime12h(shop.closing_time)}`
              : `Closed · Opens at ${formatShortTime12h(shop.opening_time)}`;

  const statusRowParts = [statusText, typeLabel, distText ? `${distText} away` : null].filter(
    Boolean
  );

  let queueLine: string;
  if (
    !openEvaluation.withinHours ||
    openEvaluation.reason === 'holiday' ||
    openEvaluation.reason === 'emergency_closed' ||
    openEvaluation.reason === 'unapproved'
  ) {
    queueLine = `Live queue closed · Opens at ${formatShortTime12h(shop.opening_time)}`;
  } else if (openEvaluation.reason === 'paused') {
    queueLine =
      queueLength == null ? 'Queue paused right now' : `${queueLength} waiting · Queue paused`;
  } else if (queueLength == null || estimatedWaitMinutes < 0) {
    queueLine = shop.stale ? 'Queue offline · Pull to refresh later' : 'Queue status unavailable';
  } else if (estimatedWaitMinutes < 5) {
    queueLine = `${queueLength} waiting · Ready in under 5 minutes`;
  } else {
    queueLine = `${queueLength} waiting · Est. ${estimatedWaitMinutes} mins wait`;
  }

  return (
    <View style={styles.wrap}>
      {/* Landscape Shop Cover Photo + Overlapping Circular Salon Logo */}
      <TouchableOpacity
        activeOpacity={approvedCoverUrl ? 0.92 : 1}
        disabled={!approvedCoverUrl}
        onPress={() => approvedCoverUrl && setCoverViewerOpen(true)}
        accessibilityRole={approvedCoverUrl ? 'button' : 'none'}
        accessibilityLabel={approvedCoverUrl ? 'View full shop cover photo' : undefined}
      >
        <SalonCoverPhoto
          name={shop.name}
          logoUrl={shop.logo_url}
          logoPath={shop.logo_path}
          logoStatus={shop.logo_status}
          coverUrl={shop.cover_photo_url}
          coverPath={shop.cover_photo_path}
          coverStatus={shop.cover_photo_status}
          height={188}
          logoSize={68}
          borderRadius={18}
        >
          <View style={styles.coverTopActions}>
            <TouchableOpacity
              onPress={onClose}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Close salon details"
              style={styles.coverIconBtn}
            >
              <Ionicons name="close" size={20} color="#211C18" />
            </TouchableOpacity>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {approvedCoverUrl ? (
                <TouchableOpacity
                  onPress={() => setCoverViewerOpen(true)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Expand shop photo"
                  style={styles.coverIconBtn}
                >
                  <Ionicons name="expand-outline" size={18} color="#211C18" />
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                onPress={() => onToggleFavourite(shop.id)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={favourite ? 'Remove from favourites' : 'Save to favourites'}
                accessibilityState={{ selected: favourite }}
                style={styles.coverIconBtn}
              >
                <Ionicons
                  name={favourite ? 'heart' : 'heart-outline'}
                  size={20}
                  color={favourite ? theme.colors.status.danger.solid : '#211C18'}
                />
              </TouchableOpacity>
            </View>
          </View>
        </SalonCoverPhoto>
      </TouchableOpacity>

      {/* Salon Name (leaves room for overlapping logo when cover photo exists) */}
      <View style={[styles.row1, approvedCoverUrl && { marginTop: 26 }]}>
        <AppText variant="heading" weight="800" numberOfLines={2} style={styles.salonName}>
          {shop.name}
        </AppText>
      </View>

      <FullscreenImageViewer
        visible={coverViewerOpen}
        uri={approvedCoverUrl}
        title={shop.name}
        onClose={() => setCoverViewerOpen(false)}
      />

      {/* Row 2: Salon Address */}
      <AppText variant="caption" color="secondary" numberOfLines={2} style={styles.addressText}>
        {shop.address}
      </AppText>

      {/* Row 3: Open Status · Type · Distance */}
      <View style={styles.row3}>
        <View
          style={[
            styles.statusDot,
            {
              backgroundColor:
                openEvaluation.reason === 'paused' || openEvaluation.reason === 'queue_full'
                  ? theme.colors.status.warning.solid
                  : openEvaluation.isOpen
                    ? theme.colors.status.success.solid
                    : theme.colors.status.danger.solid
            }
          ]}
        />
        <AppText
          variant="caption"
          weight="600"
          color="primary"
          numberOfLines={1}
          style={styles.flex1}
        >
          {statusRowParts.join(' · ')}
        </AppText>
      </View>

      {/* Row 4: Tappable Live Queue Summary -> Expands Queue Info */}
      <TouchableOpacity
        onPress={() => setQueueExpanded(prev => !prev)}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel="Toggle live queue details"
        accessibilityState={{ expanded: queueExpanded }}
        style={[
          styles.queueRow,
          {
            backgroundColor:
              shop.stale && openEvaluation.isOpen
                ? theme.colors.status.warning.bg
                : theme.colors.surfaceMuted,
            borderRadius: theme.radius.sm
          }
        ]}
      >
        <Ionicons
          name={shop.stale && openEvaluation.isOpen ? 'cloud-offline-outline' : 'people-outline'}
          size={15}
          color={
            shop.stale && openEvaluation.isOpen
              ? theme.colors.status.warning.text
              : theme.colors.ink
          }
        />
        <AppText
          variant="caption"
          weight="600"
          color={shop.stale && openEvaluation.isOpen ? 'warning' : 'secondary'}
          numberOfLines={1}
          style={styles.flex1}
        >
          {queueLine}
        </AppText>
        <Ionicons
          name={queueExpanded ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={theme.colors.textMuted}
        />
      </TouchableOpacity>

      {queueExpanded ? (
        <View style={styles.expandedQueueWrap}>
          <ShopBarbersQueueSection
            queueLength={openEvaluation.withinHours ? queueLength : null}
            estimatedWaitMinutes={openEvaluation.withinHours ? estimatedWaitMinutes : -1}
            barbers={barbers}
          />
        </View>
      ) : null}

      {/* Minimal Underline 3-Tab Navigation: Services | Reviews | Info */}
      <View style={[styles.tabRow, { borderBottomColor: theme.colors.borderSubtle }]}>
        {TABS.map(tab => {
          const isActive = activeTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              onPress={() => onChangeTab(tab.key)}
              activeOpacity={0.8}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              style={[
                styles.tabBtn,
                isActive && {
                  borderBottomColor: theme.colors.ink,
                  borderBottomWidth: 2.5
                }
              ]}
            >
              <AppText
                variant="body"
                weight={isActive ? '800' : '600'}
                color={isActive ? 'ink' : 'muted'}
              >
                {tab.label}
              </AppText>
            </TouchableOpacity>
          );
        })}
      </View>

      {errorMsg ? (
        <View style={styles.errorWrap}>
          <ErrorBanner message={errorMsg} onRetry={onRetry} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 6
  },
  row1: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  coverTopActions: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  coverIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  salonName: {
    flex: 1
  },
  iconActionBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center'
  },
  addressText: {
    marginTop: -2
  },
  row3: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4
  },
  flex1: {
    flex: 1
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 40,
    marginTop: 2
  },
  expandedQueueWrap: {
    paddingVertical: 8
  },
  tabRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    marginTop: 4
  },
  tabBtn: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent'
  },
  errorWrap: {
    marginTop: 8
  }
});
