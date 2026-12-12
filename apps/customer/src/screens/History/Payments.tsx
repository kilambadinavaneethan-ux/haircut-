import React, { useState, useEffect } from 'react';
import { Linking, Alert } from 'react-native';
import { getSupabaseClient } from '@quickcut/shared';
import { AppText, Card, Button } from '@quickcut/ui';
import { checkoutUrl } from '../../utils/queueState';
type Order = {
  id: string;
  amount_paise: number;
  status: string;
  created_at: string;
  checkout_url: string | null;
  expires_at: string;
  shop: { name: string } | null;
};
export function Payments({ customerId, refreshing }: { customerId: string; refreshing: boolean }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    if (!refreshing) {
      void (async () => {
        try {
          const { data, error } = await getSupabaseClient()
            .from('payment_orders')
            .select('id,amount_paise,status,created_at,checkout_url,expires_at,shop:shops(name)')
            .eq('customer_id', customerId)
            .order('created_at', { ascending: false })
            .limit(20);
          if (error) throw error;
          if (alive) {
            setOrders(data as unknown as Order[]);
            setFailed(false);
          }
        } catch {
          if (alive) setFailed(true);
        }
      })();
    }
    return () => {
      alive = false;
    };
  }, [customerId, refreshing]);
  if (failed) return <AppText>Payments unavailable. Pull to retry.</AppText>;
  if (!orders.length) return null;
  return (
    <>
      <AppText weight="700">Recent QuickCut payments & refunds</AppText>
      {orders.map(order => {
        const pending = order.status === 'pending';
        const expired = pending && Date.parse(order.expires_at) <= Date.now();
        return (
          <Card key={order.id}>
            <AppText weight="700">
              {order.shop?.name} · ₹{order.amount_paise / 100} ·{' '}
              {expired ? 'expired' : order.status.replaceAll('_', ' ')}
            </AppText>
            <AppText variant="caption">{new Date(order.created_at).toLocaleString()}</AppText>
            <AppText variant="micro" selectable>
              Order {order.id}
            </AppText>
            {pending && !expired && order.checkout_url ? (
              <Button
                label="Resume checkout"
                onPress={async () => {
                  try {
                    await Linking.openURL(checkoutUrl(order.checkout_url));
                  } catch {
                    Alert.alert('Could not open checkout');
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
