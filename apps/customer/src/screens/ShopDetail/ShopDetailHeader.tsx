import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type Barber,
  getApprovedSalonCoverUrl,
  getApprovedSalonLogoUrl,
  getSalonTypeBadge,
  type ShopOpenEvaluation
} from '@quickcut/shared';
import {
  AppText,
  ErrorBanner,
  FullscreenImageViewer,
  SalonCoverPhoto,
  SalonLogo,
  useTheme
} from '@quickcut/ui';
import { formatCompactDistance, formatShortTime12h } from '../../utils/discoveryFilters';
import type { ShopWithQueueInfo } from '../../utils/geo';
import { ShopBarbersQueueSection } from './ShopBarbersQueueSection';

export type ShopDetailTabKey = 'services' | 'reviews' | 'analysis' | 'info';

export const SHOP_DETAIL_TABS: readonly { key: ShopDetailTabKey; label: string }[] = [
  { key: 'services', label: 'Services' },
  { key: 'reviews', label: 'Reviews' },
  { key: 'analysis', label: 'Analysis' },
  { key: 'info', label: 'Info' }
];

export const COMPACT_HEADER_HEIGHT = 60;
export const STICKY_TABS_HEIGHT = 46;

function buildQueueSummaryLine(params: {
  shop: ShopWithQueueInfo;
  openEvaluation: ShopOpenEvaluation;
  queueLength: number | null;
  estimatedWaitMinutes: number;
}): string {
  const { shop, openEvaluation, queueLength, estimatedWaitMinutes } = params;
  if (
    !openEvaluation.withinHours ||
    openEvaluation.reason === 'holiday' ||
    openEvaluation.reason === 'emergency_closed' ||
    openEvaluation.reason === 'unapproved'
  ) {
    return `Live queue closed · Opens at ${formatShortTime12h(shop.opening_time)}`;
  }
  if (openEvaluation.reason === 'paused') {
    return queueLength == null ? 'Queue paused right now' : `${queueLength} waiting · Queue paused`;
  }
  if (queueLength == null || estimatedWaitMinutes < 0) {
    return shop.stale ? 'Queue offline · Pull to refresh later' : 'Queue status unavailable';
  }
  if (estimatedWaitMinutes < 5) {
    return `${queueLength} waiting · Ready in under 5 minutes`;
  }
  return `${queueLength} waiting · Est. ${estimatedWaitMinutes} mins wait`;
}

function buildCompactWaitLine(params: {
  shop: ShopWithQueueInfo;
  openEvaluation: ShopOpenEvaluation;
  queueLength: number | null;
  estimatedWaitMinutes: number;
}): string {
  const { shop, openEvaluation, queueLength, estimatedWaitMinutes } = params;
  if (!openEvaluation.isOpen) {
    return openEvaluation.reason === 'paused'
      ? 'Queue paused'
      : `Closed · Opens ${formatShortTime12h(shop.opening_time)}`;
  }
  if (queueLength == null || estimatedWaitMinutes < 0) {
    return shop.stale ? 'Queue offline' : `Open until ${formatShortTime12h(shop.closing_time)}`;
  }
  return estimatedWaitMinutes < 5
    ? `${queueLength} waiting · < 5 min wait`
    : `${queueLength} waiting · ~${estimatedWaitMinutes} min wait`;
}

interface ShopDetailTabsProps {
  activeTab: ShopDetailTabKey;
  onChangeTab: (tab: ShopDetailTabKey) => void;
}

