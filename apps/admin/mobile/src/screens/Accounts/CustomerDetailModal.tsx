import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { classifyCustomerGender, Profile } from '@quickcut/shared';
import { AppText, Avatar, Button, Card, ModalSheet, StatusPill, useTheme } from '@quickcut/ui';
import { accessLabel } from '../../../../governance';
import {
  CustomerAccountDetailStats,
  fetchCustomerAccountDetails
} from '../../services/adminAccountsService';

interface CustomerDetailModalProps {
  visible: boolean;
  customer: Profile | null;
  onClose: () => void;
  onManageAccess: (profile: Profile) => void;
}

function formatInr(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
}

export function CustomerDetailModal({
  visible,
  customer,
  onClose,
  onManageAccess
}: CustomerDetailModalProps) {
  const theme = useTheme();
  const [stats, setStats] = useState<CustomerAccountDetailStats | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible || !customer) {
      setStats(null);
      return;
    }
    let alive = true;
    setLoading(true);
    void fetchCustomerAccountDetails(customer.id)
      .then(res => {
        if (alive) setStats(res);
      })
      .catch(() => {
        if (alive) setStats(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [visible, customer]);

  if (!customer) return null;

  const bucket = classifyCustomerGender(customer.gender);
  const genderDisplay = bucket === 'male' ? 'Male' : bucket === 'female' ? 'Female' : 'Unspecified';
  const joinedDisplay = customer.created_at
    ? new Date(customer.created_at).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      })
    : '—';

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Customer Account Details"
      subtitle="Read-only profile, booking & financial summary"
      footer={
        <View style={styles.footerRow}>
          <Button label="Close" variant="outline" onPress={onClose} style={styles.footerBtn} />
          <Button
            label="Manage Access"
            variant="primary"
            icon="lock-closed-outline"
            onPress={() => {
              onClose();
              onManageAccess(customer);
            }}
            style={styles.footerBtn}
          />
        </View>
      }
    >
      <View style={styles.section}>
        <View style={styles.headerRow}>
          <Avatar name={customer.full_name || 'Customer'} size="lg" variant="accent" />
          <View style={styles.headerInfo}>
            <AppText variant="subheading" weight="800" color="primary">
              {customer.full_name || 'Unnamed Customer'}
            </AppText>
            <AppText variant="caption" color="secondary">
              {customer.customer_code || customer.id.slice(0, 8)}
            </AppText>
          </View>
          <StatusPill
            label={accessLabel(customer)}
            tone={customer.account_state === 'suspended' ? 'danger' : 'success'}
          />
        </View>

        <Card padding={12} style={styles.card}>
          <AppText variant="caption" weight="800" color="secondary" style={styles.cardTitle}>
            PERSONAL INFORMATION
          </AppText>
          <DetailRow label="Gender" value={genderDisplay} />
          <DetailRow label="Phone" value={customer.phone || 'Not provided'} />
          <DetailRow
            label="Customer ID"
            value={customer.customer_code || customer.id.slice(0, 8)}
          />
          <DetailRow label="Registered" value={joinedDisplay} />
          <DetailRow label="Account Status" value={accessLabel(customer)} />
        </Card>

        {loading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="small" color={theme.colors.accent} />
            <AppText variant="caption" color="secondary">
              Loading verified booking & financial records...
            </AppText>
          </View>
        ) : stats ? (
          <>
            <Card padding={12} style={styles.card}>
              <AppText variant="caption" weight="800" color="secondary" style={styles.cardTitle}>
                BOOKING INFORMATION
              </AppText>
              <DetailRow label="Total Bookings" value={String(stats.totalBookings)} />
              <DetailRow label="Completed Bookings" value={String(stats.completedBookings)} />
              <DetailRow label="Cancelled Bookings" value={String(stats.cancelledBookings)} />
              <DetailRow label="No-Show Bookings" value={String(stats.noShowBookings)} />
              <DetailRow label="Active Bookings" value={String(stats.activeBookings)} />
              <DetailRow
                label="Completed Appointments"
                value={String(stats.completedAppointments)}
              />
              <DetailRow label="Registered Walk-in Visits" value={String(stats.walkinVisits)} />
            </Card>

            <Card padding={12} style={styles.card}>
              <AppText variant="caption" weight="800" color="secondary" style={styles.cardTitle}>
                FINANCIAL INFORMATION
              </AppText>
              <DetailRow
                label="Total Service Spending"
                value={formatInr(stats.totalServicePaise)}
              />
              <DetailRow label="Total Convenience Fees" value={formatInr(stats.totalFeesPaise)} />
              <DetailRow label="Online Convenience Fees" value={formatInr(stats.onlineFeesPaise)} />
              <DetailRow
                label="Walk-in Convenience Fees"
                value={formatInr(stats.walkinFeesPaise)}
              />
              <DetailRow label="Refunded Fees" value={formatInr(stats.refundedPaise)} />
              <DetailRow label="Pending Payments" value={formatInr(stats.pendingPaymentsPaise)} />
            </Card>
          </>
        ) : null}
      </View>
    </ModalSheet>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <AppText variant="caption" color="secondary">
        {label}
      </AppText>
      <AppText variant="caption" weight="700" color="primary">
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 12,
    paddingBottom: 8
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  headerInfo: {
    flex: 1,
    gap: 2
  },
  card: {
    gap: 8
  },
  cardTitle: {
    letterSpacing: 0.4,
    marginBottom: 2
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  loadingWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10
  },
  footerBtn: {
    flex: 1
  }
});
