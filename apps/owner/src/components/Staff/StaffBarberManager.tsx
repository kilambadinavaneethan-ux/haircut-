import React, { useMemo, useRef, useState } from 'react';
import {
  Barber,
  mapSupabaseAuthError,
  normalizeIndianMobile,
  Service,
  StaffService,
  validateEmail,
  validateFullName,
  validateMobileNumber,
  validatePassword,
  validateStaffProvision
} from '@quickcut/shared';
import { THEME } from '../../theme';
import {
  addBarberStation,
  deleteBarberStation,
  provisionStaffAccount,
  revokeShopStaffMember,
  saveWebBarberSkillsAndProfile,
  setBarberDutyStatus
} from '../../services/ownerWebStaffService';
import { IssuedStaffCredentials, OwnerStaffMember, StaffRoleOption } from '../../utils/ownerStats';
import { BarberChairsColumn } from './BarberChairsColumn';
import { StaffInviteCard } from './StaffInviteCard';
import { StaffJoinCodes } from './StaffJoinCodes';
import { OwnerWebStaffField, StaffModals } from './StaffModals';
import { StaffRosterColumn } from './StaffRosterColumn';
import { IconAlertCircle, IconCheckCircle, IconClose } from '../../components/Icons';

interface StaffBarberManagerProps {
  shopId: string;
  barbers: Barber[];
  staff: OwnerStaffMember[];
  services?: Service[];
  staffServices?: StaffService[];
  onReload: () => void;
}

