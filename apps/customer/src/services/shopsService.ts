import { queueSnapshot, checkoutUrl } from '../utils/queueState';
import {
  type Appointment,
  Barber,
  callSupabaseRpc,
  CheckoutError,
  classifyNetworkOrInvokeError,
  classifyServerBusinessMessage,
  getSupabaseClient,
  logSafeDiagnostic,
  type SalonFacilities,
  type SalonFilterCategory,
  sanitizeDiagnosticText,
  Service,
  Shop,
  type ShopQueueSummaryMetric,
  type StaffService
} from '@quickcut/shared';
import type { ShopWithQueueInfo } from '../utils/geo';

interface QueueSummaryRow {
  shop_id: string;
  waiting_count: number;
  estimated_wait_minutes: number;
}

interface InvokeErrorContext {
  status?: number;
  json?: () => Promise<unknown>;
}

async function parseEdgeInvokeError(error: unknown, operation: string): Promise<CheckoutError> {
  const errObj =
    typeof error === 'object' && error !== null ? (error as Record<string, unknown>) : {};
  const name = typeof errObj.name === 'string' ? errObj.name : undefined;
  const message = sanitizeDiagnosticText(error);
  const ctx =
    typeof errObj.context === 'object' && errObj.context !== null
      ? (errObj.context as InvokeErrorContext)
      : undefined;
  const contextStatus = typeof ctx?.status === 'number' ? ctx.status : undefined;

  let serverError: string | undefined;
  let serverCode: string | undefined;
  let correlationId: string | undefined;

  if (ctx && typeof ctx.json === 'function') {
    const payload = await ctx.json().catch(() => null);
    if (payload && typeof payload === 'object') {
      const rec = payload as Record<string, unknown>;
      if (typeof rec.error === 'string') serverError = rec.error;
      if (typeof rec.message === 'string' && !serverError) serverError = rec.message;
      if (typeof rec.code === 'string') serverCode = rec.code;
      if (typeof rec.correlation_id === 'string') correlationId = rec.correlation_id;
    }
  }

  const classified = classifyNetworkOrInvokeError({
    name,
    message,
    contextStatus,
    serverError,
    serverCode,
    correlationId
  });

  logSafeDiagnostic({
    operation,
    code: classified.code,
    httpStatus: classified.httpStatus,
    correlationId: classified.correlationId,
    sanitizedMessage: serverError || message
  });

  return classified;
}

export async function fetchShopsQueueSummary(
  ids: string[]
): Promise<Record<string, ShopQueueSummaryMetric>> {
  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as {
    rpc: (
      fn: string,
      args: { ids: string[] }
    ) => Promise<{ data: QueueSummaryRow[] | null; error: unknown }>;
  };
  const { data: queueSummary, error: queueError } = await rpcClient.rpc('queue_summary_for', {
    ids
  });
  if (queueError) throw queueError;

  const shopInfoMap: Record<string, ShopQueueSummaryMetric> = {};
  if (!Array.isArray(queueSummary)) throw new Error('Queue unavailable');
  queueSummary.forEach(row => {
    shopInfoMap[row.shop_id] = {
      count: row.waiting_count,
      totalWait: row.estimated_wait_minutes
    };
  });
  return shopInfoMap;
}

export async function fetchApprovedShops(
  center: { latitude: number; longitude: number } | null,
  radius: number,
  viewport?: { north: number; south: number; west: number; east: number } | null
) {
  let query = getSupabaseClient()
    .from('shops')
    .select('*, services(name,price,is_active), barbers(id,name,display_name,is_active)')
    .eq('status', 'approved');
  if (viewport) {
    const { north, south, east, west } = viewport;
    query = query.gte('latitude', south).lte('latitude', north);
    if (Math.abs(east - west) < 360) {
      const wrap = (x: number) => ((((x + 180) % 360) + 360) % 360) - 180;
      const left = wrap(west),
        right = wrap(east);
      query =
        left <= right
          ? query.gte('longitude', left).lte('longitude', right)
          : query.or(`longitude.gte.${left},longitude.lte.${right}`);
    }
  } else if (center) {
    const lat = radius / 110,
      lon = lat / Math.max(0.1, Math.cos((center.latitude * Math.PI) / 180));
    query = query
      .gte('latitude', center.latitude - lat)
      .lte('latitude', center.latitude + lat)
      .gte('longitude', center.longitude - lon)
      .lte('longitude', center.longitude + lon);
  }
  const { data, error } = await query.order('name').limit(250);
  if (error || !data) throw new Error('Could not refresh shops. Check your connection.');
  return (
    data as unknown as (Shop & {
      services: Pick<Service, 'name' | 'price' | 'is_active'>[];
      barbers?: Pick<Barber, 'id' | 'name' | 'display_name' | 'is_active'>[];
    })[]
  ).map(({ services, barbers, ...shop }): ShopWithQueueInfo => {
    const activeServices = (services ?? []).filter(s => s.is_active);
    const prices = activeServices.filter(s => s.price != null).map(s => s.price);
    const activeBarbers = (barbers ?? []).filter(b => b.is_active);
    return {
      ...shop,
      minPrice: prices.length ? Math.min(...prices) : undefined,
      serviceNames: activeServices.map(s => s.name),
      barberNames: activeBarbers
        .map(b => b.display_name || b.name)
        .filter((n): n is string => Boolean(n && n.trim())),
      hasAvailableBarber: activeBarbers.length > 0,
      ...queueSnapshot()
    };
  });
}

