import {
  computeCustomerAnalyticsReport,
  type CustomerAnalyticsReport,
  getSupabaseClient,
  type Profile,
  type QueueEntry,
  type Shop
} from '@quickcut/shared';

export type AnalyticsPeriodKey =
  'today' | '7d' | '30d' | 'this_year' | 'custom' | '90d' | '1y' | 'all';

export function resolveAnalyticsDateBounds(
  period: AnalyticsPeriodKey,
  customRange?: { startDate?: string; endDate?: string }
): {
  startDate: string | null;
  endDate: string | null;
  label: string;
} {
  const nowIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const endDate = nowIst.toISOString().slice(0, 10);

  if (period === 'all') {
    return { startDate: null, endDate: null, label: 'All Time' };
  }
  if (period === 'this_year') {
    const yearStart = `${endDate.slice(0, 4)}-01-01`;
    return { startDate: yearStart, endDate, label: 'This Year' };
  }
  if (period === 'custom') {
    const start = customRange?.startDate?.trim() || null;
    const end = customRange?.endDate?.trim() || endDate;
    return {
      startDate: start,
      endDate: end,
      label: start ? `${start} to ${end}` : `Up to ${end}`
    };
  }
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
  const start = new Date(nowIst.getTime() - days * 24 * 60 * 60 * 1000);
  const startDate = start.toISOString().slice(0, 10);
  const labelMap: Record<'today' | '7d' | '30d' | '90d' | '1y', string> = {
    today: 'Today',
    '7d': 'Last 7 Days',
    '30d': 'Last 30 Days',
    '90d': 'Last 90 Days',
    '1y': 'Last 1 Year'
  };
  return { startDate, endDate, label: labelMap[period] };
}