export function StaffBarberManager({
  shopId,
  barbers,
  staff,
  services = [],
  staffServices = [],
  onReload
}: StaffBarberManagerProps) {
  const [newBarberName, setNewBarberName] = useState('');
  const [addingBarber, setAddingBarber] = useState(false);
  const [staffSearch, setStaffSearch] = useState('');
  const [editingSkillsBarber, setEditingSkillsBarber] = useState<Barber | null>(null);
  const [skillGender, setSkillGender] = useState<
    'unspecified' | 'male' | 'female' | 'non_binary' | 'prefer_not_to_say'
  >('unspecified');
  const [skillSpecialization, setSkillSpecialization] = useState('');
  const [skillServiceIds, setSkillServiceIds] = useState<string[]>([]);
  const [savingSkills, setSavingSkills] = useState(false);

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
  const [hasAttemptedInvite, setHasAttemptedInvite] = useState(false);
  const [inviteErrors, setInviteErrors] = useState<Partial<Record<OwnerWebStaffField, string>>>({});
  const [inviteServerError, setInviteServerError] = useState<string | null>(null);

  const inviteLockRef = useRef(false);
  const inviteNameRef = useRef<HTMLInputElement>(null);
  const inviteEmailRef = useRef<HTMLInputElement>(null);
  const invitePasswordRef = useRef<HTMLInputElement>(null);
  const invitePhoneRef = useRef<HTMLInputElement>(null);
  const inviteFieldRefs = {
    fullName: inviteNameRef,
    email: inviteEmailRef,
    password: invitePasswordRef,
    phone: invitePhoneRef
  };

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
    if (inviteLockRef.current || invitingStaff) return;
    setHasAttemptedInvite(true);
    setInviteServerError(null);

    const validation = validateStaffProvision({
      fullName: inviteName,
      email: inviteEmail,
      phone: invitePhone,
      password: invitePassword
    });
    setInviteErrors(validation.errors as Partial<Record<OwnerWebStaffField, string>>);
    if (!validation.valid) {
      const first = validation.firstErrorField as OwnerWebStaffField | null;
      if (first) inviteFieldRefs[first]?.current?.focus();
      return;
    }

    const cleanEmail = inviteEmail.trim();
    const cleanName = inviteName.trim();
    const normalizedPhone = invitePhone.trim() ? normalizeIndianMobile(invitePhone) : null;

    inviteLockRef.current = true;
    setInvitingStaff(true);
    setFeedback(null);
    try {
      const credentials = await provisionStaffAccount({
        shopId,
        name: cleanName,
        email: cleanEmail,
        password: invitePassword,
        phone: normalizedPhone,
        role: inviteRole
      });
      setIssuedCredentials(credentials);
      setInviteEmail('');
      setInviteName('');
      setInvitePhone('');
      setInviteErrors({});
      setHasAttemptedInvite(false);
      setCreateModalOpen(false);
      setFeedback({ type: 'success', text: `Staff account provisioned for ${cleanName}.` });
      clearFeedbackAfterTimeout();
      onReload();
    } catch (err: unknown) {
      setInviteServerError(mapSupabaseAuthError(err, { context: 'provision' }));
    } finally {
      inviteLockRef.current = false;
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

  const handleOpenBarberSkills = (barber: Barber) => {
    setEditingSkillsBarber(barber);
    setSkillGender(barber.gender ?? 'unspecified');
    setSkillSpecialization(barber.specialization || '');
    setSkillServiceIds(
      staffServices.filter(s => s.barber_id === barber.id && s.is_active).map(s => s.service_id)
    );
  };

  const handleSaveSkills = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSkillsBarber) return;
    setSavingSkills(true);
    setFeedback(null);
    try {
      await saveWebBarberSkillsAndProfile(shopId, editingSkillsBarber.id, {
        gender: skillGender === 'unspecified' ? null : skillGender,
        specialization: skillSpecialization.trim() || null,
        serviceIds: skillServiceIds
      });
      setEditingSkillsBarber(null);
      setFeedback({
        type: 'success',
        text: `Updated stylist skills for ${editingSkillsBarber.name}.`
      });
      clearFeedbackAfterTimeout();
      onReload();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not update stylist skills'
      });
    } finally {
      setSavingSkills(false);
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
        className="stack-grid"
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
          onOpenBarberSkills={handleOpenBarberSkills}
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
        onCloseCreateModal={() => {
          setCreateModalOpen(false);
          setInviteErrors({});
          setInviteServerError(null);
          setHasAttemptedInvite(false);
        }}
        inviteName={inviteName}
        onChangeInviteName={val => {
          setInviteName(val);
          if (hasAttemptedInvite || inviteErrors.fullName) {
            const err = validateFullName(val);
            setInviteErrors(prev => {
              const next = { ...prev };
              if (err) next.fullName = err;
              else delete next.fullName;
              return next;
            });
          }
        }}
        inviteEmail={inviteEmail}
        onChangeInviteEmail={val => {
          setInviteEmail(val);
          if (hasAttemptedInvite || inviteErrors.email) {
            const err = validateEmail(val);
            setInviteErrors(prev => {
              const next = { ...prev };
              if (err) next.email = err;
              else delete next.email;
              return next;
            });
          }
        }}
        invitePassword={invitePassword}
        onChangeInvitePassword={val => {
          setInvitePassword(val);
          if (hasAttemptedInvite || inviteErrors.password) {
            const err = validatePassword(val);
            setInviteErrors(prev => {
              const next = { ...prev };
              if (err) next.password = err;
              else delete next.password;
              return next;
            });
          }
        }}
        invitePhone={invitePhone}
        onChangeInvitePhone={val => {
          setInvitePhone(val);
          if (hasAttemptedInvite || inviteErrors.phone) {
            const err = validateMobileNumber(val, { required: false });
            setInviteErrors(prev => {
              const next = { ...prev };
              if (err) next.phone = err;
              else delete next.phone;
              return next;
            });
          }
        }}
        inviteRole={inviteRole}
        onChangeInviteRole={setInviteRole}
        inviteErrors={inviteErrors}
        inviteServerError={inviteServerError}
        inviteFieldRefs={inviteFieldRefs}
        invitingStaff={invitingStaff}
        onSubmitInvite={handleInviteStaff}
        onAutofillDemo={handleAutofillDemo}
        issuedCredentials={issuedCredentials}
        onCloseIssuedCredentials={() => setIssuedCredentials(null)}
      />

      {editingSkillsBarber && (
        <div className="modal-overlay" onClick={() => setEditingSkillsBarber(null)}>
          <div
            className="modal-content"
            onClick={e => e.stopPropagation()}
            style={{ maxWidth: 480 }}
          >
            <h3 style={{ margin: '0 0 6px 0', fontSize: 18 }}>
              {editingSkillsBarber.name} · Skills &amp; Profile
            </h3>
            <p style={{ margin: '0 0 14px 0', fontSize: 12.5, color: THEME.colors.textSecondary }}>
              Assign qualified salon services and optional voluntary stylist profile preferences.
            </p>
            <form onSubmit={e => void handleSaveSkills(e)} style={{ display: 'grid', gap: 12 }}>
              <label style={{ fontSize: 12.5, fontWeight: 700 }}>
                Voluntary Stylist Gender
                <select
                  value={skillGender}
                  onChange={e =>
                    setSkillGender(
                      e.target.value as
                        'unspecified' | 'male' | 'female' | 'non_binary' | 'prefer_not_to_say'
                    )
                  }
                  style={{ width: '100%', marginTop: 4 }}
                >
                  <option value="unspecified">Unspecified</option>
                  <option value="male">Male Stylist</option>
                  <option value="female">Female Stylist</option>
                  <option value="non_binary">Non-binary</option>
                  <option value="prefer_not_to_say">Prefer not to say</option>
                </select>
              </label>
              <label style={{ fontSize: 12.5, fontWeight: 700 }}>
                Specialization Note
                <input
                  type="text"
                  value={skillSpecialization}
                  onChange={e => setSkillSpecialization(e.target.value)}
                  placeholder="e.g. Bridal Makeup, Hair Color, Kids Cuts"
                  style={{ width: '100%', marginTop: 4 }}
                />
              </label>
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
                  Qualified Services ({skillServiceIds.length})
                </div>
                <div style={{ display: 'grid', gap: 6, maxHeight: 190, overflowY: 'auto' }}>
                  {services
                    .filter(s => s.is_active !== false)
                    .map(svc => {
                      const checked = skillServiceIds.includes(svc.id);
                      return (
                        <label
                          key={svc.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '6px 10px',
                            borderRadius: THEME.radii.md,
                            border: `1px solid ${THEME.colors.border}`
                          }}
                        >
                          <span
                            style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSkillServiceIds(prev =>
                                  prev.includes(svc.id)
                                    ? prev.filter(id => id !== svc.id)
                                    : [...prev, svc.id]
                                )
                              }
                            />
                            {svc.name}
                          </span>
                          <span style={{ fontSize: 12 }}>₹{svc.price}</span>
                        </label>
                      );
                    })}
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button
                  type="button"
                  onClick={() => setEditingSkillsBarber(null)}
                  style={{ padding: '8px 14px', borderRadius: THEME.radii.md }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSkills}
                  style={{
                    backgroundColor: THEME.colors.brandGold,
                    color: THEME.colors.brandEspresso,
                    padding: '8px 16px',
                    borderRadius: THEME.radii.md,
                    fontWeight: 700
                  }}
                >
                  {savingSkills ? 'Saving...' : 'Save Skills'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