export function ShopDetailTabs({ activeTab, onChangeTab }: ShopDetailTabsProps) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.tabRow,
        {
          backgroundColor: theme.colors.surface,
          borderBottomColor: theme.colors.borderSubtle
        }
      ]}
    >
      {SHOP_DETAIL_TABS.map(tab => {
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
              numberOfLines={1}
            >
              {tab.label}
            </AppText>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

interface ShopDetailCompactHeaderProps {
  shop: ShopWithQueueInfo;
  favourite: boolean;
  openEvaluation: ShopOpenEvaluation;
  queueLength: number | null;
  estimatedWaitMinutes: number;
  onToggleFavourite: (shopId: string) => void;
  onClose: () => void;
}

export function ShopDetailCompactHeader({
  shop,
  favourite,
  openEvaluation,
  queueLength,
  estimatedWaitMinutes,
  onToggleFavourite,
  onClose
}: ShopDetailCompactHeaderProps) {
  const theme = useTheme();
  const logoUrl = getApprovedSalonLogoUrl(shop);
  const subtitle = buildCompactWaitLine({
    shop,
    openEvaluation,
    queueLength,
    estimatedWaitMinutes
  });

  return (
    <View
      style={[
        styles.compactBar,
        {
          backgroundColor: theme.colors.surface,
          borderBottomColor: theme.colors.borderSubtle
        }
      ]}
    >
      <TouchableOpacity
        onPress={onClose}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel="Close salon details"
        style={[styles.compactIconBtn, { backgroundColor: theme.colors.surfaceMuted }]}
      >
        <Ionicons name="close" size={19} color={theme.colors.text} />
      </TouchableOpacity>

      <SalonLogo name={shop.name} uri={logoUrl} size={34} />

      <View style={styles.compactTitleCol}>
        <AppText variant="body" weight="800" numberOfLines={1} color="primary">
          {shop.name}
        </AppText>
        <AppText variant="micro" weight="600" numberOfLines={1} color="secondary">
          {subtitle}
        </AppText>
      </View>

      <TouchableOpacity
        onPress={() => onToggleFavourite(shop.id)}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel={favourite ? 'Remove from favourites' : 'Save to favourites'}
        accessibilityState={{ selected: favourite }}
        style={styles.compactIconBtn}
      >
        <Ionicons
          name={favourite ? 'heart' : 'heart-outline'}
          size={20}
          color={favourite ? theme.colors.status.danger.solid : theme.colors.text}
        />
      </TouchableOpacity>
    </View>
  );
}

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
  /** Set false when tabs are rendered separately as a sticky bar in SalonDetailBottomSheet. */
  showTabs?: boolean;
}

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
  onRetry,
  showTabs = true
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

  const queueLine = buildQueueSummaryLine({
    shop,
    openEvaluation,
    queueLength,
    estimatedWaitMinutes
  });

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
              style={[
                styles.coverIconBtn,
                theme.mode === 'dark'
                  ? {
                      backgroundColor: 'rgba(36, 25, 20, 0.88)',
                      borderWidth: 1,
                      borderColor: 'rgba(228, 186, 104, 0.4)'
                    }
                  : null
              ]}
            >
              <Ionicons
                name="close"
                size={20}
                color={theme.mode === 'dark' ? '#FFF8EF' : '#211C18'}
              />
            </TouchableOpacity>
            <View style={styles.coverRightActions}>
              {approvedCoverUrl ? (
                <TouchableOpacity
                  onPress={() => setCoverViewerOpen(true)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Expand shop photo"
                  style={[
                    styles.coverIconBtn,
                    theme.mode === 'dark'
                      ? {
                          backgroundColor: 'rgba(36, 25, 20, 0.88)',
                          borderWidth: 1,
                          borderColor: 'rgba(228, 186, 104, 0.4)'
                        }
                      : null
                  ]}
                >
                  <Ionicons
                    name="expand-outline"
                    size={18}
                    color={theme.mode === 'dark' ? '#FFF8EF' : '#211C18'}
                  />
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                onPress={() => onToggleFavourite(shop.id)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={favourite ? 'Remove from favourites' : 'Save to favourites'}
                accessibilityState={{ selected: favourite }}
                style={[
                  styles.coverIconBtn,
                  theme.mode === 'dark'
                    ? {
                        backgroundColor: 'rgba(36, 25, 20, 0.88)',
                        borderWidth: 1,
                        borderColor: 'rgba(228, 186, 104, 0.4)'
                      }
                    : null
                ]}
              >
                <Ionicons
                  name={favourite ? 'heart' : 'heart-outline'}
                  size={20}
                  color={
                    favourite
                      ? theme.colors.status.danger.solid
                      : theme.mode === 'dark'
                        ? '#FFF8EF'
                        : '#211C18'
                  }
                />
              </TouchableOpacity>
            </View>
          </View>
        </SalonCoverPhoto>
      </TouchableOpacity>

      {/* Salon Name (leaves room for overlapping logo when cover photo exists) */}
      <View style={[styles.row1, approvedCoverUrl && styles.nameOverlapOffset]}>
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

      {/* Salon Address */}
      <AppText variant="caption" color="secondary" numberOfLines={2} style={styles.addressText}>
        {shop.address}
      </AppText>

      {/* Open Status · Type · Distance */}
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

      {/* Tappable Live Queue Summary -> Expands Queue Info */}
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

      {showTabs ? <ShopDetailTabs activeTab={activeTab} onChangeTab={onChangeTab} /> : null}

      {errorMsg ? (
        <View style={styles.errorWrap}>
          <ErrorBanner message={errorMsg} retryLabel="Retry" onRetry={onRetry} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 6,
    paddingBottom: 6
  },
  row1: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  nameOverlapOffset: {
    marginTop: 26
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
  coverRightActions: {
    flexDirection: 'row',
    gap: 8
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
    minHeight: STICKY_TABS_HEIGHT
  },
  tabBtn: {
    flex: 1,
    minHeight: STICKY_TABS_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent'
  },
  compactBar: {
    minHeight: COMPACT_HEADER_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  compactIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center'
  },
  compactTitleCol: {
    flex: 1,
    minWidth: 0
  },
  errorWrap: {
    marginTop: 8
  }
});
