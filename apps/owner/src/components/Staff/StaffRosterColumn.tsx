import React from 'react';
import { THEME } from '../../theme';
import { OwnerStaffMember } from '../../utils/ownerStats';
import { IconStaff } from '../../components/Icons';

interface StaffRosterColumnProps {
  staff: OwnerStaffMember[];
  onConfirmRevokeStaff: (staffId: string, name: string) => void;
}

export function StaffRosterColumn({ staff, onConfirmRevokeStaff }: StaffRosterColumnProps) {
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
            Shop Staff Members ({staff.length})
          </h3>
          <p style={{ fontSize: 12, color: THEME.colors.textSecondary, margin: '2px 0 0 0' }}>
            Authorized team members with access to your shop.
          </p>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {staff.map(member => (
          <div
            key={member.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '14px 16px',
              backgroundColor: THEME.colors.card,
              border: `1px solid ${THEME.colors.border}`,
              borderRadius: THEME.radii.lg,
              boxShadow: THEME.shadows.subtle
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: THEME.radii.full,
                  backgroundColor: THEME.colors.bgSubtle,
                  color: THEME.colors.brandEspresso,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 700,
                  fontSize: 14
                }}
              >
                {(member.profile?.full_name || 'Staff').charAt(0).toUpperCase()}
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <p
                    style={{
                      margin: 0,
                      fontWeight: 700,
                      fontSize: 14,
                      color: THEME.colors.textPrimary
                    }}
                  >
                    {member.profile?.full_name || 'Staff Member'}
                  </p>
                  <span
                    className="badge badge-approved"
                    style={{ fontSize: 10, padding: '2px 8px' }}
                  >
                    Active
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: THEME.colors.brandEspresso,
                      backgroundColor: THEME.colors.brandGoldLight,
                      padding: '2px 6px',
                      borderRadius: THEME.radii.sm
                    }}
                  >
                    {member.role.replace('_', ' ').toUpperCase()}
                  </span>
                  {member.profile?.phone && (
                    <span style={{ fontSize: 11, color: THEME.colors.textMuted }}>
                      {member.profile.phone}
                    </span>
                  )}
                  <span style={{ fontSize: 11, color: THEME.colors.textMuted }}>
                    ID: {member.user_id.slice(0, 6)}...
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                onConfirmRevokeStaff(member.id, member.profile?.full_name || 'this staff member')
              }
              style={{
                backgroundColor: 'transparent',
                border: '1px solid transparent',
                color: THEME.colors.textMuted,
                padding: '6px 10px',
                borderRadius: THEME.radii.md,
                fontSize: 12,
                fontWeight: 600
              }}
              onMouseEnter={e => {
                e.currentTarget.style.color = THEME.colors.status.error;
                e.currentTarget.style.backgroundColor = THEME.colors.status.errorBg;
                e.currentTarget.style.borderColor = THEME.colors.status.errorBorder;
              }}
              onMouseLeave={e => {
                e.currentTarget.style.color = THEME.colors.textMuted;
                e.currentTarget.style.backgroundColor = 'transparent';
                e.currentTarget.style.borderColor = 'transparent';
              }}
              title="Leave Owner Shop"
            >
              Leave
            </button>
          </div>
        ))}

        {staff.length === 0 && (
          <div
            style={{
              textAlign: 'center',
              padding: '32px 16px',
              backgroundColor: THEME.colors.bg,
              borderRadius: THEME.radii.lg,
              border: `1px dashed ${THEME.colors.border}`
            }}
          >
            <IconStaff size={28} color={THEME.colors.textMuted} />
            <p
              style={{
                margin: '8px 0 2px 0',
                fontSize: 13,
                fontWeight: 600,
                color: THEME.colors.textPrimary
              }}
            >
              No Staff Members Yet
            </p>
            <p style={{ margin: 0, fontSize: 12, color: THEME.colors.textSecondary }}>
              Use the form above to invite or provision staff barbers.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
