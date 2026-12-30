import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Share, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { buildCustomerDemographicsCsv, type CustomerAnalyticsReport } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  FilterChips,
  Input,
  Screen,
  SectionCard,
  useTabBarHeight,
  useTheme
} from '@quickcut/ui';
import {
  type AnalyticsPeriodKey,
  fetchAdminCustomerAnalyticsReport,
  resolveAnalyticsDateBounds
} from '../../services/adminAnalyticsService';

interface CustomerAnalyticsScreenProps {
  bottomInset: number;
  onBack: () => void;
}

const PERIOD_OPTIONS: Array<{ key: AnalyticsPeriodKey; label: string }> = [
  { key: 'today', label: 'Today' },
  { key: '7d', label: 'Last 7 days' },
  { key: '30d', label: 'Last 30 days' },
  { key: 'this_year', label: 'This year' },
  { key: 'custom', label: 'Custom date range' }
];

function formatInr(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
}

export function CustomerAnalyticsScreen({ bottomInset, onBack }: CustomerAnalyticsScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const [period, setPeriod] = useState<AnalyticsPeriodKey>('30d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [report, setReport] = useState<CustomerAnalyticsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(
    async (targetPeriod: AnalyticsPeriodKey, custom?: { startDate?: string; endDate?: string }) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchAdminCustomerAnalyticsReport(targetPeriod, custom);
        setReport(res);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Unable to load customer analytics.');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (period !== 'custom') {
      void loadReport(period);
    }
  }, [loadReport, period]);

  const handleExportCsv = async () => {
    if (!report) return;
    const { label } = resolveAnalyticsDateBounds(period, {
      startDate: customFrom,
      endDate: customTo
    });
    const csv = buildCustomerDemographicsCsv(report, label);
    await Share.share({
      title: `Trimmly Customer Analytics (${label})`,
      message: csv
    }).catch(() => undefined);
  };

  return (
    <Screen scroll bottomPadding={tabBarHeight + bottomInset} edges={['left', 'right']}>
      <View style={styles.headerRow}>
        <TouchableOpacity
          onPress={onBack}
          activeOpacity={0.75}
          style={[styles.backBtn, { backgroundColor: theme.colors.surface }]}
          accessibilityRole="button"
          accessibilityLabel="Back to More"
        >
          <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <AppText variant="heading" weight="800" color="primary">
            Customer Analytics
          </AppText>
          <AppText variant="micro" color="secondary">
            Demographics, bookings, salon preferences &amp; revenue
          </AppText>
        </View>
        {report ? (
          <Button
            label="Export"
            icon="share-outline"
            variant="outline"
            size="sm"
            onPress={() => void handleExportCsv()}
          />
        ) : null}
      </View>

      <FilterChips
        options={PERIOD_OPTIONS}
        value={period}
        onChange={setPeriod}
        scrollable
        style={styles.periodChips}
      />

      {period === 'custom' ? (
        <View style={styles.customRangeBox}>
          <View style={styles.customInputsRow}>
            <View style={styles.flexOne}>
              <Input
                label="From (YYYY-MM-DD)"
                value={customFrom}
                onChangeText={setCustomFrom}
                placeholder="2026-12-01"
                autoCapitalize="none"
              />
            </View>
            <View style={styles.flexOne}>
              <Input
                label="To (YYYY-MM-DD)"
                value={customTo}
                onChangeText={setCustomTo}
                placeholder="2026-12-31"
                autoCapitalize="none"
              />
            </View>
          </View>
          <Button
            label="Apply Range"
            variant="primary"
            size="sm"
            onPress={() => void loadReport('custom', { startDate: customFrom, endDate: customTo })}
          />
        </View>
      ) : null}

      {error ? (
        <ErrorBanner message={error} onRetry={() => void loadReport(period)} style={styles.gap} />
      ) : null}

      {loading && !report ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="small" color={theme.colors.accent} />
          <AppText variant="caption" color="secondary">
            Loading customer analytics...
          </AppText>
        </View>
      ) : report ? (
        <View style={styles.sections}>
          {/* Section 1: Registration Analytics */}
          <SectionCard title="Registration Analytics">
            <Row label="Total Registered Customers" value={String(report.demographics.total)} />
            <Row
              label="Male Customers"
              value={`${report.demographics.male} (${report.demographics.malePct}%)`}
            />
            <Row
              label="Female Customers"
              value={`${report.demographics.female} (${report.demographics.femalePct}%)`}
            />
            <Row
              label="Unspecified Customers"
              value={`${report.demographics.unspecified} (${report.demographics.unspecifiedPct}%)`}
            />
            <Row label="New Registrations (Period)" value={String(report.newRegistrations)} />
          </SectionCard>

          {/* Section 2: Booking Analytics */}
          <SectionCard title="Booking Analytics">
            <Row label="Total Bookings" value={String(report.bookings.totalBookings)} />
            <Row label="Male Customer Bookings" value={String(report.bookings.maleBookings)} />
            <Row label="Female Customer Bookings" value={String(report.bookings.femaleBookings)} />
            <Row
              label="Unspecified Customer Bookings"
              value={String(report.bookings.unspecifiedBookings)}
            />
            <Row label="Anonymous Guest Bookings" value={String(report.bookings.guestBookings)} />
            <Row
              label="Channels (Online / Walk-in / Appt)"
              value={`${report.bookings.onlineBookings} / ${report.bookings.walkinBookings} / ${report.bookings.appointmentBookings}`}
            />
            <Row
              label="Completed / Cancelled / No-Show"
              value={`${report.bookings.completedBookings} / ${report.bookings.cancelledBookings} / ${report.bookings.noShowBookings}`}
            />
            <Row
              label="Unique Customers / Repeat"
              value={`${report.bookings.uniqueBookingCustomers} / ${report.bookings.repeatCustomers}`}
            />
            <Row label="Avg Wait Time" value={`${report.bookings.avgWaitMinutes} min`} />
            <Row
              label="Avg Service Duration"
              value={`${report.bookings.avgServiceDurationMinutes} min`}
            />
            <Row
              label="Avg Booking Value"
              value={formatInr(report.bookings.avgBookingValuePaise)}
            />
          </SectionCard>

          {/* Section 3: Customer Retention */}
          <SectionCard title="Customer Retention">
            <Row
              label="Active Customers (Period)"
              value={String(report.retention.activeCustomers)}
            />
            <Row label="First-Time Customers" value={String(report.retention.firstTimeCustomers)} />
            <Row label="Returning Customers" value={String(report.retention.returningCustomers)} />
            <Row
              label="Repeat Bookings in Period"
              value={String(report.retention.repeatBookingCustomers)}
            />
            <Row
              label="Male (Active / Returning)"
              value={`${report.retention.byGender.male.active} / ${report.retention.byGender.male.returning}`}
            />
            <Row
              label="Female (Active / Returning)"
              value={`${report.retention.byGender.female.active} / ${report.retention.byGender.female.returning}`}
            />
            <Row
              label="Unspecified (Active / Returning)"
              value={`${report.retention.byGender.unspecified.active} / ${report.retention.byGender.unspecified.returning}`}
            />
          </SectionCard>

          {/* Section 4: Salon Preference Analytics */}
          <SectionCard title="Salon Preference (Completed)">
            {report.salonPreferences.map(row => (
              <Card key={row.group} padding={10} style={styles.prefCard}>
                <View style={styles.prefHeader}>
                  <AppText variant="caption" weight="800" color="primary">
                    {row.group === 'guest'
                      ? 'Anonymous Guest'
                      : row.group.charAt(0).toUpperCase() + row.group.slice(1)}
                  </AppText>
                  <AppText variant="micro" color="secondary" weight="700">
                    Total: {row.total}
                  </AppText>
                </View>
                <AppText variant="micro" color="secondary">
                  Men&apos;s: {row.men} ({row.menPct}%) · Women&apos;s: {row.women} ({row.womenPct}
                  %) · Unisex: {row.unisex} ({row.unisexPct}%) · Unclassified: {row.unclassified}
                </AppText>
              </Card>
            ))}
            <AppText variant="micro" color="muted">
              Based on current salon classification and current customer profile gender.
            </AppText>
          </SectionCard>

          {/* Section 5: Gender-Based Revenue Breakdown */}
          <SectionCard title="Revenue & Fee Breakdown">
            <Row label="Male Service Value" value={formatInr(report.revenue.maleServicePaise)} />
            <Row
              label="Female Service Value"
              value={formatInr(report.revenue.femaleServicePaise)}
            />
            <Row
              label="Unspecified Service Value"
              value={formatInr(report.revenue.unspecifiedServicePaise)}
            />
            <Row
              label="Anonymous Walk-in Value"
              value={formatInr(report.revenue.guestServicePaise)}
            />
            <Row
              label="Online Convenience Fees"
              value={formatInr(report.revenue.onlineFeesPaise)}
            />
            <Row
              label="Walk-in Convenience Fees"
              value={formatInr(report.revenue.walkinFeesPaise)}
            />
            <Row label="Refunded Fees" value={formatInr(report.revenue.refundPaise)} />
            <Row label="Net Convenience Fees" value={formatInr(report.revenue.netFeesPaise)} />
          </SectionCard>
        </View>
      ) : null}
    </Screen>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <AppText variant="caption" color="secondary" style={styles.rowLabel}>
        {label}
      </AppText>
      <AppText variant="caption" weight="700" color="primary">
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  headerText: {
    flex: 1,
    gap: 2
  },
  periodChips: {
    marginBottom: 12
  },
  customRangeBox: {
    gap: 8,
    marginBottom: 12
  },
  customInputsRow: {
    flexDirection: 'row',
    gap: 10
  },
  flexOne: {
    flex: 1
  },
  gap: {
    marginBottom: 12
  },
  loadingWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 20
  },
  sections: {
    gap: 12
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4
  },
  rowLabel: {
    flex: 1,
    paddingRight: 8
  },
  prefCard: {
    gap: 4,
    marginBottom: 6
  },
  prefHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  }
});