export async function fetchShopCatalog(shopId: string) {
  const supabase = getSupabaseClient();
  const [svc, barbers, policy, holidays, staffSvcRes, facilitiesRes, apptsRes] = await Promise.all([
    supabase
      .from('services')
      .select('*')
      .eq('shop_id', shopId)
      .eq('is_active', true)
      .order('display_order', { ascending: true })
      .order('price'),
    supabase.from('barbers').select('*').eq('shop_id', shopId).eq('is_active', true),
    supabase.rpc('get_fee_policy'),
    supabase.from('shop_holidays').select('holiday_date').eq('shop_id', shopId),
    supabase.from('staff_services').select('*').eq('shop_id', shopId).eq('is_active', true),
    supabase.from('salon_facilities').select('*').eq('shop_id', shopId).maybeSingle(),
    supabase
      .from('appointments')
      .select('id, selected_stylist_id, appointment_start, appointment_end, appointment_status')
      .eq('shop_id', shopId)
      .in('appointment_status', ['pending_payment', 'confirmed', 'checked_in', 'in_service'])
      .gte('appointment_end', new Date().toISOString())
  ]);

  const policyData = policy.data as {
    online_paise?: number;
    online_fee_enabled?: boolean;
    fees_enabled?: boolean;
  } | null;
  const fee = policyData?.online_paise;
  const feesEnabled = policyData?.online_fee_enabled ?? policyData?.fees_enabled ?? false;

  if (svc.error || barbers.error || policy.error || holidays.error) {
    const firstErr = svc.error || barbers.error || policy.error || holidays.error;
    logSafeDiagnostic({
      operation: 'fetchShopCatalog',
      code: policy.error
        ? 'PAYMENT_CONFIG_MISSING'
        : holidays.error
          ? 'HOLIDAYS_FETCH_ERROR'
          : 'CATALOG_FETCH_ERROR',
      dbCode:
        typeof firstErr === 'object' && firstErr && 'code' in firstErr
          ? String((firstErr as { code: unknown }).code)
          : undefined,
      sanitizedMessage: sanitizeDiagnosticText(firstErr)
    });
    if (policy.error) {
      throw new CheckoutError({
        code: 'PAYMENT_CONFIG_MISSING',
        message: 'Fee policy is unavailable on the server. Refresh prices and retry.'
      });
    }
    if (holidays.error) {
      throw new CheckoutError({
        code: 'NETWORK_UNAVAILABLE',
        message: 'Unable to load available dates. Please try again.'
      });
    }
    throw new CheckoutError({
      code: 'NETWORK_UNAVAILABLE',
      message: 'Unable to load services and stylist availability. Check your connection and retry.'
    });
  }

  if (fee == null || !Number.isSafeInteger(fee) || fee < 0) {
    throw new CheckoutError({
      code: 'PAYMENT_CONFIG_MISSING',
      message: 'Convenience fee policy is not configured properly on the server.'
    });
  }

  const holidayDates = Array.isArray(holidays.data)
    ? (holidays.data as { holiday_date: string }[]).map(h => String(h.holiday_date).slice(0, 10))
    : [];

  return {
    services: svc.data as Service[],
    barbers: barbers.data as Barber[],
    fee,
    feesEnabled,
    holidayDates,
    staffServices:
      !staffSvcRes.error && Array.isArray(staffSvcRes.data)
        ? (staffSvcRes.data as StaffService[])
        : [],
    facilities:
      !facilitiesRes.error && facilitiesRes.data ? (facilitiesRes.data as SalonFacilities) : null,
    upcomingAppointments:
      !apptsRes.error && Array.isArray(apptsRes.data)
        ? (apptsRes.data as Pick<
            Appointment,
            | 'id'
            | 'selected_stylist_id'
            | 'appointment_start'
            | 'appointment_end'
            | 'appointment_status'
          >[])
        : []
  };
}

