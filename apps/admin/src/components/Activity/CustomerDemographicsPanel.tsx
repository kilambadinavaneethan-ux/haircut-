import React, { useMemo, useState } from 'react';
import {
  buildCustomerDemographicsCsv,
  computeCustomerAnalyticsReport,
  type Profile,
  type QueueEntry,
  type Shop
} from '@quickcut/shared';

interface CustomerDemographicsPanelProps {
  profiles: Profile[];
  queueEntries: QueueEntry[];
  shops: Shop[];
}

type WebPeriod = 'today' | '7d' | '30d' | '90d' | '1y' | 'all';

const PERIODS: Array<{ id: WebPeriod; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7 Days' },
  { id: '30d', label: '30 Days' },
  { id: '90d', label: '90 Days' },
  { id: '1y', label: '1 Year' },
  { id: 'all', label: 'All Time' }
];

function formatInr(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
}

export function CustomerDemographicsPanel({
  profiles,
  queueEntries,
  shops
}: CustomerDemographicsPanelProps) {
  const [period, setPeriod] = useState<WebPeriod>('30d');

  const { startDate, endDate, label } = useMemo(() => {
    const nowIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    const end = nowIst.toISOString().slice(0, 10);
    if (period === 'all') return { startDate: null, endDate: null, label: 'All Time' };
    const days =
      period === 'today'
        ? 0
        : period === '7d'
          ? 6
          : period === '30d'
            ? 29
            : period === '90d'
              ? 89
              : 364;
    const start = new Date(nowIst.getTime() - days * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    return {
      startDate: start,
      endDate: end,
      label: PERIODS.find(p => p.id === period)?.label ?? 'All Time'
    };
  }, [period]);

  const report = useMemo(
    () =>
      computeCustomerAnalyticsReport({
        profiles,
        queueEntries,
        shops,
        startDate,
        endDate
      }),
    [profiles, queueEntries, shops, startDate, endDate]
  );

  const handleDownloadCsv = () => {
    const csv = buildCustomerDemographicsCsv(report, label);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trimmly-customer-demographics-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        className="admin-card"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12
        }}
      >
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {PERIODS.map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              style={{
                padding: '6px 12px',
                borderRadius: 6,
                fontSize: 12.5,
                fontWeight: 600,
                background: period === p.id ? 'var(--accent-gold-light)' : 'var(--bg-subtle)',
                border:
                  period === p.id ? '1px solid var(--accent-gold-border)' : '1px solid transparent',
                color: period === p.id ? 'var(--accent-gold-text)' : 'var(--text-secondary)'
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        <button type="button" className="btn btn-outline" onClick={handleDownloadCsv}>
          Export CSV
        </button>
      </div>

      <div className="stats-grid">
        <div className="admin-card">
          <h4 style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Registration Analytics</h4>
          <p style={{ fontSize: 13 }}>Total Customers: {report.demographics.total}</p>
          <p style={{ fontSize: 13 }}>
            Male: {report.demographics.male} ({report.demographics.malePct}%)
          </p>
          <p style={{ fontSize: 13 }}>
            Female: {report.demographics.female} ({report.demographics.femalePct}%)
          </p>
          <p style={{ fontSize: 13 }}>
            Unspecified: {report.demographics.unspecified} ({report.demographics.unspecifiedPct}%)
          </p>
          <p style={{ fontSize: 13, marginTop: 4, fontWeight: 700 }}>
            New in Period: {report.newRegistrations}
          </p>
        </div>

        <div className="admin-card">
          <h4 style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Booking Analytics</h4>
          <p style={{ fontSize: 13 }}>Total Bookings: {report.bookings.totalBookings}</p>
          <p style={{ fontSize: 13 }}>
            Male: {report.bookings.maleBookings} • Female: {report.bookings.femaleBookings}
          </p>
          <p style={{ fontSize: 13 }}>
            Unspecified: {report.bookings.unspecifiedBookings} • Guest:{' '}
            {report.bookings.guestBookings}
          </p>
          <p style={{ fontSize: 13 }}>
            Completed: {report.bookings.completedBookings} • Cancelled:{' '}
            {report.bookings.cancelledBookings} • No-show: {report.bookings.noShowBookings}
          </p>
          <p style={{ fontSize: 13 }}>
            Unique / Repeat Customers: {report.bookings.uniqueBookingCustomers} /{' '}
            {report.bookings.repeatCustomers}
          </p>
        </div>

        <div className="admin-card">
          <h4 style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Customer Retention</h4>
          <p style={{ fontSize: 13 }}>Active in Period: {report.retention.activeCustomers}</p>
          <p style={{ fontSize: 13 }}>First-Time: {report.retention.firstTimeCustomers}</p>
          <p style={{ fontSize: 13 }}>Returning: {report.retention.returningCustomers}</p>
          <p style={{ fontSize: 13 }}>
            Male Returning: {report.retention.byGender.male.returning} /{' '}
            {report.retention.byGender.male.active}
          </p>
          <p style={{ fontSize: 13 }}>
            Female Returning: {report.retention.byGender.female.returning} /{' '}
            {report.retention.byGender.female.active}
          </p>
        </div>

        <div className="admin-card">
          <h4 style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
            Revenue &amp; Convenience Fees
          </h4>
          <p style={{ fontSize: 13 }}>
            Male Service Value: {formatInr(report.revenue.maleServicePaise)}
          </p>
          <p style={{ fontSize: 13 }}>
            Female Service Value: {formatInr(report.revenue.femaleServicePaise)}
          </p>
          <p style={{ fontSize: 13 }}>
            Unspecified / Guest Value:{' '}
            {formatInr(report.revenue.unspecifiedServicePaise + report.revenue.guestServicePaise)}
          </p>
          <p style={{ fontSize: 13 }}>
            Online Fees: {formatInr(report.revenue.onlineFeesPaise)} • Walk-in Fees:{' '}
            {formatInr(report.revenue.walkinFeesPaise)}
          </p>
          <p style={{ fontSize: 13, fontWeight: 700 }}>
            Net Fees: {formatInr(report.revenue.netFeesPaise)} (Refunds:{' '}
            {formatInr(report.revenue.refundPaise)})
          </p>
        </div>
      </div>

      <div className="admin-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border-color)' }}>
          <h4 style={{ fontSize: 14, fontWeight: 700 }}>
            Salon Preference Matrix (Completed Bookings)
          </h4>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
            Independent percentages per customer group. Uses current salon &amp; profile
            classifications.
          </p>
        </div>
        <div className="table-responsive">
          <table className="record-table">
            <thead>
              <tr>
                <th>Customer Gender</th>
                <th>Men&apos;s</th>
                <th>Women&apos;s</th>
                <th>Unisex</th>
                <th>Unclassified</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {report.salonPreferences.map(row => (
                <tr key={row.group}>
                  <td data-label="Customer Gender" style={{ fontWeight: 700 }}>
                    {row.group === 'guest'
                      ? 'Anonymous Guest'
                      : row.group.charAt(0).toUpperCase() + row.group.slice(1)}
                  </td>
                  <td data-label="Men's">
                    {row.men} ({row.menPct}%)
                  </td>
                  <td data-label="Women's">
                    {row.women} ({row.womenPct}%)
                  </td>
                  <td data-label="Unisex">
                    {row.unisex} ({row.unisexPct}%)
                  </td>
                  <td data-label="Unclassified">
                    {row.unclassified} ({row.unclassifiedPct}%)
                  </td>
                  <td data-label="Total" style={{ fontWeight: 700 }}>
                    {row.total}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
