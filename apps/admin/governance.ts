import { buildCsvWithBom, getSupabaseClient, Profile, Shop } from '@quickcut/shared';
import { useState, useEffect, useCallback } from 'react';

type State = 'active' | 'suspended' | 'deactivated' | 'deletion_requested';
export type AdminScope =
  'super_admin' | 'support_admin' | 'finance_admin' | 'verification_admin' | 'regional_manager';

export const ADMIN_SCOPES: readonly { key: AdminScope; label: string }[] = [
  { key: 'super_admin', label: 'Super Admin' },
  { key: 'support_admin', label: 'Support Admin' },
  { key: 'finance_admin', label: 'Finance Admin' },
  { key: 'verification_admin', label: 'Verification Admin' },
  { key: 'regional_manager', label: 'Regional Manager' }
];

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
  const [activeScope, setActiveScope] = useState<AdminScope | null>(null);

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

  async function setAdminScope(scope: AdminScope) {
    setBusy(true);
    try {
      await rpc('admin_set_admin_scope', { p_user_id: id, p_scope: scope });
      setActiveScope(scope);
      setMessage('Admin scope updated to ' + scope.replace('_', ' '));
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
    setAdminScope,
    activeScope,
    owner,
    setOwner
  };
}

export type Policy = {
  online_paise: number;
  walkin_paise: number;
  configured_online_paise?: number;
  configured_walkin_paise?: number;
  online_fee_enabled?: boolean;
  walkin_fee_enabled?: boolean;
  fees_enabled?: boolean;
  frequency: string;
  maintenance_mode?: boolean;
  min_app_version?: string;
  settlement_due_days?: number;
  fee_effective_at?: string;
};

export type FeeSettingHistoryEntry = {
  id: string;
  action: string;
  user_id: string | null;
  actor_name: string | null;
  payload: Record<string, unknown>;
  created_at: string;
};

export type PaymentBackendHealth = {
  checked: boolean;
  deployed: boolean;
  razorpayConfigured: boolean;
  testModeKeys: boolean;
};

export async function checkPaymentBackendHealth(): Promise<PaymentBackendHealth> {
  try {
    const { data, error } = await getSupabaseClient().functions.invoke('checkout', {
      body: { action: 'health' }
    });
    if (error || !data || typeof data !== 'object') {
      return { checked: true, deployed: false, razorpayConfigured: false, testModeKeys: false };
    }
    const payload = data as {
      ok?: boolean;
      razorpay_configured?: boolean;
      test_mode_keys?: boolean;
    };
    return {
      checked: true,
      deployed: Boolean(payload.ok),
      razorpayConfigured: Boolean(payload.razorpay_configured),
      testModeKeys: Boolean(payload.test_mode_keys)
    };
  } catch {
    return { checked: true, deployed: false, razorpayConfigured: false, testModeKeys: false };
  }
}

export type SettlementShopRow = {
  shop_id: string;
  shop_name: string;
  address: string;
  city: string | null;
  district: string | null;
  owner_id: string;
  owner_name: string | null;
  shop_status: string;
  balance_paise: number;
  collected_paise: number;
  settled_paise: number;
  online_paise: number;
  refunded_paise: number;
  reversed_paise: number;
  uncollected_paise: number;
  open_disputes: number;
  settlement_status: string;
};