export async function joinShopQueue(body: {
  shop_id: string;
  service_id: string;
  service_ids?: string[];
  barber_id: string | null;
  preferred_gender?: string | null;
  customer_notes?: string | null;
  expected_fee_paise: number;
  fees_enabled?: boolean;
}): Promise<{ entryId?: string; url?: string; orderId?: string; testMode?: boolean }> {
  const supabase = getSupabaseClient();
  const serviceIds =
    Array.isArray(body.service_ids) && body.service_ids.length > 0
      ? body.service_ids
      : [body.service_id];
  const payload = {
    shop_id: body.shop_id,
    service_id: serviceIds[0],
    service_ids: serviceIds,
    barber_id: body.barber_id,
    preferred_gender: body.preferred_gender ?? null,
    customer_notes: body.customer_notes ?? null,
    expected_fee_paise: body.expected_fee_paise
  };

  const { data, error } = await supabase.functions.invoke('checkout', { body: payload });

  if (!error && data) {
    const ticket =
      typeof data.ticket === 'string' ? data.ticket : (data.ticket?.entry_id ?? data.ticket?.id);
    if (typeof ticket === 'string' && ticket && body.expected_fee_paise === 0) {
      return { entryId: ticket, testMode: body.fees_enabled === false };
    }
    return {
      url: checkoutUrl(data.url),
      orderId: typeof data.order_id === 'string' ? data.order_id : undefined
    };
  }

  const classified = error
    ? await parseEdgeInvokeError(error, 'checkout.joinShopQueue')
    : new CheckoutError({
        code: 'SERVER_ERROR',
        message: 'Checkout returned an empty response. Please retry.'
      });

  // Zero-Fee Test Mode: ONLY allowed when server platform_settings has fees_enabled = false (fee = 0).
  if (
    body.expected_fee_paise === 0 &&
    body.fees_enabled === false &&
    (classified.code === 'FUNCTION_NOT_DEPLOYED' || classified.code === 'NETWORK_UNAVAILABLE')
  ) {
    if (serviceIds.length > 1 || body.preferred_gender || body.customer_notes) {
      const { data: multiData, error: multiErr } = await callSupabaseRpc<{ ticket?: string }>(
        'join_multi_service_zero_fee_queue',
        {
          p_shop_id: body.shop_id,
          p_service_ids: serviceIds,
          p_barber_id: body.barber_id,
          p_preferred_gender: body.preferred_gender ?? null,
          p_customer_notes: body.customer_notes ?? null
        }
      );
      if (multiErr) {
        const rpcMsg = sanitizeDiagnosticText(multiErr);
        throw classifyServerBusinessMessage(rpcMsg);
      }
      if (multiData?.ticket) {
        return { entryId: multiData.ticket, testMode: true };
      }
    } else {
      const { data: rpcData, error: rpcError } = await callSupabaseRpc<{ ticket?: string }>(
        'join_zero_fee_queue',
        {
          p_shop_id: body.shop_id,
          p_service_id: serviceIds[0],
          p_barber_id: body.barber_id
        }
      );
      if (rpcError) {
        const rpcMsg = sanitizeDiagnosticText(rpcError);
        logSafeDiagnostic({
          operation: 'rpc.join_zero_fee_queue',
          dbCode:
            typeof rpcError === 'object' && rpcError && 'code' in rpcError
              ? String((rpcError as { code: unknown }).code)
              : undefined,
          sanitizedMessage: rpcMsg
        });
        throw classifyServerBusinessMessage(rpcMsg);
      }
      if (rpcData?.ticket) {
        return { entryId: rpcData.ticket, testMode: true };
      }
    }
  }

  throw classified;
}

