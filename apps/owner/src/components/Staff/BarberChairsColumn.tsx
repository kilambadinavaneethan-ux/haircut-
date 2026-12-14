import React from 'react';
import { Barber } from '@quickcut/shared';
import { THEME } from '../../theme';

interface BarberChairsColumnProps {
  barbers: Barber[];
  newBarberName: string;
  addingBarber: boolean;
  onChangeNewBarberName: (value: string) => void;
  onAddBarber: (e: React.FormEvent) => void;
  onToggleBarber: (barber: Barber) => void;
  onOpenBarberSkills?: (barber: Barber) => void;
  onConfirmRemoveBarber: (barberId: string, name: string) => void;
}

export function BarberChairsColumn({
  barbers,
  newBarberName,
  addingBarber,
  onChangeNewBarberName,
  onAddBarber,
  onToggleBarber,
  onOpenBarberSkills,
  onConfirmRemoveBarber
}: BarberChairsColumnProps) {
  return (
    <div
      style={{
        backgroundColor: THEME.colors.card,
        border: `1px solid ${THEME.colors.border}`,
        borderRadius: THEME.radii.xl,
        padding: '24px',
        boxShadow: THEME.shadows.card
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 16
        }}
      >
        <div>
          <h3 style={{ fontSize: 16, fontWeight: 700, color: THEME.colors.textPrimary, margin: 0 }}>
            Barber Chairs & Stations ({barbers.length})
          </h3>
          <p style={{ fontSize: 12, color: THEME.colors.textSecondary, margin: '2px 0 0 0' }}>
            Toggle active stylist availability for automatic queue dispatch.
          </p>
        </div>
      </div>

      <form onSubmit={onAddBarber} style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <input
          type="text"
          placeholder="Barber / Station name (e.g. Chair 1 - Marcus)"
          value={newBarberName}
          onChange={e => onChangeNewBarberName(e.target.value)}
          style={{ flex: 1 }}
          required
        />
        <button
          type="submit"
          disabled={addingBarber || !newBarberName.trim()}
          style={{
            backgroundColor: THEME.colors.brandEspresso,
            color: THEME.colors.textInverse,
            padding: '9px 16px',
            borderRadius: THEME.radii.md,
            fontSize: 13,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 6
          }}
        >
          {addingBarber ? 'Adding...' : '+ Add Station'}
        </button>
      </form>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {barbers.map(barber => (
          <div
            key={barber.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '12px 16px',
              backgroundColor: THEME.colors.card,
              border: `1px solid ${THEME.colors.border}`,
              borderRadius: THEME.radii.lg,
              boxShadow: THEME.shadows.subtle
            }}
          >
            <div>
              <p
                style={{
                  margin: 0,
                  fontWeight: 700,
                  fontSize: 14,
                  color: THEME.colors.textPrimary
                }}
              >
                {barber.name}
              </p>
              <p style={{ margin: '2px 0 0 0', fontSize: 11, color: THEME.colors.textMuted }}>
                Chair ID: {barber.id.slice(0, 8)}
                {barber.gender ? ` · ${barber.gender.toUpperCase()}` : ''}
                {barber.specialization ? ` · ${barber.specialization}` : ''}
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {onOpenBarberSkills ? (
                <button
                  type="button"
                  onClick={() => onOpenBarberSkills(barber)}
                  style={{
                    backgroundColor: THEME.colors.brandGoldLight,
                    border: `1px solid ${THEME.colors.brandGoldBorder}`,
                    color: THEME.colors.brandEspresso,
                    padding: '5px 10px',
                    borderRadius: THEME.radii.md,
                    fontSize: 11.5,
                    fontWeight: 700
                  }}
                >
                  Skills
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => onToggleBarber(barber)}
                className={`badge ${barber.is_active ? 'badge-approved' : 'badge-suspended'}`}
                style={{ border: 'none', cursor: 'pointer', padding: '5px 12px', fontSize: 11 }}
              >
                {barber.is_active ? '● Active Duty' : '○ Off Duty'}
              </button>

              <button
                type="button"
                onClick={() => onConfirmRemoveBarber(barber.id, barber.name)}
                style={{
                  backgroundColor: 'transparent',
                  border: `1px solid ${THEME.colors.border}`,
                  color: THEME.colors.textSecondary,
                  padding: '5px 10px',
                  borderRadius: THEME.radii.md,
                  fontSize: 12,
                  fontWeight: 600
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.color = THEME.colors.status.error;
                  e.currentTarget.style.borderColor = THEME.colors.status.errorBorder;
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.color = THEME.colors.textSecondary;
                  e.currentTarget.style.borderColor = THEME.colors.border;
                }}
                title="Leave Owner Shop"
              >
                Leave
              </button>
            </div>
          </div>
        ))}

        {barbers.length === 0 && (
          <div
            style={{
              textAlign: 'center',
              padding: '32px 16px',
              backgroundColor: THEME.colors.bg,
              borderRadius: THEME.radii.lg,
              border: `1px dashed ${THEME.colors.border}`
            }}
          >
            <p style={{ margin: 0, fontSize: 13, color: THEME.colors.textSecondary }}>
              No barber stations configured yet. Add your first chair above.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