export type SettlementOverview = {
  frequency: string;
  settlement_due_days: number;
  total_pending_paise: number;
  total_collected_paise: number;
  total_settled_paise: number;
  total_uncollected_paise: number;
  total_online_paise: number;
  total_refunded_paise: number;
  open_disputes_count: number;
  shops: SettlementShopRow[];
};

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
  const [online, setOnline] = useState('0');
  const [walkin, setWalkin] = useState('0');
  const [frequency, setFrequency] = useState('weekly');
  const [onlineFeeEnabled, setOnlineFeeEnabled] = useState(false);
  const [walkinFeeEnabled, setWalkinFeeEnabled] = useState(false);
  const [feesEnabled, setFeesEnabled] = useState(false);
  const [feeEffectiveAt, setFeeEffectiveAt] = useState<string | null>(null);
  const [backendHealth, setBackendHealth] = useState<PaymentBackendHealth>({
    checked: false,
    deployed: false,
    razorpayConfigured: false,
    testModeKeys: false
  });
  const [feeHistory, setFeeHistory] = useState<FeeSettingHistoryEntry[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [shopId, setShopId] = useState('');
  const [balance, setBalance] = useState<Balance | null>(null);
  const [overview, setOverview] = useState<SettlementOverview | null>(null);
  const [error, setError] = useState('');

  const probeBackend = useCallback(async () => {
    const res = await checkPaymentBackendHealth();
    setBackendHealth(res);
    return res;
  }, []);

  const load = useCallback(async () => {
    setBusy(true);
    setMessage('');
    try {
      const [data, ov, hist, health] = await Promise.all([
        rpc<Policy>('get_fee_policy'),
        rpc<SettlementOverview>('admin_settlement_overview').catch(() => null),
        rpc<FeeSettingHistoryEntry[]>('get_fee_settings_history').catch(() => []),
        checkPaymentBackendHealth()
      ]);
      const rawOnline = data.configured_online_paise ?? data.online_paise ?? 0;
      const rawWalkin = data.configured_walkin_paise ?? data.walkin_paise ?? 0;
      setOnline(String(rawOnline / 100));
      setWalkin(String(rawWalkin / 100));
      setFrequency(data.frequency || 'weekly');
      setOnlineFeeEnabled(data.online_fee_enabled ?? false);
      setWalkinFeeEnabled(data.walkin_fee_enabled ?? false);
      setFeesEnabled(data.fees_enabled ?? false);
      setFeeEffectiveAt(data.fee_effective_at ?? null);
      if (Array.isArray(hist)) setFeeHistory(hist);
      setBackendHealth(health);
      if (ov) setOverview(ov);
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
  const onlinePaiseParsed = Math.round(Number(online || '0') * 100);
  const walkinPaiseParsed = Math.round(Number(walkin || '0') * 100);
  const effectiveOnlineLabel =
    onlineFeeEnabled && onlinePaiseParsed > 0
      ? `₹${onlinePaiseParsed / 100} (Enabled)`
      : 'FREE (₹0)';
  const effectiveWalkinLabel =
    walkinFeeEnabled && walkinPaiseParsed > 0
      ? `₹${walkinPaiseParsed / 100} (Enabled)`
      : 'FREE (₹0)';

  const statusSummary =
    !onlineFeeEnabled && !walkinFeeEnabled
      ? 'Payment collection: Disabled (₹0 test mode)'
      : onlinePaiseParsed === 0 && walkinPaiseParsed === 0
        ? 'Payment collection: Disabled (All fees ₹0)'
        : `Online: ${effectiveOnlineLabel} · Walk-in: ${effectiveWalkinLabel}`;

  const confirmation =
    `Save payment & convenience fee settings?\n` +
    `• Online Fee: ${effectiveOnlineLabel}\n` +
    `• Walk-in Fee: ${effectiveWalkinLabel}\n` +
    `• Settlement Frequency: ${frequency}\n` +
    `Existing historical transactions retain their original fees.`;

  async function save() {
    if (!valid || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const liveHealth = await checkPaymentBackendHealth();
      setBackendHealth(liveHealth);
      const ready = liveHealth.deployed && liveHealth.razorpayConfigured;

      if (onlineFeeEnabled && onlinePaiseParsed > 0 && !ready) {
        throw new Error(
          'Cannot enable paid online convenience fee: deploy the "checkout" Edge Function and set Razorpay test secrets first.'
        );
      }

      const updated = await rpc<Policy>('set_payment_fee_settings', {
        p_online_fee_enabled: onlineFeeEnabled,
        p_walkin_fee_enabled: walkinFeeEnabled,
        p_online_paise: onlinePaiseParsed,
        p_walkin_paise: walkinPaiseParsed,
        p_frequency: frequency,
        p_backend_ready: ready
      });
      setOnlineFeeEnabled(updated.online_fee_enabled ?? false);
      setWalkinFeeEnabled(updated.walkin_fee_enabled ?? false);
      setFeesEnabled(updated.fees_enabled ?? false);
      setFeeEffectiveAt(updated.fee_effective_at ?? null);
      const hist = await rpc<FeeSettingHistoryEntry[]>('get_fee_settings_history').catch(
        () => null
      );
      if (Array.isArray(hist)) setFeeHistory(hist);
      setMessage('Saved. Previous transactions keep their original fees.');
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const overviewMatches = (overview?.shops ?? []).filter(s => {
    const matchesStatus = statusFilter === 'all' || s.settlement_status === statusFilter;
    const q = query.trim().toLowerCase();
    const matchesQuery =
      !q ||
      [s.shop_name, s.address, s.city ?? '', s.district ?? '', s.owner_name ?? '', s.shop_id]
        .join(' ')
        .toLowerCase()
        .includes(q);
    return matchesStatus && matchesQuery;
  });

  const matches = shops
    .filter(s =>
      [s.name, s.address, s.city ?? '', s.district ?? '', s.id]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase())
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

  const overviewCsv = buildCsvWithBom(
    [
      'Shop',
      'Owner',
      'City',
      'District',
      'Status',
      'Outstanding INR',
      'Collected INR',
      'Settled INR',
      'Uncollected INR',
      'Online INR',
      'Refunded INR',
      'Open Disputes'
    ],
    overviewMatches.map(s => [
      s.shop_name,
      s.owner_name ?? '',
      s.city ?? '',
      s.district ?? '',
      s.settlement_status,
      (s.balance_paise / 100).toFixed(2),
      (s.collected_paise / 100).toFixed(2),
      (s.settled_paise / 100).toFixed(2),
      (s.uncollected_paise / 100).toFixed(2),
      (s.online_paise / 100).toFixed(2),
      (s.refunded_paise / 100).toFixed(2),
      s.open_disputes
    ])
  );

  return {
    async decide(dispute: string, decision: string, entry: string | null = null) {
      setBusy(true);
      try {
        await rpc('resolve_dispute', { dispute, decision, entry });
        select(shopId);
        void load();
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
    onlineFeeEnabled,
    setOnlineFeeEnabled,
    walkinFeeEnabled,
    setWalkinFeeEnabled,
    frequency,
    setFrequency,
    feesEnabled,
    feeEffectiveAt,
    backendHealth,
    probeBackend,
    statusSummary,
    feeHistory,
    busy,
    valid,
    save,
    load,
    confirmation,
    message,
    query,
    setQuery,
    statusFilter,
    setStatusFilter,
    matches,
    overview,
    overviewMatches,
    overviewCsv,
    selected,
    select,
    rows,
    error,
    balance
  };
}

export type FeatureFlag = { key: string; enabled: boolean; description: string | null };

export function usePlatformOps() {
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [recoveryDays, setRecoveryDays] = useState(30);
  const [flags, setFlags] = useState<FeatureFlag[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const loadOps = useCallback(async () => {
    try {
      const [feePol, accPol, flagRows] = await Promise.all([
        rpc<Policy>('get_fee_policy'),
        rpc<{ recovery_days: number }>('get_account_policy').catch(() => ({ recovery_days: 30 })),
        getSupabaseClient().from('feature_flags').select('key,enabled,description').order('key')
      ]);
      setPolicy(feePol);
      setRecoveryDays(accPol.recovery_days ?? 30);
      if (Array.isArray(flagRows.data)) setFlags(flagRows.data as FeatureFlag[]);
    } catch (err) {
      setNotice(errorText(err));
    }
  }, []);

  useEffect(() => {
    void loadOps();
  }, [loadOps]);

  async function saveServerPolicy(input: {
    onlinePaise: number;
    walkinPaise: number;
    frequency: string;
    feesEnabled: boolean;
    maintenanceMode: boolean;
    minAppVersion: string;
    settlementDueDays: number;
    recoveryDays: number;
  }) {
    setBusy(true);
    setNotice('');
    try {
      const updated = await rpc<Policy>('set_platform_operational_settings', {
        p_online_paise: input.onlinePaise,
        p_walkin_paise: input.walkinPaise,
        p_frequency: input.frequency,
        p_fees_enabled: input.feesEnabled,
        p_maintenance_mode: input.maintenanceMode,
        p_min_app_version: input.minAppVersion,
        p_settlement_due_days: input.settlementDueDays
      });
      await rpc('set_account_policy', { p_recovery_days: input.recoveryDays });
      setPolicy(updated);
      setRecoveryDays(input.recoveryDays);
      setNotice('Server platform settings and recovery policy saved.');
    } catch (err) {
      setNotice(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function toggleFlag(key: string, enabled: boolean) {
    setBusy(true);
    try {
      await rpc('set_feature_flag', { p_key: key, p_enabled: enabled });
      setFlags(prev => prev.map(f => (f.key === key ? { ...f, enabled } : f)));
      setNotice(`Feature flag "${key}" set to ${enabled ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      setNotice(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return { policy, recoveryDays, flags, busy, notice, loadOps, saveServerPolicy, toggleFlag };
}
