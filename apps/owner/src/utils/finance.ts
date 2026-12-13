import {
  buildCsvWithBom,
  calculateProfitAndLoss,
  deriveSettlementStatus,
  formatShopLocalDate,
  getSupabaseClient,
  type SettlementStatus
} from '@quickcut/shared';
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
  frequency?: string;
  entries: { id: string; created_at: string; kind: string; amount_paise: number }[];
};

type Expense = {
  id: string;
  category: string;
  amount_paise: number;
  expense_date?: string;
  description?: string | null;
  created_at: string;
};

type SalaryRecord = {
  id: string;
  staff_name: string;
  amount_paise: number;
  pay_month: string;
  status: string;
  notes?: string | null;
};

type Holiday = {
  id: string;
  holiday_date: string;
  reason: string | null;
};

export const EXPENSE_CATEGORIES = [
  'Rent',
  'Electricity',
  'Water',
  'Staff Salaries',
  'Barber Products',
  'Equipment',
  'Maintenance',
  'Other'
] as const;

type Client = {
  rpc: (name: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
  from: (table: 'shop_expenses' | 'staff_salary_records' | 'shop_holidays') => {
    insert: (values: Record<string, unknown>) => Promise<{ error: unknown }>;
    update: (values: Record<string, unknown>) => {
      eq: (col: string, val: string) => Promise<{ error: unknown }>;
    };
    delete: () => { eq: (col: string, val: string) => Promise<{ error: unknown }> };
    select: (fields: string) => {
      eq: (
        col: string,
        id: string
      ) => {
        order: (
          col: string,
          opts: { ascending: boolean }
        ) => { limit: (n: number) => Promise<{ data: unknown[]; error: unknown }> };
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
  const [salaries, setSalaries] = useState<SalaryRecord[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [payment, setPayment] = useState('');
  const [reason, setReason] = useState('');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(() =>
    formatShopLocalDate(Date.now(), 'Asia/Kolkata')
  );
  const [expenseDesc, setExpenseDesc] = useState('');
  const [holidayDate, setHolidayDate] = useState('');
  const [holidayReason, setHolidayReason] = useState('');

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
      .select('id,category,amount_paise,expense_date,description,created_at')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
      .limit(50)
      .then(({ data: expData, error }) => {
        if (!stopped && !error) setExpenses(expData as Expense[]);
      })
      .catch(() => {
        if (!stopped) setExpenses(null);
      });
    void db()
      .from('staff_salary_records')
      .select('id,staff_name,amount_paise,pay_month,status,notes')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data: salData, error }) => {
        if (!stopped && !error && Array.isArray(salData)) setSalaries(salData as SalaryRecord[]);
      })
      .catch(() => undefined);
    void db()
      .from('shop_holidays')
      .select('id,holiday_date,reason')
      .eq('shop_id', shopId)
      .order('holiday_date', { ascending: true })
      .limit(30)
      .then(({ data: holData, error }) => {
        if (!stopped && !error && Array.isArray(holData)) setHolidays(holData as Holiday[]);
      })
      .catch(() => undefined);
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

  const startCheckout = async (settlementPaise: number) => {
    if (!data || settlementPaise > data.balance_paise) throw Error('Amount exceeds the balance.');
    const result = await getSupabaseClient().functions.invoke('checkout', {
      body: { shop_id: shopId, settlement_paise: settlementPaise }
    });
    const url = result.data?.url;
    if (result.error || typeof url !== 'string' || !url.startsWith('https://'))
      throw Error('Payment link unavailable. Refresh before retrying.');
    await openUrl(url);
    setPayment('');
    return 'Refresh after checkout to see verified payments.';
  };

  const pay = () => run(() => startCheckout(parsePaise(payment)));
  const payFull = () =>
    run(async () => {
      if (!data || data.balance_paise <= 0) throw Error('No outstanding balance to pay.');
      return startCheckout(data.balance_paise);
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
        .insert({
          shop_id: shopId,
          category: category.trim(),
          amount_paise: parsePaise(amount),
          expense_date: expenseDate || formatShopLocalDate(Date.now(), 'Asia/Kolkata'),
          description: expenseDesc.trim() || null
        });
      if (error) throw Error('Expense could not be saved.');
      setAmount('');
      setCategory('');
      setExpenseDesc('');
      refresh();
      return 'Expense recorded.';
    });

  const addHoliday = () =>
    run(async () => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(holidayDate.trim()))
        throw Error('Enter holiday date as YYYY-MM-DD.');
      const { error } = await db()
        .from('shop_holidays')
        .insert({
          shop_id: shopId,
          holiday_date: holidayDate.trim(),
          reason: holidayReason.trim() || 'Shop Holiday'
        });
      if (error) throw Error('Could not add holiday.');
      setHolidayDate('');
      setHolidayReason('');
      refresh();
      return 'Holiday added.';
    });

  const removeHoliday = (id: string) =>
    run(async () => {
      const { error } = await db().from('shop_holidays').delete().eq('id', id);
      if (error) throw Error('Could not remove holiday.');
      refresh();
      return 'Holiday removed.';
    });

  const addSalaryRecord = (params: {
    userId: string;
    staffName: string;
    amountRupees: string;
    payMonth: string;
    notes?: string;
  }) =>
    run(async () => {
      if (!params.userId.trim()) throw Error('Select a staff member.');
      const cleanMonth = params.payMonth.trim();
      if (!/^\d{4}-\d{2}$/.test(cleanMonth)) {
        throw Error('Enter pay month as YYYY-MM.');
      }
      const { error } = await db()
        .from('staff_salary_records')
        .insert({
          shop_id: shopId,
          user_id: params.userId.trim(),
          staff_name: params.staffName.trim() || 'Staff Member',
          amount_paise: parsePaise(params.amountRupees),
          pay_month: cleanMonth,
          status: 'pending',
          notes: params.notes?.trim() || null
        });
      if (error) throw Error('Could not record staff salary.');
      refresh();
      return 'Staff salary recorded.';
    });

  const markSalaryPaid = (salaryId: string) =>
    run(async () => {
      const { error } = await db()
        .from('staff_salary_records')
        .update({ status: 'paid', paid_at: new Date().toISOString() })
        .eq('id', salaryId);
      if (error) throw Error('Could not update salary record.');
      refresh();
      return 'Salary marked as paid.';
    });

  const entries = data?.entries ?? [];
  const openDisputes = data?.disputes.filter(d => d.status === 'open').length ?? 0;
  const isOverdue = Boolean(
    data && data.balance_paise > 0 && data.next_due && Date.parse(data.next_due) < Date.now()
  );
  const settlementStatus: SettlementStatus | null = data
    ? deriveSettlementStatus({
        balancePaise: data.balance_paise,
        settledPaise: data.settled_paise,
        openDisputes,
        reversedPaise: data.reversed_paise,
        isOverdue
      })
    : null;

  const statement = buildCsvWithBom(
    ['Timestamp', 'Type', 'Amount (INR)', 'Paise'],
    entries.map(e => [e.created_at, e.kind, (e.amount_paise / 100).toFixed(2), e.amount_paise])
  );

  const receiptText = data
    ? [
        `QuickCut Walk-in Settlement Statement`,
        `Status: ${settlementStatus?.toUpperCase() ?? 'OPEN'}`,
        `Period Frequency: ${data.frequency ?? 'weekly'}`,
        `Next Due Date: ${data.next_due}`,
        `Today Collected: ${money(data.today_paise)}`,
        `Total Eligible Walk-ins: ${data.eligible_count}`,
        `Total Collected Fees: ${money(data.collected_paise)}`,
        `Total Settled: ${money(data.settled_paise)}`,
        `Outstanding Balance: ${money(data.balance_paise)}`,
        `Uncollected Walk-in Fees: ${money(data.uncollected_paise)}`
      ].join('\n')
    : '';

  return {
    data,
    settlementStatus,
    entries,
    statement,
    receiptText,
    expenses,
    expenseTotal: expenses?.reduce((sum, e) => sum + e.amount_paise, 0),
    salaries,
    addSalaryRecord,
    markSalaryPaid,
    calculateProfitAndLoss,
    holidays,
    holidayDate,
    setHolidayDate,
    holidayReason,
    setHolidayReason,
    addHoliday,
    removeHoliday,
    busy,
    message,
    payment,
    setPayment,
    pay,
    payFull,
    refresh,
    reason,
    setReason,
    dispute,
    category,
    setCategory,
    amount,
    setAmount,
    expenseDate,
    setExpenseDate,
    expenseDesc,
    setExpenseDesc,
    save
  };
}
