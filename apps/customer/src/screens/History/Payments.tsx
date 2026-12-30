import React, { useState, useEffect, useCallback } from 'react';
import { AppState, Linking } from 'react-native';
import { getSupabaseClient } from '@quickcut/shared';
import { AppText, Card, Button, trimlyAlert } from '@quickcut/ui';
import {
  cancelPendingCheckout,
  joinShopQueue,
  verifyPendingOrder
} from '../../services/shopsService';
import { checkoutUrl } from '../../utils/queueState';

type Order = {
  id: string;
  shop_id: string;
  service_id: string | null;
  barber_id: string | null;
  amount_paise: number;
  status: string;
  payment_id: string | null;
  refund_id: string | null;
  created_at: string;
  checkout_url: string | null;
  expires_at: string;
  shop: { name: string } | null;
};

function getCustomerStatusCopy(
  order: Order,
  expired: boolean
): { title: string; subtitle: string } {
  if (order.status === 'paid' || order.status === 'captured') {
    return {
      title: 'Payment successful',
      subtitle: 'Your payment has been confirmed.'
    };
  }
  if (
    order.status === 'refund_pending' ||
    order.status === 'refunding' ||
    order.status === 'refunded'
  ) {
    return {
      title: order.status === 'refunded' ? 'Refund completed' : 'Refund initiated',
      subtitle: 'Your refund has been initiated.'
    };
  }
  if (order.status === 'pending' && !expired) {
    return {
      title: 'Payment pending',
      subtitle: 'Confirming your payment. You can safely close this screen.'
    };
  }
  return {
    title: 'Payment incomplete',
    subtitle: 'Payment could not be completed. Please check your payment status before retrying.'
  };
}

export function Payments({ customerId, refreshing }: { customerId: string; refreshing: boolean }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    try {
      const { data, error } = await getSupabaseClient()
        .from('payment_orders')
        .select(
          'id,shop_id,service_id,barber_id,amount_paise,status,payment_id,refund_id,created_at,checkout_url,expires_at,shop:shops(name)'
        )
        .eq('customer_id', customerId)
        .order('created_at', { ascending: false })
        .limit(20);
      if (error) throw error;
      setOrders(data as unknown as Order[]);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [customerId]);

  useEffect(() => {
    if (!refreshing) {
      void loadOrders();
    }
  }, [refreshing, loadOrders]);

  // Real-time payment updates (no aggressive polling!) + AppState foreground refresh
  useEffect(() => {
    const client = getSupabaseClient();
    const channel = client
      .channel(`customer-payments-${customerId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'payment_orders',
          filter: `customer_id=eq.${customerId}`
        },
        () => {
          void loadOrders();
        }
      )
      .subscribe();

    const appSub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        void loadOrders();
      }
    });

    return () => {
      appSub.remove();
      void client.removeChannel(channel);
    };
  }, [customerId, loadOrders]);

  if (failed) return <AppText>Payments unavailable. Pull to retry.</AppText>;
  if (!orders.length) return null;

  return (
    <>
      <AppText weight="700">Recent Trimmly payments &amp; refunds</AppText>
      {orders.map(order => {
        const pending = order.status === 'pending';
        const refundPending = order.status === 'refund_pending' || order.status === 'refunding';
        const expired = pending && Date.parse(order.expires_at) <= Date.now();
        const copy = getCustomerStatusCopy(order, expired);
        return (
          <Card key={order.id}>
            <AppText weight="700">
              {order.shop?.name || 'Trimmly Salon'} · ₹{(order.amount_paise / 100).toFixed(2)} ·{' '}
              {copy.title}
            </AppText>
            <AppText variant="caption" color="secondary">
              {copy.subtitle}
            </AppText>
            <AppText variant="caption">{new Date(order.created_at).toLocaleString()}</AppText>
            <AppText variant="micro" selectable>
              Order {order.id}
              {order.payment_id ? ` · Ref ${order.payment_id}` : ''}
              {order.refund_id ? ` · Refund ${order.refund_id}` : ''}
            </AppText>
            <AppText variant="micro" color="secondary">
              Method: Online (Razorpay) · Refund:{' '}
              {order.refund_id ? order.status.replaceAll('_', ' ') : 'None'}
            </AppText>
            {(pending && !expired) || refundPending ? (
              <Button
                label={refundPending ? 'Check Refund Status' : 'Verify Payment Status'}
                variant="outline"
                size="sm"
                loading={busyId === order.id}
                onPress={async () => {
                  setBusyId(order.id);
                  try {
                    const outcome = await verifyPendingOrder(order.id);
                    await loadOrders();
                    trimlyAlert(
                      'Payment Status',
                      outcome.status === 'paid'
                        ? 'Your payment has been confirmed.'
                        : `Current order status: ${outcome.status.replaceAll('_', ' ')}.`
                    );
                  } catch (err: unknown) {
                    const msg = err instanceof Error ? err.message : 'Unable to verify right now.';
                    trimlyAlert('Verification Unavailable', msg);
                  } finally {
                    setBusyId(null);
                  }
                }}
              />
            ) : null}
            {pending && !expired ? (
              <>
                {order.checkout_url ? (
                  <Button
                    label="Resume checkout"
                    disabled={busyId === order.id}
                    onPress={async () => {
                      try {
                        await Linking.openURL(checkoutUrl(order.checkout_url));
                      } catch {
                        trimlyAlert('Could not open checkout');
                      }
                    }}
                  />
                ) : null}
                <Button
                  label="Cancel Booking"
                  variant="outline"
                  size="sm"
                  loading={busyId === order.id}
                  onPress={async () => {
                    setBusyId(order.id);
                    try {
                      await cancelPendingCheckout(order.id);
                      setOrders(prev =>
                        prev.map(o => (o.id === order.id ? { ...o, status: 'expired' } : o))
                      );
                    } catch (err: unknown) {
                      const msg =
                        err instanceof Error ? err.message : 'Could not cancel pending checkout.';
                      trimlyAlert('Cancel Failed', msg);
                    } finally {
                      setBusyId(null);
                    }
                  }}
                />
              </>
            ) : null}
            {(order.status === 'expired' || expired) && order.service_id ? (
              <Button
                label="Retry Payment"
                variant="outline"
                size="sm"
                loading={busyId === order.id}
                onPress={async () => {
                  if (!order.service_id) return;
                  setBusyId(order.id);
                  try {
                    const next = await joinShopQueue({
                      shop_id: order.shop_id,
                      service_id: order.service_id,
                      barber_id: order.barber_id,
                      expected_fee_paise: order.amount_paise
                    });
                    if ('url' in next && next.url) {
                      await Linking.openURL(checkoutUrl(next.url));
                    } else if ('entryId' in next && next.entryId) {
                      trimlyAlert('Queue Joined', 'Your queue ticket is confirmed.');
                    }
                  } catch (err: unknown) {
                    const msg = err instanceof Error ? err.message : 'Checkout unavailable';
                    trimlyAlert('Retry Unavailable', msg);
                  } finally {
                    setBusyId(null);
                  }
                }}
              />
            ) : null}
          </Card>
        );
      })}
    </>
  );
}
