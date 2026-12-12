import { getSupabaseClient } from '@quickcut/shared';
import { useEffect, useState } from 'react';
type Summary = {
  disputes: { id: string; status: string; reason: string }[];
  online_paise: number;
  refunded_paise: number;
  reversed_paise: number;
  balance_paise: number;
  collected_paise: number;
  settled_paise: number;
  uncollected_paise: number;
  eligible_count: number;
  today_paise: number;
  next_due: string;
  entries: { id: string; created_at: string; kind: string; amount_paise: number }[];
};
type Expense = { id: string; category: string; amount_paise: number; created_at: string };
type Client = {
  rpc: (name: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
  from: (table: 'shop_expenses') => {
    insert: (values: Record<string, unknown>) => Promise<{ error: unknown }>;
    select: (fields: string) => {
      eq: (
        col: string,
        id: string
      ) => {
        order: (
          col: string,
          opts: { ascending: boolean }
        ) => { limit: (n: number) => Promise<{ data: Expense[]; error: unknown }> };
      };
    };
  };
};
const db = () => getSupabaseClient() as unknown as Client;
export async function ownerRpc<T>(name: string, args?: Record<string, unknown>) {
  const { data, error } = await db().rpc(name, args);
  if (error || (data as { success?: boolean } | null)?.success === false)
    throw new Error('Request declined. Check your connection and shop access.');
  return data as T;
}
export async function readWalkinFee() {
  const policy = await ownerRpc<{ walkin_paise: number }>('get_fee_policy');
  if (!Number.isSafeInteger(policy.walkin_paise) || policy.walkin_paise < 0)
    throw new Error('Fee unavailable.');
  return policy.walkin_paise;
}
export type Method = 'cash' | 'upi' | 'unpaid';
export async function completeTicket(id: string, method: Method, feeCollected: boolean) {
  await ownerRpc('complete_with_collection', {
    p_entry_id: id,
    p_method: method,
    p_fee_collected: feeCollected
  });
}
function parsePaise(s: string) {
  const n = Math.round(Number(s) * 100);
  if (!/^\d+(?:\.\d{1,2})?$/.test(s.trim()) || !Number.isSafeInteger(n) || n <= 0)
    throw new Error('Enter a positive rupee amount with up to two decimals.');
  return n;
}
export const money = (paise: number) => '₹' + (paise / 100).toFixed(2);
export function useFinance(shopId: string, openUrl: (url: string) => Promise<unknown>) {
  const [data, setData] = useState<Summary | null>(null);
  const [expenses, setExpenses] = useState<Expense[] | null>(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [payment, setPayment] = useState('');
  const [reason, setReason] = useState('');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const refresh = () => setRevision(v => v + 1);
  useEffect(() => {
    let stopped = false;
    setData(null);
    setExpenses(null);
    void ownerRpc<Summary>('settlement_summary', { p_shop_id: shopId })
      .then(s => {
        if (!s || !Number.isSafeInteger(s.balance_paise)) throw Error();
        if (!stopped) setData(s);
      })
      .catch(() => {
        if (!stopped) setMessage('Settlement unavailable. Refresh to retry.');
      });
    void db()
      .from('shop_expenses')
      .select('id,category,amount_paise,created_at')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data, error }) => {
        if (!stopped && !error) setExpenses(data);
      })
      .catch(() => {
        if (!stopped) setExpenses(null);
      });
    return () => {
      stopped = true;
    };
  }, [shopId, revision]);
  async function run(action: () => Promise<string>) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      setMessage(await action());
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not complete this action.');
    } finally {
      setBusy(false);
    }
  }
  const pay = () =>
    run(async () => {
      const settlement_paise = parsePaise(payment);
      if (!data || settlement_paise > data.balance_paise)
        throw Error('Amount exceeds the balance.');
      const result = await getSupabaseClient().functions.invoke('checkout', {
        body: { shop_id: shopId, settlement_paise }
      });
      const url = result.data?.url;
      if (result.error || typeof url !== 'string' || !url.startsWith('https://'))
        throw Error('Payment link unavailable. Refresh before retrying.');
      await openUrl(url);
      setPayment('');
      return 'Refresh after checkout to see verified payments.';
    });
  const dispute = () =>
    run(async () => {
      if (!reason.trim()) throw Error('Describe your dispute.');
      await ownerRpc('raise_settlement_dispute', { p_shop_id: shopId, p_reason: reason.trim() });
      setReason('');
      refresh();
      return 'Dispute submitted for review.';
    });
  const save = () =>
    run(async () => {
      if (!category.trim()) throw Error('Enter an expense category.');
      const { error } = await db()
        .from('shop_expenses')
        .insert({ shop_id: shopId, category: category.trim(), amount_paise: parsePaise(amount) });
      if (error) throw Error('Expense could not be saved.');
      setAmount('');
      setCategory('');
      refresh();
      return 'Expense recorded.';
    });
  const entries = data?.entries ?? [];
  const statement = [
    'Timestamp,Type,Paise',
    ...entries.map(e => [e.created_at, e.kind, e.amount_paise].join(','))
  ].join('\n');
  return {
    data,
    entries,
    statement,
    expenses,
    expenseTotal: expenses?.reduce((sum, e) => sum + e.amount_paise, 0),
    busy,
    message,
    payment,
    setPayment,
    pay,
    refresh,
    reason,
    setReason,
    dispute,
    category,
    setCategory,
    amount,
    setAmount,
    save
  };
}
