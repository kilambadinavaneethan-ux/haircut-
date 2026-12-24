import React from 'react';
import { THEME } from '../../theme';
import { StaffRoleOption } from '../../utils/ownerStats';
import { IconPlus, IconStaff } from '../../components/Icons';

interface StaffInviteCardProps {
  inviteName: string;
  onChangeInviteName: (value: string) => void;
  inviteEmail: string;
  onChangeInviteEmail: (value: string) => void;
  inviteRole: StaffRoleOption;
  onChangeInviteRole: (value: StaffRoleOption) => void;
  invitingStaff: boolean;
  onOpenCreateModal: () => void;
  onSubmitInvite: (e: React.FormEvent) => void;
}

export function StaffInviteCard({
  inviteName,
  onChangeInviteName,
  inviteEmail,
  onChangeInviteEmail,
  inviteRole,
  onChangeInviteRole,
  invitingStaff,
  onOpenCreateModal,
  onSubmitInvite
}: StaffInviteCardProps) {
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
          alignItems: 'flex-start',
          marginBottom: 16,
          flexWrap: 'wrap',
          gap: 12
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconStaff size={22} color={THEME.colors.brandEspresso} />
            <h3
              style={{ fontSize: 17, fontWeight: 700, color: THEME.colors.textPrimary, margin: 0 }}
            >
              Invite Staff & Barbers
            </h3>
          </div>
          <p style={{ fontSize: 13, color: THEME.colors.textSecondary, margin: '4px 0 0 0' }}>
            Add team members to operate chairs, manage queue tickets, and view shop appointments.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCreateModal}
          style={{
            backgroundColor: THEME.colors.brandGoldLight,
            border: `1px solid ${THEME.colors.brandGoldBorder}`,
            color: THEME.colors.brandEspresso,
            padding: '8px 14px',
            borderRadius: THEME.radii.md,
            fontSize: 12,
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            gap: 6
          }}
        >
          <IconPlus size={14} color={THEME.colors.brandEspresso} />
          <span>Generate Login Credentials</span>
        </button>
      </div>

      <form
        className="stack-grid"
        onSubmit={onSubmitInvite}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr)) auto',
          gap: 12,
          alignItems: 'flex-end'
        }}
      >
        <div>
          <label
            style={{
              display: 'block',
              fontSize: 12,
              fontWeight: 600,
              color: THEME.colors.textPrimary,
              marginBottom: 6
            }}
          >
            Full Name *
          </label>
          <input
            type="text"
            placeholder="e.g. Leo Gomez"
            value={inviteName}
            onChange={e => onChangeInviteName(e.target.value)}
            style={{ width: '100%', boxSizing: 'border-box' }}
            required
          />
        </div>

        <div>
          <label
            style={{
              display: 'block',
              fontSize: 12,
              fontWeight: 600,
              color: THEME.colors.textPrimary,
              marginBottom: 6
            }}
          >
            Staff Email Address *
          </label>
          <input
            type="email"
            placeholder="barber@quickcut.com"
            value={inviteEmail}
            onChange={e => onChangeInviteEmail(e.target.value)}
            style={{ width: '100%', boxSizing: 'border-box' }}
            required
          />
        </div>

        <div>
          <label
            style={{
              display: 'block',
              fontSize: 12,
              fontWeight: 600,
              color: THEME.colors.textPrimary,
              marginBottom: 6
            }}
          >
            Role
          </label>
          <select
            value={inviteRole}
            onChange={e => onChangeInviteRole(e.target.value as StaffRoleOption)}
            style={{ width: '100%', boxSizing: 'border-box' }}
          >
            <option value="barber">Barber / Stylist</option>
            <option value="senior_barber">Senior Stylist</option>
            <option value="manager">Shop Manager</option>
            <option value="receptionist">Front Desk / Reception</option>
          </select>
        </div>

        <button
          type="submit"
          disabled={invitingStaff || !inviteName.trim() || !inviteEmail.trim()}
          style={{
            backgroundColor: THEME.colors.brandGold,
            color: THEME.colors.brandEspresso,
            padding: '10px 20px',
            borderRadius: THEME.radii.md,
            fontWeight: 700,
            fontSize: 13,
            boxShadow: THEME.shadows.goldGlow,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            height: 40
          }}
        >
          {invitingStaff ? 'Inviting...' : '+ Invite Staff'}
        </button>
      </form>
    </div>
  );
}
