import { getSupabaseClient, Profile, Shop } from '@quickcut/shared';
import { useState, useEffect, useCallback } from 'react';

type State = 'active' | 'suspended' | 'deactivated' | 'deletion_requested';
type Preview = {
  state: State;
  days: number;
  recovery_until: string | null;
  shops: { id: string; name: string }[];
  tickets: number;
  staff_links: number;
};
export const accessLabel = (profile: Profile) =>
  (profile as Profile & { account_state?: State }).account_state?.replace(/_/g, ' ') || 'Unknown';
export const actions: Record<State, string> = {
  active: 'Restore access',
  suspended: 'Suspend',
  deactivated: 'Deactivate',
  deletion_requested: 'Request deletion'
};
export const errorText = (err: unknown) =>
  err instanceof Error ? err.message : 'Request failed. Please retry.';

async function rpc<T>(name: string, params: Record<string, unknown> = {}): Promise<T> {
  const client = getSupabaseClient() as unknown as {
    rpc: (
      name: string,
      params: Record<string, unknown>
    ) => Promise<{ data: unknown; error: { message: string } | null }>;
  };
  const { data, error } = await client.rpc(name, params);
  if (error) throw new Error(error.message);
  if (data && typeof data === 'object' && 'success' in data && data.success === false)
    throw new Error('Request rejected.');
  return data as T;
}

export function useAccountAccess(id: string, onUpdated: (state: State) => void) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [owner, setOwner] = useState('');
  const load = useCallback(async () => {
    try {
      const data = await rpc<Preview>('admin_account_preview', { p_user_id: id });
      if (!data) throw new Error('Account unavailable.');
      setPreview(data);
    } catch (e) {
      setMessage(errorText(e));
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);
  async function change(state: State) {
    setBusy(true);
    try {
      await rpc('admin_set_account_state', {
        p_user_id: id,
        p_state: state,
        p_reason: reason.trim() || actions[state]
      });
      onUpdated(state);
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function transfer(shopId: string) {
    setBusy(true);
    try {
      await rpc('admin_transfer_shop', { p_shop_id: shopId, p_from: id, p_to: owner.trim() });
      setMessage('Ownership transferred.');
      setOwner('');
      await load();
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const description = preview
    ? [
        preview.state.replace(/_/g, ' '),
        preview.shops.length + ' shops',
        preview.tickets + ' tickets',
        preview.staff_links + ' staff links'
      ].join(' · ')
    : 'Loading account…';
  const notice = preview?.recovery_until
    ? 'Recover by ' + new Date(preview.recovery_until).toLocaleString()
    : 'Deletion requests allow ' + preview?.days + ' days for recovery.';
  const options = preview
    ? (Object.keys(actions) as State[]).filter(
        state =>
          state !== preview.state && (preview.state !== 'deletion_requested' || state === 'active')
      )
    : [];
  return {
    description,
    notice,
    options,
    preview,
    busy,
    message,
    reason,
    setReason,
    change,
    transfer,
    owner,
    setOwner
  };
}

type Policy = { online_paise: number; walkin_paise: number; frequency: string };
type Balance = {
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
  entries: { id: string; created_at: string; amount_paise: number; kind: string }[];
};
export const rupees = (value: number) => '₹' + (value / 100).toFixed(2);
export const frequencies = ['daily', 'weekly', 'monthly'];
export function useFinance(shops: Shop[]) {
  const [online, setOnline] = useState('');
  const [walkin, setWalkin] = useState('');
  const [frequency, setFrequency] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [shopId, setShopId] = useState('');
  const [balance, setBalance] = useState<Balance | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setBusy(true);
    setMessage('');
    try {
      const data = await rpc<Policy>('get_fee_policy');
      setOnline(String(data.online_paise / 100));
      setWalkin(String(data.walkin_paise / 100));
      setFrequency(data.frequency);
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const valid =
    frequencies.includes(frequency) && [online, walkin].every(v => /^\d{1,6}(\.\d{1,2})?$/.test(v));
  const confirmation =
    'Apply ₹' +
    online +
    ' online and ₹' +
    walkin +
    ' walk-in fees to new bookings with ' +
    frequency +
    ' settlements?';
  async function save() {
    if (!valid || busy) return;
    setBusy(true);
    try {
      await rpc('set_fee_policy', {
        p_online_paise: Math.round(Number(online) * 100),
        p_walkin_paise: Math.round(Number(walkin) * 100),
        p_frequency: frequency
      });
      setMessage('Saved. Previous transactions keep their original fees.');
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const matches = shops
    .filter(s =>
      [s.name, s.address, s.id].join(' ').toLowerCase().includes(query.trim().toLowerCase())
    )
    .slice(0, 20);
  const selected = shops.find(s => s.id === shopId);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!shopId) return;
    let active = true;
    rpc<Balance>('settlement_summary', { p_shop_id: shopId })
      .then(res => {
        if (active) setBalance(res);
      })
      .catch(err => {
        if (active) setError(errorText(err));
      });
    return () => {
      active = false;
    };
  }, [shopId, revision]);
  function select(id: string) {
    setShopId(id);
    setRevision(v => v + 1);
    setBalance(null);
    setError('');
  }
  const rows = balance
    ? [
        'Outstanding ' + rupees(balance.balance_paise),
        'Collected ' + rupees(balance.collected_paise),
        'Online receipts ' + rupees(balance.online_paise),
        'Online refunded ' + rupees(balance.refunded_paise),
        'Reversed ' + rupees(balance.reversed_paise),
        'Settled ' + rupees(balance.settled_paise),
        'Uncollected ' + rupees(balance.uncollected_paise),
        'Eligible walk-ins ' + balance.eligible_count,
        'Today ' + rupees(balance.today_paise),
        'Next due ' + (balance.next_due || '—')
      ]
    : [];
  return {
    async decide(dispute: string, decision: string, entry: string | null = null) {
      setBusy(true);
      try {
        await rpc('resolve_dispute', { dispute, decision, entry });
        select(shopId);
      } catch (err) {
        setError(errorText(err));
      } finally {
        setBusy(false);
      }
    },
    online,
    setOnline,
    walkin,
    setWalkin,
    frequency,
    setFrequency,
    busy,
    valid,
    save,
    load,
    confirmation,
    message,
    query,
    setQuery,
    matches,
    selected,
    select,
    rows,
    error,
    balance
  };
}
