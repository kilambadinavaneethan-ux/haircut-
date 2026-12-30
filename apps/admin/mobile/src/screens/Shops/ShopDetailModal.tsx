import React from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import {
  callSupabaseRpc,
  formatShopTime12h,
  getSalonTypeBadge,
  type Language,
  Shop
} from '@quickcut/shared';
import {
  AppText,
  Button,
  DetailRow,
  ModalSheet,
  StatusPill,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import { ShopDetailStats } from '../../constants/admin';
import { type ShopDetailSectionKey } from './ShopManageSheet';
import { hasValidShopCoordinates, tShops } from './shopFilters';

interface ShopDetailModalProps {
  shop: Shop | null;
  detailStats: ShopDetailStats | null;
  loadingDetail: boolean;
  initialSection?: ShopDetailSectionKey;
  lang?: Language;
  onClose: () => void;
  onManage: (shop: Shop) => void;
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatRupees(paise: number): string {
  return `₹${(paise / 100).toFixed(2)}`;
}

function formatDate(iso?: string | null): string {
  if (!iso) return 'Unknown';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function ShopDetailModal({
  shop,
  detailStats,
  loadingDetail,
  lang = 'en',
  onClose,
  onManage
}: ShopDetailModalProps) {
  const theme = useTheme();

  if (!shop) {
    return (
      <ModalSheet visible={false} onClose={onClose} title="Salon Details">
        <View />
      </ModalSheet>
    );
  }

  const photoUrl = shop.photos?.[0] || shop.logo_url || null;
  const hasCoords = hasValidShopCoordinates(shop);
  const holidaysText =
    Array.isArray(shop.weekly_holidays) && shop.weekly_holidays.length > 0
      ? shop.weekly_holidays
          .map(d => WEEKDAY_NAMES[d] ?? String(d))
          .filter(Boolean)
          .join(', ')
      : 'None';

  const statusTone =
    shop.status === 'approved' ? 'success' : shop.status === 'suspended' ? 'danger' : 'warning';

  const locationParts = [shop.address, shop.city, shop.district].filter(Boolean).join(', ');

  return (
    <ModalSheet
      visible={!!shop}
      onClose={onClose}
      title={shop.name}
      subtitle={`ID: ${shop.id.slice(0, 8)}… · ${shop.status.toUpperCase()}`}
      footer={
        <View style={styles.footerRow}>
          <Button
            label={tShops('manage_salon', lang)}
            variant="primary"
            onPress={() => {
              onClose();
              onManage(shop);
            }}
            style={styles.footerBtn}
          />
        </View>
      }
    >
      {photoUrl ? (
        <Image source={{ uri: photoUrl }} style={styles.heroPhoto} resizeMode="cover" />
      ) : null}

      <View style={styles.statusRow}>
        <StatusPill label={shop.status.toUpperCase()} tone={statusTone} />
        <StatusPill
          label={shop.is_queue_paused ? 'QUEUE PAUSED' : 'QUEUE ACTIVE'}
          tone={shop.is_queue_paused ? 'warning' : 'success'}
        />
      </View>

      {shop.pending_salon_type ? (
        <View
          style={[
            styles.pendingTypeBox,
            { backgroundColor: theme.colors.accentSoft, borderColor: theme.colors.accentBorder }
          ]}
        >
          <AppText variant="caption" weight="700" color="accent">
            Pending salon type change →{' '}
            {getSalonTypeBadge(shop.pending_salon_type, lang).localizedLabel}
          </AppText>
          <View style={styles.pendingActions}>
            <Button
              label="Approve Type"
              variant="accent"
              size="sm"
              onPress={async () => {
                const { error } = await callSupabaseRpc('admin_approve_salon_type', {
                  p_shop_id: shop.id,
                  p_approved: true,
                  p_salon_type: shop.pending_salon_type,
                  p_note: 'Approved by admin mobile'
                });
                if (error) {
                  trimlyAlert('Error', 'Could not approve salon type change.');
                } else {
                  trimlyAlert('Approved', 'Salon type updated.');
                  onClose();
                }
              }}
              style={styles.footerBtn}
            />
            <Button
              label="Reject"
              variant="outline"
              size="sm"
              onPress={async () => {
                const { error } = await callSupabaseRpc('admin_approve_salon_type', {
                  p_shop_id: shop.id,
                  p_approved: false,
                  p_note: 'Rejected by admin mobile'
                });
                if (!error) onClose();
              }}
              style={styles.footerBtn}
            />
          </View>
        </View>
      ) : null}

      {/* SALON INFORMATION */}
      <AppText variant="caption" weight="700" color="secondary" style={styles.sectionHeader}>
        SALON INFORMATION
      </AppText>
      <DetailRow label="Salon Name" value={shop.name} />
      <DetailRow label="Salon ID" value={shop.id} />
      <DetailRow
        label="Salon Type"
        value={
          shop.salon_type
            ? getSalonTypeBadge(shop.salon_type, lang).localizedLabel
            : 'Unclassified (Setup pending)'
        }
      />
      <DetailRow label="Approval Status" value={shop.status.toUpperCase()} />
      <DetailRow label="Registered On" value={formatDate(shop.created_at)} />
      <DetailRow label="Address" value={locationParts || 'Not set'} />
      <DetailRow label="Phone" value={shop.phone || 'Not set'} />
      <DetailRow
        label="GPS Configuration"
        value={
          hasCoords
            ? `${shop.latitude!.toFixed(5)}, ${shop.longitude!.toFixed(5)}`
            : 'Missing GPS location'
        }
      />
      <DetailRow
        label="Opening Hours"
        value={`${formatShopTime12h(shop.opening_time)} – ${formatShopTime12h(shop.closing_time)}`}
      />
      <DetailRow
        label="Weekly Holidays"
        value={holidaysText}
        isLast={!detailStats && !loadingDetail}
      />
      {detailStats && detailStats.facilities.length > 0 ? (
        <DetailRow label="Facilities" value={detailStats.facilities.join(', ')} />
      ) : null}

      {loadingDetail ? (
        <ActivityIndicator size="small" color={theme.colors.accent} style={styles.loader} />
      ) : detailStats ? (
        <>
          {/* OWNER INFORMATION */}
          <AppText variant="caption" weight="700" color="secondary" style={styles.sectionHeader}>
            OWNER INFORMATION
          </AppText>
          <DetailRow label="Owner Name" value={detailStats.ownerName} />
          <DetailRow label="Owner ID" value={shop.owner_id} />
          <DetailRow label="Authorized Contact" value={detailStats.ownerPhone || 'Not set'} />
          <DetailRow label="Owned Salons" value={String(detailStats.ownedSalonsCount)} />

          {/* STAFF INFORMATION */}
          <AppText variant="caption" weight="700" color="secondary" style={styles.sectionHeader}>
            STAFF & SERVICES
          </AppText>
          <DetailRow
            label="Menu Services"
            value={`${detailStats.servicesActive} active / ${detailStats.servicesTotal} total`}
          />
          <DetailRow label="Registered Staff" value={String(detailStats.staffCount)} />
          <DetailRow label="Available Staff" value={String(detailStats.availableStaffCount)} />
          <DetailRow label="Staff on Break" value={String(detailStats.onBreakStaffCount)} />
          <DetailRow label="Currently Serving" value={String(detailStats.servingStaffCount)} />
          {shop.number_of_chairs != null ? (
            <DetailRow label="Chairs" value={String(shop.number_of_chairs)} />
          ) : null}

          {/* QUEUE INFORMATION */}
          <AppText variant="caption" weight="700" color="secondary" style={styles.sectionHeader}>
            QUEUE INFORMATION
          </AppText>
          <DetailRow label="Waiting Customers" value={String(detailStats.waitingCount)} />
          <DetailRow label="In Service" value={String(detailStats.inServiceCount)} />
          <DetailRow label="Completed Today" value={String(detailStats.completedTodayCount)} />
          <DetailRow label="Completed (Last 30d)" value={String(detailStats.completed30d)} />
          <DetailRow label="Online Bookings" value={String(detailStats.onlineBookingsCount)} />
          <DetailRow label="Walk-in Customers" value={String(detailStats.walkInCount)} />
          <DetailRow label="Active Appointments" value={String(detailStats.appointmentsCount)} />
          {detailStats.avgWaitMinutes != null ? (
            <DetailRow label="Avg Wait Time" value={`${detailStats.avgWaitMinutes} min`} />
          ) : null}

          {/* FINANCIAL INFORMATION */}
          {detailStats.pendingSettlementPaise > 0 ||
          detailStats.settledPaise > 0 ||
          detailStats.disputeStatus ? (
            <>
              <AppText
                variant="caption"
                weight="700"
                color="secondary"
                style={styles.sectionHeader}
              >
                FINANCIAL INFORMATION
              </AppText>
              <DetailRow
                label="Pending Settlement"
                value={formatRupees(detailStats.pendingSettlementPaise)}
              />
              <DetailRow label="Settled Amount" value={formatRupees(detailStats.settledPaise)} />
              {detailStats.disputeStatus ? (
                <DetailRow label="Dispute Status" value={detailStats.disputeStatus} isLast />
              ) : null}
            </>
          ) : null}
        </>
      ) : null}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  heroPhoto: {
    width: '100%',
    height: 140,
    borderRadius: 12,
    marginBottom: 12
  },
  statusRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8
  },
  pendingTypeBox: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
    marginBottom: 8
  },
  pendingActions: {
    flexDirection: 'row',
    gap: 8
  },
  sectionHeader: {
    marginTop: 14,
    marginBottom: 4
  },
  loader: {
    marginVertical: 16
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10
  },
  footerBtn: {
    flex: 1,
    minHeight: 48
  }
});
