import React, { useMemo, useState } from 'react';
import { Barber } from '@quickcut/shared';
import { THEME } from '../../theme';
import {
  addBarberStation,
  deleteBarberStation,
  provisionStaffAccount,
  revokeShopStaffMember,
  setBarberDutyStatus
} from '../../services/ownerWebStaffService';
import { IssuedStaffCredentials, OwnerStaffMember, StaffRoleOption } from '../../utils/ownerStats';
import { BarberChairsColumn } from './BarberChairsColumn';
import { StaffInviteCard } from './StaffInviteCard';
import { StaffJoinCodes } from './StaffJoinCodes';
import { StaffModals } from './StaffModals';
import { StaffRosterColumn } from './StaffRosterColumn';
import { IconAlertCircle, IconCheckCircle, IconClose } from '../../components/Icons';

interface StaffBarberManagerProps {
  shopId: string;
  barbers: Barber[];
  staff: OwnerStaffMember[];
  onReload: () => void;
}

export function StaffBarberManager({ shopId, barbers, staff, onReload }: StaffBarberManagerProps) {
  const [newBarberName, setNewBarberName] = useState('');
  const [addingBarber, setAddingBarber] = useState(false);
  const [staffSearch, setStaffSearch] = useState('');

  const filteredStaff = useMemo(() => {
    const query = staffSearch.trim().toLowerCase();
    if (!query) return staff;
    return staff.filter(member => {
      const name = (member.profile?.full_name || '').toLowerCase();
      const phone = (member.profile?.phone || '').toLowerCase();
      const role = (member.role || '').replace('_', ' ').toLowerCase();
      return (
        name.includes(query) ||
        phone.includes(query) ||
        role.includes(query) ||
        member.user_id.toLowerCase().includes(query)
      );
    });
  }, [staff, staffSearch]);

  const filteredBarbers = useMemo(() => {
    const query = staffSearch.trim().toLowerCase();
    if (!query) return barbers;
    return barbers.filter(
      barber =>
        barber.name.toLowerCase().includes(query) ||
        (barber.referral_code || '').toLowerCase().includes(query) ||
        barber.id.toLowerCase().includes(query)
    );
  }, [barbers, staffSearch]);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [invitePassword, setInvitePassword] = useState('Password123!');
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteRole, setInviteRole] = useState<StaffRoleOption>('barber');
  const [invitingStaff, setInvitingStaff] = useState(false);

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<{
    type: 'barber' | 'staff';
    id: string;
    name: string;
  } | null>(null);
  const [issuedCredentials, setIssuedCredentials] = useState<IssuedStaffCredentials | null>(null);

  const clearFeedbackAfterTimeout = () => {
    setTimeout(() => {
      setFeedback(null);
    }, 4500);
  };

  const handleAddBarber = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newBarberName.trim();
    if (!cleanName) return;

    setAddingBarber(true);
    setFeedback(null);
    try {
      await addBarberStation(shopId, cleanName);
      setNewBarberName('');
      setFeedback({ type: 'success', text: `Barber station "${cleanName}" added successfully.` });
      clearFeedbackAfterTimeout();
      onReload();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not add barber';
      setFeedback({ type: 'error', text: msg });
    } finally {
      setAddingBarber(false);
    }
  };

  const handleToggleBarber = async (barber: Barber) => {
    setFeedback(null);
    try {
      await setBarberDutyStatus(barber.id, !barber.is_active);
      setFeedback({
        type: 'success',
        text: `Barber "${barber.name}" is now marked as ${!barber.is_active ? 'Active' : 'Off Duty'}.`
      });
      clearFeedbackAfterTimeout();
      onReload();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error updating barber duty status';
      setFeedback({ type: 'error', text: msg });
    }
  };

  const handleConfirmRemoveBarber = async (barberId: string) => {
    setFeedback(null);
    try {
      await deleteBarberStation(shopId, barberId);
      setConfirmDeleteId(null);
      setFeedback({
        type: 'success',
        text: 'Barber left this shop. Their staff account stays active.'
      });
      clearFeedbackAfterTimeout();
      onReload();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error updating shop roster';
      setFeedback({ type: 'error', text: msg });
    }
  };

  const handleInviteStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = inviteEmail.trim();
    const cleanName = inviteName.trim();
    const cleanPassword = invitePassword.trim();

    if (!cleanEmail || !cleanName) {
      setFeedback({
        type: 'error',
        text: 'Please provide both staff full name and email address.'
      });
      return;
    }

    setInvitingStaff(true);
    setFeedback(null);
    try {
      const credentials = await provisionStaffAccount({
        shopId,
        name: cleanName,
        email: cleanEmail,
        password: cleanPassword,
        phone: invitePhone.trim() || null,
        role: inviteRole
      });
      setIssuedCredentials(credentials);
      setInviteEmail('');
      setInviteName('');
      setInvitePhone('');
      setCreateModalOpen(false);
      setFeedback({ type: 'success', text: `Staff account provisioned for ${cleanName}.` });
      clearFeedbackAfterTimeout();
      onReload();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Staff account creation failed';
      setFeedback({ type: 'error', text: msg });
    } finally {
      setInvitingStaff(false);
    }
  };

  const handleConfirmRemoveStaff = async (staffId: string) => {
    setFeedback(null);
    try {
      await revokeShopStaffMember(shopId, staffId);
      setConfirmDeleteId(null);
      setFeedback({
        type: 'success',
        text: 'Staff member left this shop. Their account remains active.'
      });
      clearFeedbackAfterTimeout();
      onReload();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error leaving shop';
      setFeedback({ type: 'error', text: msg });
    }
  };

  const handleAutofillDemo = () => {
    const randomNum = Math.floor(100 + Math.random() * 900);
    setInviteName(`Stylist Jordan ${randomNum}`);
    setInviteEmail(`barber${randomNum}@quickcut.com`);
    setInvitePassword('Password123!');
    setInvitePhone('+91 98888 12345');
    setInviteRole('barber');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {feedback && (
        <div
          style={{
            backgroundColor:
              feedback.type === 'success'
                ? THEME.colors.status.successBg
                : THEME.colors.status.errorBg,
            border: `1px solid ${
              feedback.type === 'success'
                ? THEME.colors.status.successBorder
                : THEME.colors.status.errorBorder
            }`,
            color:
              feedback.type === 'success' ? THEME.colors.status.success : THEME.colors.status.error,
            padding: '12px 16px',
            borderRadius: THEME.radii.md,
            fontSize: 13,
            fontWeight: 500,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxShadow: THEME.shadows.card
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {feedback.type === 'success' ? (
              <IconCheckCircle size={18} />
            ) : (
              <IconAlertCircle size={18} />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            style={{ background: 'none', color: 'inherit', padding: 2, display: 'flex' }}
          >
            <IconClose size={16} />
          </button>
        </div>
      )}

      <StaffInviteCard
        inviteName={inviteName}
        onChangeInviteName={setInviteName}
        inviteEmail={inviteEmail}
        onChangeInviteEmail={setInviteEmail}
        inviteRole={inviteRole}
        onChangeInviteRole={setInviteRole}
        invitingStaff={invitingStaff}
        onOpenCreateModal={() => setCreateModalOpen(true)}
        onSubmitInvite={handleInviteStaff}
      />

      <div
        style={{
          backgroundColor: THEME.colors.card,
          border: `1px solid ${THEME.colors.border}`,
          borderRadius: THEME.radii.xl,
          padding: '14px 18px',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          boxShadow: THEME.shadows.card
        }}
      >
        <input
          type="text"
          value={staffSearch}
          onChange={e => setStaffSearch(e.target.value)}
          placeholder="Search staff or barbers by name, role, phone, or ID..."
          style={{ flex: 1 }}
        />
        {staffSearch.trim() ? (
          <button
            type="button"
            onClick={() => setStaffSearch('')}
            style={{
              backgroundColor: THEME.colors.bgSubtle,
              border: `1px solid ${THEME.colors.border}`,
              color: THEME.colors.textSecondary,
              padding: '7px 12px',
              borderRadius: THEME.radii.md,
              fontSize: 12,
              fontWeight: 600
            }}
          >
            Clear
          </button>
        ) : null}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
          gap: 24
        }}
      >
        <StaffRosterColumn
          staff={filteredStaff}
          onConfirmRevokeStaff={(id, name) => setConfirmDeleteId({ type: 'staff', id, name })}
        />
        <BarberChairsColumn
          barbers={filteredBarbers}
          newBarberName={newBarberName}
          addingBarber={addingBarber}
          onChangeNewBarberName={setNewBarberName}
          onAddBarber={handleAddBarber}
          onToggleBarber={handleToggleBarber}
          onConfirmRemoveBarber={(id, name) => setConfirmDeleteId({ type: 'barber', id, name })}
        />
      </div>

      <StaffJoinCodes shopId={shopId} />

      <StaffModals
        confirmDeleteId={confirmDeleteId}
        onCancelDelete={() => setConfirmDeleteId(null)}
        onConfirmDeleteStaff={handleConfirmRemoveStaff}
        onConfirmDeleteBarber={handleConfirmRemoveBarber}
        createModalOpen={createModalOpen}
        onCloseCreateModal={() => setCreateModalOpen(false)}
        inviteName={inviteName}
        onChangeInviteName={setInviteName}
        inviteEmail={inviteEmail}
        onChangeInviteEmail={setInviteEmail}
        invitePassword={invitePassword}
        onChangeInvitePassword={setInvitePassword}
        invitePhone={invitePhone}
        onChangeInvitePhone={setInvitePhone}
        inviteRole={inviteRole}
        onChangeInviteRole={setInviteRole}
        invitingStaff={invitingStaff}
        onSubmitInvite={handleInviteStaff}
        onAutofillDemo={handleAutofillDemo}
        issuedCredentials={issuedCredentials}
        onCloseIssuedCredentials={() => setIssuedCredentials(null)}
      />
    </div>
  );
}