export async function bookShopAppointment(body: {
  shop_id: string;
  service_ids: string[];
  appointment_start: string;
  stylist_id: string | null;
  preferred_gender?: string | null;
  customer_notes?: string | null;
}): Promise<{
  appointmentId: string;
  appointmentStatus: string;
  requiresPayment: boolean;
  convenienceFeePaise: number;
}> {
  const { data, error } = await callSupabaseRpc<{
    appointment_id?: string;
    appointment_status?: string;
    requires_payment?: boolean;
    convenience_fee_paise?: number;
  }>('book_salon_appointment', {
    p_shop_id: body.shop_id,
    p_service_ids: body.service_ids,
    p_appointment_start: body.appointment_start,
    p_stylist_id: body.stylist_id,
    p_preferred_gender: body.preferred_gender ?? null,
    p_customer_notes: body.customer_notes ?? null
  });
  if (error) {
    throw classifyServerBusinessMessage(sanitizeDiagnosticText(error));
  }
  const row = data ?? {};
  if (!row.appointment_id) {
    throw new CheckoutError({
      code: 'SERVER_ERROR',
      message: 'Appointment confirmation failed. Please retry.'
    });
  }
  return {
    appointmentId: row.appointment_id,
    appointmentStatus: row.appointment_status || 'confirmed',
    requiresPayment: Boolean(row.requires_payment),
    convenienceFeePaise: Number(row.convenience_fee_paise ?? 0)
  };
}

export async function checkoutAppointmentFee(body: {
  shop_id: string;
  appointment_id: string;
  expected_fee_paise: number;
}): Promise<{ url?: string; orderId?: string; confirmed?: boolean }> {
  const { data, error } = await getSupabaseClient().functions.invoke('checkout', {
    body: {
      shop_id: body.shop_id,
      appointment_id: body.appointment_id,
      expected_fee_paise: body.expected_fee_paise
    }
  });
  if (!error && data) {
    if (data.confirmed) {
      return { confirmed: true };
    }
    return {
      url: checkoutUrl(data.url),
      orderId: typeof data.order_id === 'string' ? data.order_id : undefined
    };
  }
  throw error
    ? await parseEdgeInvokeError(error, 'checkout.appointment')
    : new CheckoutError({
        code: 'SERVER_ERROR',
        message: 'Could not start appointment fee checkout. Please retry.'
      });
}

export async function fetchCustomerSalonPreference(
  customerId: string
): Promise<SalonFilterCategory | null> {
  try {
    const { data, error } = await getSupabaseClient()
      .from('customer_salon_preferences')
      .select('preferred_salon_type')
      .eq('customer_id', customerId)
      .maybeSingle();
    if (error || !data) return null;
    const val = (data as { preferred_salon_type?: string }).preferred_salon_type;
    if (val === 'all' || val === 'men' || val === 'women' || val === 'unisex') return val;
    return null;
  } catch {
    return null;
  }
}

export async function saveCustomerSalonPreference(
  customerId: string,
  category: SalonFilterCategory
): Promise<void> {
  try {
    await getSupabaseClient()
      .from('customer_salon_preferences')
      .upsert({ customer_id: customerId, preferred_salon_type: category } as never, {
        onConflict: 'customer_id'
      });
  } catch {
    // Non-critical preference sync failure; device storage remains source
  }
}

export async function verifyPendingOrder(orderId: string): Promise<{
  orderId: string;
  status: string;
  queueId: string | null;
}> {
  const { data, error } = await getSupabaseClient().functions.invoke('checkout', {
    body: { action: 'verify_order', order_id: orderId }
  });
  if (error || !data) {
    throw error
      ? await parseEdgeInvokeError(error, 'checkout.verifyPendingOrder')
      : new CheckoutError({
          code: 'SERVER_ERROR',
          message: 'Could not verify payment status right now.'
        });
  }
  return {
    orderId: String((data as { order_id?: string }).order_id || orderId),
    status: String((data as { status?: string }).status || 'pending'),
    queueId: (data as { queue_id?: string | null }).queue_id ?? null
  };
}

export async function cancelPendingCheckout(orderId: string): Promise<void> {
  const { error } = await getSupabaseClient().functions.invoke('checkout', {
    body: { action: 'cancel', order_id: orderId }
  });
  if (error) {
    throw await parseEdgeInvokeError(error, 'checkout.cancelPendingCheckout');
  }
}

export async function fetchCustomerFavourites(customerId: string): Promise<string[] | null> {
  try {
    const { data, error } = await getSupabaseClient()
      .from('customer_favourites')
      .select('shop_id')
      .eq('customer_id', customerId);
    if (error || !data) return null;
    return (data as { shop_id: string }[]).map(row => row.shop_id);
  } catch {
    return null;
  }
}

export async function syncCustomerFavourite(
  customerId: string,
  shopId: string,
  isFavourite: boolean
): Promise<void> {
  const client = getSupabaseClient();
  if (isFavourite) {
    await client
      .from('customer_favourites')
      .insert({ customer_id: customerId, shop_id: shopId } as never);
  } else {
    await client
      .from('customer_favourites')
      .delete()
      .eq('customer_id', customerId)
      .eq('shop_id', shopId);
  }
}
