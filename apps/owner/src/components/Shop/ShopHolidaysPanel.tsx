import React, { useCallback, useEffect, useState } from 'react';
import { getSupabaseClient } from '@quickcut/shared';
import { THEME } from '../../theme';

interface HolidayRow {
  id: string;
  shop_id: string;
  holiday_date: string;
  reason: string | null;
}

export function ShopHolidaysPanel({ shopId }: { shopId: string }) {
  const [holidays, setHolidays] = useState<HolidayRow[]>([]);
  const [holidayDate, setHolidayDate] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadHolidays = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await getSupabaseClient()
        .from('shop_holidays')
        .select('id, shop_id, holiday_date, reason')
        .eq('shop_id', shopId)
        .order('holiday_date', { ascending: true });
      if (error) throw error;
      setHolidays((data as HolidayRow[]) || []);
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : 'Unable to load shop holidays.');
    } finally {
      setLoading(false);
    }
  }, [shopId]);

  useEffect(() => {
    void loadHolidays();
  }, [loadHolidays]);

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holidayDate.trim()) {
      setMessage('Select a holiday date.');
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const query = getSupabaseClient().from('shop_holidays') as unknown as {
        insert: (payload: Record<string, unknown>) => Promise<{ error: Error | null }>;
      };
      const { error } = await query.insert({
        shop_id: shopId,
        holiday_date: holidayDate.trim(),
        reason: reason.trim() || null
      });
      if (error) throw error;
      setHolidayDate('');
      setReason('');
      await loadHolidays();
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : 'Could not add holiday.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (id: string) => {
    setSaving(true);
    setMessage(null);
    try {
      const query = getSupabaseClient().from('shop_holidays') as unknown as {
        delete: () => {
          eq: (
            col: string,
            val: string
          ) => {
            eq: (col2: string, val2: string) => Promise<{ error: Error | null }>;
          };
        };
      };
      const { error } = await query.delete().eq('id', id).eq('shop_id', shopId);
      if (error) throw error;
      await loadHolidays();
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : 'Could not remove holiday.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        backgroundColor: THEME.colors.card,
        border: `1px solid ${THEME.colors.border}`,
        borderRadius: THEME.radii.xl,
        padding: '24px',
        boxShadow: THEME.shadows.card,
        display: 'grid',
        gap: 14
      }}
    >
      <div>
        <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: THEME.colors.textPrimary }}>
          Special Holidays &amp; Closure Dates
        </h3>
        <p style={{ margin: '4px 0 0 0', fontSize: 13, color: THEME.colors.textSecondary }}>
          Scheduled holiday dates inform customers ahead of time on shop discovery and details.
        </p>
      </div>

      {message ? (
        <p style={{ margin: 0, fontSize: 13, color: THEME.colors.status.error }}>{message}</p>
      ) : null}

      <form
        onSubmit={handleAddHoliday}
        style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}
      >
        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600 }}>
          Holiday Date
          <input
            type="date"
            value={holidayDate}
            onChange={e => setHolidayDate(e.target.value)}
            disabled={saving}
            required
          />
        </label>
        <label
          style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600, flex: '1 1 200px' }}
        >
          Reason (optional)
          <input
            type="text"
            placeholder="Pongal, maintenance, family event..."
            value={reason}
            onChange={e => setReason(e.target.value)}
            disabled={saving}
            maxLength={120}
          />
        </label>
        <button
          type="submit"
          disabled={saving}
          style={{
            backgroundColor: THEME.colors.brandGold,
            color: THEME.colors.brandEspresso,
            padding: '10px 16px',
            borderRadius: THEME.radii.md,
            fontSize: 13,
            fontWeight: 700
          }}
        >
          {saving ? 'Saving...' : 'Add Holiday'}
        </button>
      </form>

      {loading ? (
        <p style={{ margin: 0, fontSize: 13, color: THEME.colors.textMuted }}>
          Loading holidays...
        </p>
      ) : holidays.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13, color: THEME.colors.textMuted }}>
          No special holidays scheduled.
        </p>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          {holidays.map(h => (
            <div
              key={h.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '10px 12px',
                borderRadius: THEME.radii.md,
                border: `1px solid ${THEME.colors.border}`,
                backgroundColor: THEME.colors.bgSubtle
              }}
            >
              <div>
                <strong style={{ fontSize: 13, color: THEME.colors.textPrimary }}>
                  {h.holiday_date}
                </strong>
                {h.reason ? (
                  <span style={{ fontSize: 12, color: THEME.colors.textSecondary, marginLeft: 8 }}>
                    · {h.reason}
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleRemove(h.id)}
                style={{
                  background: 'transparent',
                  color: THEME.colors.status.error,
                  fontSize: 12,
                  fontWeight: 700
                }}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