export async function fetchAdminCustomerAnalyticsReport(
  period: AnalyticsPeriodKey,
  customRange?: { startDate?: string; endDate?: string }
): Promise<CustomerAnalyticsReport> {
  const supabase = getSupabaseClient();
  const { startDate, endDate } = resolveAnalyticsDateBounds(period, customRange);

  try {
    const rpcRes = await (
      supabase as unknown as {
        rpc: (
          name: string,
          args: { p_start_date: string | null; p_end_date: string | null; p_tz: string }
        ) => Promise<{ data: Record<string, unknown> | null; error: unknown }>;
      }
    ).rpc('get_admin_customer_analytics', {
      p_start_date: startDate,
      p_end_date: endDate,
      p_tz: 'Asia/Kolkata'
    });

    if (rpcRes.data && !rpcRes.error) {
      const d = rpcRes.data as Record<
        string,
        Record<string, unknown> | Array<Record<string, unknown>>
      >;
      const demo = (d.demographics ?? {}) as Record<string, unknown>;
      const total = Number(demo.total_customers ?? 0);
      const male = Number(demo.male_count ?? 0);
      const female = Number(demo.female_count ?? 0);
      const unspecified = Number(demo.unspecified_count ?? 0);
      const pct = (v: number) => (total > 0 ? Math.round((v / total) * 100) : 0);

      const bookings = (d.bookings ?? {}) as Record<string, unknown>;
      const retention = (d.retention ?? {}) as Record<string, unknown>;
      const prefsRaw = (Array.isArray(d.salon_preferences) ? d.salon_preferences : []) as Array<
        Record<string, unknown>
      >;
      const rev = (d.revenue ?? {}) as Record<string, unknown>;

      const prefMap = new Map(prefsRaw.map(r => [String(r.customer_group), r]));
      const salonPreferences = (['male', 'female', 'unspecified', 'guest'] as const).map(group => {
        const r = prefMap.get(group) ?? {};
        const men = Number(r.men_count ?? 0);
        const women = Number(r.women_count ?? 0);
        const unisex = Number(r.unisex_count ?? 0);
        const unclassified = Number(r.unclassified_count ?? 0);
        const rowTotal = Number(r.total_count ?? men + women + unisex + unclassified);
        const rPct = (v: number) => (rowTotal > 0 ? Math.round((v / rowTotal) * 100) : 0);
        return {
          group,
          men,
          women,
          unisex,
          unclassified,
          total: rowTotal,
          menPct: rPct(men),
          womenPct: rPct(women),
          unisexPct: rPct(unisex),
          unclassifiedPct: rPct(unclassified)
        };
      });

      const dailyRaw = (
        Array.isArray(demo.daily_registrations) ? demo.daily_registrations : []
      ) as Array<Record<string, unknown>>;

      return {
        demographics: {
          total,
          male,
          female,
          unspecified,
          malePct: pct(male),
          femalePct: pct(female),
          unspecifiedPct: pct(unspecified)
        },
        newRegistrations: Number(demo.new_registrations ?? 0),
        maleRegistrations: Number(demo.male_registrations ?? 0),
        femaleRegistrations: Number(demo.female_registrations ?? 0),
        unspecifiedRegistrations: Number(demo.unspecified_registrations ?? 0),
        dailyRegistrations: dailyRaw.map(row => ({
          day: String(row.day ?? ''),
          male: Number(row.male ?? 0),
          female: Number(row.female ?? 0),
          unspecified: Number(row.unspecified ?? 0),
          total: Number(row.total ?? 0)
        })),
        bookings: {
          totalBookings: Number(bookings.total_bookings ?? 0),
          maleBookings: Number(bookings.male_bookings ?? 0),
          femaleBookings: Number(bookings.female_bookings ?? 0),
          unspecifiedBookings: Number(bookings.unspecified_bookings ?? 0),
          guestBookings: Number(bookings.guest_bookings ?? 0),
          onlineBookings: Number(bookings.online_bookings ?? 0),
          walkinBookings: Number(bookings.walkin_bookings ?? 0),
          appointmentBookings: Number(bookings.appointment_bookings ?? 0),
          completedBookings: Number(bookings.completed_bookings ?? 0),
          cancelledBookings: Number(bookings.cancelled_bookings ?? 0),
          noShowBookings: Number(bookings.no_show_bookings ?? 0),
          uniqueBookingCustomers: Number(bookings.unique_booking_customers ?? 0),
          repeatCustomers: Number(bookings.repeat_customers ?? 0),
          avgWaitMinutes: Number(bookings.avg_wait_minutes ?? 0),
          avgServiceDurationMinutes: Number(bookings.avg_service_duration_minutes ?? 0),
          avgBookingValuePaise: Number(bookings.avg_booking_value_paise ?? 0)
        },
        retention: {
          activeCustomers: Number(retention.active_customers ?? 0),
          firstTimeCustomers: Number(retention.first_time_customers ?? 0),
          returningCustomers: Number(retention.returning_customers ?? 0),
          repeatBookingCustomers: Number(retention.repeat_booking_customers ?? 0),
          byGender: {
            male: {
              active: Number(retention.male_active ?? 0),
              returning: Number(retention.male_returning ?? 0)
            },
            female: {
              active: Number(retention.female_active ?? 0),
              returning: Number(retention.female_returning ?? 0)
            },
            unspecified: {
              active: Number(retention.unspecified_active ?? 0),
              returning: Number(retention.unspecified_returning ?? 0)
            }
          }
        },
        salonPreferences,
        revenue: {
          maleServicePaise: Number(rev.male_service_paise ?? 0),
          femaleServicePaise: Number(rev.female_service_paise ?? 0),
          unspecifiedServicePaise: Number(rev.unspecified_service_paise ?? 0),
          guestServicePaise: Number(rev.guest_service_paise ?? 0),
          onlineFeesPaise: Number(rev.online_fees_paise ?? 0),
          walkinFeesPaise: Number(rev.walkin_fees_paise ?? 0),
          refundPaise: Number(rev.refund_paise ?? 0),
          netFeesPaise: Number(rev.net_fees_paise ?? 0)
        }
      };
    }
  } catch {
    // Fall back to direct table queries below if RPC is not deployed yet
  }

  const [profilesRes, entriesRes, shopsRes, refundsRes] = await Promise.all([
    supabase.from('profiles').select('id, role, gender, created_at').eq('role', 'customer'),
    supabase
      .from('queue_entries')
      .select(
        'id, customer_id, shop_id, status, is_walkin, appointment_id, called_at, service_started_at, total_duration_minutes, total_price_paise, final_price_paise, original_price_paise, collected_paise, fee_paise, platform_fee_inr, created_at'
      ),
    supabase.from('shops').select('id, salon_type'),
    supabase.from('payment_orders').select('amount_paise, created_at').eq('status', 'refunded')
  ]);

  const refunds =
    (refundsRes.data as unknown as Array<{ amount_paise?: number; created_at?: string }>) || [];
  const refundPaise = refunds.reduce((sum, r) => sum + Number(r.amount_paise ?? 0), 0);

  return computeCustomerAnalyticsReport({
    profiles:
      (profilesRes.data as unknown as Pick<Profile, 'id' | 'role' | 'gender' | 'created_at'>[]) ||
      [],
    queueEntries: (entriesRes.data as unknown as QueueEntry[]) || [],
    shops: (shopsRes.data as unknown as Pick<Shop, 'id' | 'salon_type'>[]) || [],
    refundPaise,
    startDate,
    endDate
  });
}
