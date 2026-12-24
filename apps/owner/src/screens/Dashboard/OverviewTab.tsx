import { buildCsvWithBom, type StatsPeriod } from '@quickcut/shared';
import { FinancePanel } from './FinancePanel';
import React from 'react';
import { Service, Shop } from '@quickcut/shared';
import { THEME } from '../../theme';
import { OwnerStaffMember, OwnerWebStatistics } from '../../utils/ownerStats';
import {
  IconCalendar,
  IconCheckCircle,
  IconClock,
  IconMapPin,
  IconPhone,
  IconStore,
  IconTrendUp,
  IconUser
} from '../../components/Icons';

interface OverviewTabProps {
  activeShop: Shop | null;
  liveQueueCount: number;
  staff?: OwnerStaffMember[];
  services?: Service[];
  statistics: OwnerWebStatistics;
  period: StatsPeriod;
  setPeriod: (value: StatsPeriod) => void;
  onViewLiveQueue: () => void;
}

export function OverviewTab({
  activeShop,
  liveQueueCount,
  staff = [],
  services = [],
  statistics,
  period,
  setPeriod,
  onViewLiveQueue
}: OverviewTabProps) {
  const menServiceCount = services.filter(s => s.service_audience === 'men' && s.is_active).length;
  const womenServiceCount = services.filter(
    s => s.service_audience === 'women' && s.is_active
  ).length;
  const commonServiceCount = services.filter(
    s => (!s.service_audience || s.service_audience === 'all') && s.is_active
  ).length;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {activeShop && (
        <div
          style={{
            backgroundColor: THEME.colors.card,
            border: `1px solid ${THEME.colors.border}`,
            borderRadius: THEME.radii.xl,
            padding: '20px 24px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 16,
            boxShadow: THEME.shadows.card
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: THEME.radii.lg,
                backgroundColor: THEME.colors.brandGoldLight,
                color: THEME.colors.brandEspresso,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: `1px solid ${THEME.colors.brandGoldBorder}`
              }}
            >
              <IconStore size={24} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <h3
                  style={{
                    margin: 0,
                    fontSize: 18,
                    fontWeight: 800,
                    color: THEME.colors.textPrimary
                  }}
                >
                  {activeShop.name}
                </h3>
                <span
                  className={`badge badge-${activeShop.status}`}
                  style={{ textTransform: 'capitalize' }}
                >
                  {activeShop.status}
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  marginTop: 4,
                  flexWrap: 'wrap'
                }}
              >
                <span
                  style={{
                    fontSize: 12,
                    color: THEME.colors.textSecondary,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4
                  }}
                >
                  <IconMapPin size={13} color={THEME.colors.textMuted} />
                  {activeShop.address}
                </span>
                {activeShop.phone && (
                  <span
                    style={{
                      fontSize: 12,
                      color: THEME.colors.textSecondary,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4
                    }}
                  >
                    <IconPhone size={13} color={THEME.colors.textMuted} />
                    {activeShop.phone}
                  </span>
                )}
                <span
                  style={{
                    fontSize: 12,
                    color: THEME.colors.textSecondary,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4
                  }}
                >
                  <IconClock size={13} color={THEME.colors.textMuted} />
                  {activeShop.opening_time} - {activeShop.closing_time}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onViewLiveQueue}
            style={{
              backgroundColor: THEME.colors.brandEspresso,
              color: THEME.colors.textInverse,
              padding: '8px 16px',
              borderRadius: THEME.radii.md,
              fontSize: 13,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            <span>View Live Queue ({liveQueueCount})</span>
          </button>
        </div>
      )}

      <section style={{ background: THEME.colors.card, padding: 20, borderRadius: 16 }}>
        <label>
          Report period{' '}
          <select value={period} onChange={event => setPeriod(event.target.value as StatsPeriod)}>
            <option value="today">Today</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="annual">Annual (365 days)</option>
          </select>
        </label>
        <h3>₹{statistics.periodRevenue.toLocaleString('en-IN')} service revenue</h3>
        <p>
          ₹{statistics.collected} collected · {statistics.onlineCount} online ·{' '}
          {statistics.walkinCount} walk-in · {statistics.cancelledCount} cancelled ·{' '}
          {statistics.noShowCount} absent
        </p>
        {statistics.topServices.length > 0 && (
          <p style={{ fontSize: 13, color: THEME.colors.textSecondary }}>
            Popular:{' '}
            {statistics.topServices
              .map(svc => `${svc.name} (${svc.count} · ₹${svc.revenue})`)
              .join(' | ')}
          </p>
        )}
        {statistics.unknown > 0 && (
          <p role="alert">{statistics.unknown} unknown prices excluded. Reconcile these visits.</p>
        )}
        <a
          download="services.csv"
          href={
            'data:text/csv;charset=utf-8,' +
            encodeURIComponent(
              buildCsvWithBom(
                ['Date', 'Completed', 'Revenue INR'],
                statistics.bars.map(b => [b.key, b.count, b.revenue])
              )
            )
          }
        >
          Download Excel CSV
        </a>{' '}
        · <button onClick={() => window.print()}>Print / Save PDF</button>
      </section>
      <div className="stats-grid">
        <div
          style={{
            backgroundColor: THEME.colors.card,
            border: `1px solid ${THEME.colors.border}`,
            borderRadius: THEME.radii.xl,
            padding: '20px',
            boxShadow: THEME.shadows.card
          }}
        >
          <div
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}
          >
            <span style={{ fontSize: 12, fontWeight: 700, color: THEME.colors.textSecondary }}>
              TODAY&apos;S CUSTOMERS
            </span>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: THEME.radii.md,
                backgroundColor: THEME.colors.status.infoBg,
                color: THEME.colors.status.info,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <IconUser size={18} />
            </div>
          </div>
          <p
            style={{
              fontSize: 32,
              fontWeight: 900,
              color: THEME.colors.textPrimary,
              margin: '8px 0 4px 0'
            }}
          >
            {statistics.todayCount}
          </p>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 12,
              color: THEME.colors.status.success
            }}
          >
            <IconTrendUp size={14} />
            <span style={{ fontWeight: 600 }}>Active flow</span>
            <span style={{ color: THEME.colors.textMuted, marginLeft: 4 }}>today</span>
          </div>
        </div>

        <div
          style={{
            backgroundColor: THEME.colors.card,
            border: `1px solid ${THEME.colors.border}`,
            borderRadius: THEME.radii.xl,
            padding: '20px',
            boxShadow: THEME.shadows.card
          }}
        >
          <div
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}
          >
            <span style={{ fontSize: 12, fontWeight: 700, color: THEME.colors.textSecondary }}>
              WEEKLY TOTAL
            </span>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: THEME.radii.md,
                backgroundColor: THEME.colors.brandGoldLight,
                color: THEME.colors.brandGoldHover,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <IconCalendar size={18} />
            </div>
          </div>
          <p
            style={{
              fontSize: 32,
              fontWeight: 900,
              color: THEME.colors.textPrimary,
              margin: '8px 0 4px 0'
            }}
          >
            {statistics.weeklyCount}
          </p>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 12,
              color: THEME.colors.textSecondary
            }}
          >
            <span style={{ fontWeight: 600 }}>Last 7 days</span>
            <span style={{ color: THEME.colors.textMuted, marginLeft: 4 }}>completed</span>
          </div>
        </div>

        <div
          style={{
            backgroundColor: THEME.colors.card,
            border: `1px solid ${THEME.colors.border}`,
            borderRadius: THEME.radii.xl,
            padding: '20px',
            boxShadow: THEME.shadows.card
          }}
        >
          <div
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}
          >
            <span style={{ fontSize: 12, fontWeight: 700, color: THEME.colors.textSecondary }}>
              TOTAL SERVED
            </span>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: THEME.radii.md,
                backgroundColor: THEME.colors.status.successBg,
                color: THEME.colors.status.success,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <IconCheckCircle size={18} />
            </div>
          </div>
          <p
            style={{
              fontSize: 32,
              fontWeight: 900,
              color: THEME.colors.textPrimary,
              margin: '8px 0 4px 0'
            }}
          >
            {statistics.totalServedCount}
          </p>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 12,
              color: THEME.colors.textSecondary
            }}
          >
            <span style={{ fontWeight: 600 }}>{statistics.walkinCount} walk-in</span>
            <span style={{ color: THEME.colors.textMuted }}>• {statistics.onlineCount} online</span>
          </div>
        </div>

        <div
          style={{
            backgroundColor: THEME.colors.card,
            border: `1px solid ${THEME.colors.border}`,
            borderRadius: THEME.radii.xl,
            padding: '20px',
            boxShadow: THEME.shadows.card
          }}
        >
          <div
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}
          >
            <span style={{ fontSize: 12, fontWeight: 700, color: THEME.colors.textSecondary }}>
              AVG WAIT TIME
            </span>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: THEME.radii.md,
                backgroundColor: THEME.colors.bgSubtle,
                color: THEME.colors.brandEspresso,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <IconClock size={18} />
            </div>
          </div>
          <p
            style={{
              fontSize: 32,
              fontWeight: 900,
              color: THEME.colors.textPrimary,
              margin: '8px 0 4px 0'
            }}
          >
            {statistics.avgWaitTime ?? '—'}{' '}
            <span style={{ fontSize: 16, fontWeight: 600 }}>mins</span>
          </p>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 12,
              color: THEME.colors.status.success
            }}
          >
            <IconCheckCircle size={14} />
            <span style={{ fontWeight: 600 }}>
              Avg service {statistics.avgServiceTime ?? '—'} min
            </span>
            <span style={{ color: THEME.colors.textMuted }}>per cut</span>
          </div>
        </div>
      </div>

      <div
        className="stack-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: 20
        }}
      >
        <div
          style={{
            backgroundColor: THEME.colors.card,
            border: `1px solid ${THEME.colors.border}`,
            borderRadius: THEME.radii.xl,
            padding: '20px',
            boxShadow: THEME.shadows.card
          }}
        >
          <div style={{ marginBottom: 16 }}>
            <h4
              style={{ margin: 0, fontSize: 15, fontWeight: 700, color: THEME.colors.textPrimary }}
            >
              Services Completed Per Day
            </h4>
            <p style={{ margin: '2px 0 0 0', fontSize: 12, color: THEME.colors.textSecondary }}>
              Daily completions in the selected period
            </p>
          </div>

          <div
            role="region"
            aria-label="Daily completions"
            tabIndex={0}
            className="bar-chart-container"
            style={{ height: 160, overflowX: 'auto' }}
          >
            {Object.entries(statistics.daysMap).map(([day, count]) => {
              const heightPercent = Math.max(0, (count / statistics.maxDaily) * 100);
              return (
                <div key={day} className="bar-column" style={{ minWidth: 40 }}>
                  <span className="bar-value" style={{ color: THEME.colors.textPrimary }}>
                    {count}
                  </span>
                  <div
                    className="bar-fill"
                    style={{
                      height: `${heightPercent}%`,
                      background: `linear-gradient(180deg, ${THEME.colors.brandGold} 0%, ${THEME.colors.brandGoldHover} 100%)`
                    }}
                  />
                  <span className="bar-label">{day}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div
          style={{
            backgroundColor: THEME.colors.card,
            border: `1px solid ${THEME.colors.border}`,
            borderRadius: THEME.radii.xl,
            padding: '20px',
            boxShadow: THEME.shadows.card
          }}
        >
          <div style={{ marginBottom: 16 }}>
            <h4
              style={{ margin: 0, fontSize: 15, fontWeight: 700, color: THEME.colors.textPrimary }}
            >
              Busiest Shop Hours
            </h4>
            <p style={{ margin: '2px 0 0 0', fontSize: 12, color: THEME.colors.textSecondary }}>
              Queue arrivals by local hour
            </p>
          </div>

          <div
            role="region"
            aria-label="Hourly arrivals"
            tabIndex={0}
            className="bar-chart-container"
            style={{ height: 160, overflowX: 'auto' }}
          >
            {Object.entries(statistics.hoursMap).map(([hour, count]) => {
              const heightPercent = Math.max(0, (count / statistics.maxHourly) * 100);
              const hourNum = parseInt(hour, 10);
              const formattedHour = `${hourNum % 12 || 12}${hourNum >= 12 ? 'p' : 'a'}`;
              return (
                <div key={hour} className="bar-column" style={{ minWidth: 40 }}>
                  <span className="bar-value" style={{ color: THEME.colors.textPrimary }}>
                    {count}
                  </span>
                  <div
                    className="bar-fill"
                    style={{
                      height: `${heightPercent}%`,
                      background: `linear-gradient(180deg, ${THEME.colors.brandEspresso} 0%, ${THEME.colors.sidebarHover} 100%)`
                    }}
                  />
                  <span className="bar-label">{formattedHour}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {activeShop && (
        <div
          style={{
            backgroundColor: THEME.colors.card,
            border: `1px solid ${THEME.colors.border}`,
            borderRadius: THEME.radii.xl,
            padding: '16px 20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            boxShadow: THEME.shadows.card
          }}
        >
          <div>
            <strong style={{ fontSize: 14, color: THEME.colors.textPrimary }}>
              Active Salon Catalog Mix (
              {activeShop.salon_type ? activeShop.salon_type.toUpperCase() : 'UNCLASSIFIED'})
            </strong>
            <div style={{ fontSize: 12.5, color: THEME.colors.textSecondary, marginTop: 2 }}>
              Men&apos;s Services: {menServiceCount} · Women&apos;s Services: {womenServiceCount} ·
              Common Services: {commonServiceCount}
            </div>
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: THEME.colors.brandEspresso }}>
            {activeShop.supports_appointments !== false ? 'Appointments Enabled · ' : ''}
            {activeShop.supports_live_queue !== false ? 'Live Queue Enabled' : 'Appointment-Only'}
          </div>
        </div>
      )}

      {activeShop && (
        <FinancePanel
          key={activeShop.id}
          shopId={activeShop.id}
          periodRevenuePaise={statistics.periodRevenuePaise}
          staff={staff}
        />
      )}
    </div>
  );
}
