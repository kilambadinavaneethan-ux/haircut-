import React from 'react';
import {
  buildShopTimeFrom12h,
  formatShopTime12h,
  parseShopTime12hParts,
  TimePeriod
} from '@quickcut/shared';
import { THEME } from '../../theme';
import { IconClock } from '../Icons';

interface ShopTimePickerProps {
  label: string;
  value: string;
  onChange: (nextTimeHHMMSS: string) => void;
  presets: readonly { label: string; value: string }[];
  fallbackTime?: string;
  disabled?: boolean;
}

export const OPENING_TIME_PRESETS = [
  { label: '7:00 AM', value: '07:00:00' },
  { label: '8:00 AM', value: '08:00:00' },
  { label: '9:00 AM', value: '09:00:00' },
  { label: '10:00 AM', value: '10:00:00' }
] as const;

export const CLOSING_TIME_PRESETS = [
  { label: '8:00 PM', value: '20:00:00' },
  { label: '9:00 PM', value: '21:00:00' },
  { label: '10:00 PM', value: '22:00:00' },
  { label: '11:00 PM', value: '23:00:00' }
] as const;

const HOURS_12 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const MINUTES_STEP_5 = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

export function ShopTimePicker({
  label,
  value,
  onChange,
  presets,
  fallbackTime = '09:00:00',
  disabled = false
}: ShopTimePickerProps) {
  const parts = parseShopTime12hParts(value, fallbackTime);
  const currentNormalized = buildShopTimeFrom12h(parts.hour12, parts.minute, parts.period);

  const updateParts = (hour12: number, minute: number, period: TimePeriod) => {
    onChange(buildShopTimeFrom12h(hour12, minute, period));
  };

  return (
    <div
      style={{
        border: `1px solid ${THEME.colors.border}`,
        borderRadius: THEME.radii.md,
        padding: 12,
        backgroundColor: THEME.colors.bgSubtle,
        display: 'flex',
        flexDirection: 'column',
        gap: 10
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            fontWeight: 700,
            color: THEME.colors.textPrimary
          }}
        >
          <IconClock size={14} color={THEME.colors.brandGoldHover} />
          {label}
        </span>
        <span style={{ fontSize: 13, fontWeight: 800, color: THEME.colors.brandEspresso }}>
          {formatShopTime12h(currentNormalized)}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8 }}>
        <select
          aria-label={`${label} hour`}
          value={parts.hour12}
          disabled={disabled}
          onChange={e => updateParts(Number(e.target.value), parts.minute, parts.period)}
          style={{ width: '100%' }}
        >
          {HOURS_12.map(hr => (
            <option key={hr} value={hr}>
              {hr}
            </option>
          ))}
        </select>

        <select
          aria-label={`${label} minute`}
          value={
            MINUTES_STEP_5.includes(parts.minute) ? parts.minute : Math.floor(parts.minute / 5) * 5
          }
          disabled={disabled}
          onChange={e => updateParts(parts.hour12, Number(e.target.value), parts.period)}
          style={{ width: '100%' }}
        >
          {MINUTES_STEP_5.map(min => (
            <option key={min} value={min}>
              :{String(min).padStart(2, '0')}
            </option>
          ))}
        </select>

        <div
          style={{
            display: 'inline-flex',
            border: `1px solid ${THEME.colors.border}`,
            borderRadius: THEME.radii.sm,
            overflow: 'hidden',
            backgroundColor: THEME.colors.card
          }}
        >
          {(['AM', 'PM'] as const).map(period => {
            const active = parts.period === period;
            return (
              <button
                key={period}
                type="button"
                disabled={disabled}
                onClick={() => updateParts(parts.hour12, parts.minute, period)}
                style={{
                  padding: '6px 10px',
                  fontSize: 12,
                  fontWeight: 800,
                  backgroundColor: active ? THEME.colors.brandGold : 'transparent',
                  color: active ? THEME.colors.brandEspresso : THEME.colors.textSecondary
                }}
              >
                {period}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {presets.map(preset => {
          const selected = currentNormalized === preset.value;
          return (
            <button
              key={preset.value}
              type="button"
              disabled={disabled}
              onClick={() => onChange(preset.value)}
              style={{
                padding: '4px 9px',
                borderRadius: THEME.radii.full,
                fontSize: 11,
                fontWeight: 700,
                border: `1px solid ${
                  selected ? THEME.colors.brandGoldBorder : THEME.colors.border
                }`,
                backgroundColor: selected ? THEME.colors.brandGoldLight : THEME.colors.card,
                color: selected ? THEME.colors.brandEspresso : THEME.colors.textSecondary
              }}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
