import React, { useState } from 'react';
import { Barber, ShopStaff, getSupabaseClient, createIsolatedAuthClient } from '@quickcut/shared';
import { THEME } from '../theme';
import { StaffJoinCodes } from './StaffJoinCodes';
import {
  IconStaff,
  IconPlus,
  IconMail,
  IconUser,
  IconLock,
  IconPhone,
  IconTrash,
  IconCheck,
  IconClose,
  IconAlertCircle,
  IconCheckCircle
} from './Icons';

interface StaffBarberManagerProps {
  shopId: string;
  barbers: Barber[];
  staff: (ShopStaff & { profile?: { full_name: string; phone: string; email?: string } })[];
  onReload: () => void;
}

export function StaffBarberManager({
  shopId,
  barbers,
  staff,
  onReload
}: StaffBarberManagerProps) {
  // New Barber chair state
  const [newBarberName, setNewBarberName] = useState('');
  const [addingBarber, setAddingBarber] = useState(false);

  // Invite / Provision Staff state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [invitePassword, setInvitePassword] = useState('Password123!');
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteRole, setInviteRole] = useState<'barber' | 'senior_barber' | 'manager' | 'receptionist'>('barber');
  const [invitingStaff, setInvitingStaff] = useState(false);

  // Modal / Feedback state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<{ type: 'barber' | 'staff'; id: string; name: string } | null>(null);
  const [issuedCredentials, setIssuedCredentials] = useState<{
    name: string;
    email: string;
    password: string;
    role: string;
  } | null>(null);

  const supabase = getSupabaseClient();

  const clearFeedbackAfterTimeout = () => {
    setTimeout(() => {
      setFeedback(null);
    }, 4500);
  };

  // 1. Add Barber Station
  const handleAddBarber = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBarberName.trim()) return;

    setAddingBarber(true);
    setFeedback(null);
    try {
      const { error } = await (supabase.from('barbers') as any).insert({
        shop_id: shopId,
        name: newBarberName.trim(),
        is_active: true
      });

      if (error) throw error;
      setNewBarberName('');
      setFeedback({ type: 'success', text: `Barber station "${newBarberName.trim()}" added successfully.` });
      clearFeedbackAfterTimeout();
      onReload();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not add barber';
      setFeedback({ type: 'error', text: msg });
    } finally {
      setAddingBarber(false);
    }
  };

  // 2. Toggle Barber Duty
  const handleToggleBarber = async (barber: Barber) => {
    setFeedback(null);
    try {
      const { error } = await (supabase.from('barbers') as any)
        .update({ is_active: !barber.is_active })
        .eq('id', barber.id);

      if (error) throw error;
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

  // 3. Remove Barber
  const handleConfirmRemoveBarber = async (barberId: string) => {
    setFeedback(null);
    try {
      const { error } = await (supabase.from('barbers') as any).delete().eq('id', barberId);
      if (error) throw error;
      setConfirmDeleteId(null);
      setFeedback({ type: 'success', text: 'Barber removed from shop roster.' });
      clearFeedbackAfterTimeout();
      onReload();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error removing barber';
      setFeedback({ type: 'error', text: msg });
    }
  };

  // 4. Provision / Invite Staff Account
  const handleInviteStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = inviteEmail.trim();
    const cleanName = inviteName.trim();
    const cleanPassword = invitePassword.trim();

    if (!cleanEmail || !cleanName) {
      setFeedback({ type: 'error', text: 'Please provide both staff full name and email address.' });
      return;
    }

    setInvitingStaff(true);
    setFeedback(null);
    try {
      // Create account via isolated client to keep owner session intact
      const isolatedAuth = createIsolatedAuthClient();
      const { data: authData, error: authErr } = await isolatedAuth.auth.signUp({
        email: cleanEmail,
        password: cleanPassword || 'Password123!',
        options: {
          data: {
            full_name: cleanName,
            role: 'staff',
            phone: invitePhone.trim() || null
          }
        }
      });

      if (authErr) throw authErr;

      const staffUserId = authData.user?.id || authData.session?.user?.id;
      if (!staffUserId) {
        throw new Error('Could not obtain generated staff user ID.');
      }

      // Upsert profile
      await (supabase.from('profiles') as any).upsert({
        id: staffUserId,
        role: 'staff',
        full_name: cleanName,
        phone: invitePhone.trim() || null,
        updated_at: new Date().toISOString()
      });

      // Link to shop_staff
      await (supabase.from('shop_staff') as any).upsert({
        shop_id: shopId,
        user_id: staffUserId,
        role: inviteRole
      });

      // Also create a barber chair so they can receive queue appointments
      await (supabase.from('barbers') as any).insert({
        shop_id: shopId,
        user_id: staffUserId,
        name: cleanName,
        is_active: true
      });

      setIssuedCredentials({
        name: cleanName,
        email: cleanEmail,
        password: cleanPassword || 'Password123!',
        role: inviteRole
      });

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

  // 5. Revoke / Unlink Staff
  const handleConfirmRemoveStaff = async (staffId: string) => {
    setFeedback(null);
    try {
      const { error } = await (supabase.from('shop_staff') as any).delete().eq('id', staffId);
      if (error) throw error;
      setConfirmDeleteId(null);
      setFeedback({ type: 'success', text: 'Staff privileges revoked from this shop.' });
      clearFeedbackAfterTimeout();
      onReload();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error revoking staff access';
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
      {/* Feedback Banner */}
      {feedback && (
        <div
          style={{
            backgroundColor:
              feedback.type === 'success' ? THEME.colors.status.successBg : THEME.colors.status.errorBg,
            border: `1px solid ${
              feedback.type === 'success' ? THEME.colors.status.successBorder : THEME.colors.status.errorBorder
            }`,
            color: feedback.type === 'success' ? THEME.colors.status.success : THEME.colors.status.error,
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
            {feedback.type === 'success' ? <IconCheckCircle size={18} /> : <IconAlertCircle size={18} />}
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

      {/* TOP SECTION: Invite Staff Member Form */}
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
              <h3 style={{ fontSize: 17, fontWeight: 700, color: THEME.colors.textPrimary, margin: 0 }}>
                Invite Staff & Barbers
              </h3>
            </div>
            <p style={{ fontSize: 13, color: THEME.colors.textSecondary, margin: '4px 0 0 0' }}>
              Add team members to operate chairs, manage queue tickets, and view shop appointments.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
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

        {/* Quick Invite Form */}
        <form
          onSubmit={handleInviteStaff}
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
              onChange={(e) => setInviteName(e.target.value)}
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
              onChange={(e) => setInviteEmail(e.target.value)}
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
              onChange={(e) => setInviteRole(e.target.value as typeof inviteRole)}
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
              boxShadow: '0 1px 3px rgba(200, 169, 110, 0.3)',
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

      {/* TWO COLUMNS: Active Staff & Barber Chairs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 24 }}>
        {/* Column 1: Staff Cards */}
        <div
          style={{
            backgroundColor: THEME.colors.card,
            border: `1px solid ${THEME.colors.border}`,
            borderRadius: THEME.radii.xl,
            padding: '24px',
            boxShadow: THEME.shadows.card
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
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
            {staff.map((s) => (
              <div
                key={s.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '14px 16px',
                  backgroundColor: '#FFFFFF',
                  border: `1px solid ${THEME.colors.border}`,
                  borderRadius: THEME.radii.lg,
                  boxShadow: '0 1px 2px rgba(0,0,0,0.03)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: THEME.radii.full,
                      backgroundColor: '#F3ECE2',
                      color: THEME.colors.brandEspresso,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      fontSize: 14
                    }}
                  >
                    {(s.profile?.full_name || 'Staff').charAt(0).toUpperCase()}
                  </div>

                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <p style={{ margin: 0, fontWeight: 700, fontSize: 14, color: THEME.colors.textPrimary }}>
                        {s.profile?.full_name || 'Staff Member'}
                      </p>
                      <span className="badge badge-approved" style={{ fontSize: 10, padding: '2px 8px' }}>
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
                          borderRadius: THEME.radii.xs
                        }}
                      >
                        {s.role.replace('_', ' ').toUpperCase()}
                      </span>
                      {s.profile?.phone && (
                        <span style={{ fontSize: 11, color: THEME.colors.textMuted }}>
                          {s.profile.phone}
                        </span>
                      )}
                      <span style={{ fontSize: 11, color: THEME.colors.textMuted }}>
                        ID: {s.user_id.slice(0, 6)}...
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setConfirmDeleteId({
                      type: 'staff',
                      id: s.id,
                      name: s.profile?.full_name || 'this staff member'
                    })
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
                  onMouseEnter={(e) => {
                    e.currentTarget.style.color = THEME.colors.status.error;
                    e.currentTarget.style.backgroundColor = THEME.colors.status.errorBg;
                    e.currentTarget.style.borderColor = THEME.colors.status.errorBorder;
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.color = THEME.colors.textMuted;
                    e.currentTarget.style.backgroundColor = 'transparent';
                    e.currentTarget.style.borderColor = 'transparent';
                  }}
                >
                  Revoke
                </button>
              </div>
            ))}

            {staff.length === 0 && (
              <div
                style={{
                  textAlign: 'center',
                  padding: '32px 16px',
                  backgroundColor: '#FAF9F6',
                  borderRadius: THEME.radii.lg,
                  border: `1px dashed ${THEME.colors.border}`
                }}
              >
                <IconStaff size={28} color={THEME.colors.textMuted} />
                <p style={{ margin: '8px 0 2px 0', fontSize: 13, fontWeight: 600, color: THEME.colors.textPrimary }}>
                  No Staff Members Yet
                </p>
                <p style={{ margin: 0, fontSize: 12, color: THEME.colors.textSecondary }}>
                  Use the form above to invite or provision staff barbers.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Column 2: Barber Chairs & Active Availability */}
        <div
          style={{
            backgroundColor: THEME.colors.card,
            border: `1px solid ${THEME.colors.border}`,
            borderRadius: THEME.radii.xl,
            padding: '24px',
            boxShadow: THEME.shadows.card
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: THEME.colors.textPrimary, margin: 0 }}>
                Barber Chairs & Stations ({barbers.length})
              </h3>
              <p style={{ fontSize: 12, color: THEME.colors.textSecondary, margin: '2px 0 0 0' }}>
                Toggle active stylist availability for automatic queue dispatch.
              </p>
            </div>
          </div>

          {/* Quick Add Barber Station Form */}
          <form onSubmit={handleAddBarber} style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            <input
              type="text"
              placeholder="Barber / Station name (e.g. Chair 1 - Marcus)"
              value={newBarberName}
              onChange={(e) => setNewBarberName(e.target.value)}
              style={{ flex: 1 }}
              required
            />
            <button
              type="submit"
              disabled={addingBarber || !newBarberName.trim()}
              style={{
                backgroundColor: THEME.colors.brandEspresso,
                color: '#FFFFFF',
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

          {/* Barber List */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {barbers.map((b) => (
              <div
                key={b.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '12px 16px',
                  backgroundColor: '#FFFFFF',
                  border: `1px solid ${THEME.colors.border}`,
                  borderRadius: THEME.radii.lg,
                  boxShadow: '0 1px 2px rgba(0,0,0,0.03)'
                }}
              >
                <div>
                  <p style={{ margin: 0, fontWeight: 700, fontSize: 14, color: THEME.colors.textPrimary }}>
                    {b.name}
                  </p>
                  <p style={{ margin: '2px 0 0 0', fontSize: 11, color: THEME.colors.textMuted }}>
                    Chair ID: {b.id.slice(0, 8)}
                  </p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => handleToggleBarber(b)}
                    className={`badge ${b.is_active ? 'badge-approved' : 'badge-suspended'}`}
                    style={{ border: 'none', cursor: 'pointer', padding: '5px 12px', fontSize: 11 }}
                  >
                    {b.is_active ? '● Active Duty' : '○ Off Duty'}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDeleteId({
                        type: 'barber',
                        id: b.id,
                        name: b.name
                      })
                    }
                    style={{
                      background: 'none',
                      color: THEME.colors.textMuted,
                      padding: 6,
                      borderRadius: THEME.radii.sm,
                      display: 'flex'
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.color = THEME.colors.status.error;
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.color = THEME.colors.textMuted;
                    }}
                    title="Remove Barber"
                  >
                    <IconTrash size={16} />
                  </button>
                </div>
              </div>
            ))}

            {barbers.length === 0 && (
              <div
                style={{
                  textAlign: 'center',
                  padding: '32px 16px',
                  backgroundColor: '#FAF9F6',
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
      </div>

      {/* Shop Switch Codes (One-Time Staff Transfer Codes) */}
      <StaffJoinCodes shopId={shopId} />

      {/* Confirmation Modal for Revoke / Delete */}
      {confirmDeleteId && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: 440 }}>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: THEME.colors.textPrimary, margin: 0 }}>
              {confirmDeleteId.type === 'staff' ? 'Revoke Staff Access?' : 'Remove Barber Station?'}
            </h3>
            <p style={{ fontSize: 13, color: THEME.colors.textSecondary, margin: '8px 0 20px 0', lineHeight: 1.5 }}>
              Are you sure you want to remove <strong>&quot;{confirmDeleteId.name}&quot;</strong>? This action cannot be
              undone.
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                style={{
                  backgroundColor: '#FFFFFF',
                  border: `1px solid ${THEME.colors.border}`,
                  color: THEME.colors.textSecondary,
                  padding: '8px 16px',
                  borderRadius: THEME.radii.md,
                  fontSize: 13,
                  fontWeight: 600
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmDeleteId.type === 'staff') {
                    handleConfirmRemoveStaff(confirmDeleteId.id);
                  } else {
                    handleConfirmRemoveBarber(confirmDeleteId.id);
                  }
                }}
                style={{
                  backgroundColor: THEME.colors.status.error,
                  color: '#FFFFFF',
                  padding: '8px 18px',
                  borderRadius: THEME.radii.md,
                  fontSize: 13,
                  fontWeight: 700
                }}
              >
                Yes, Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Provision Staff Account Details */}
      {createModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: 500 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
              <div>
                <h3 style={{ fontSize: 18, fontWeight: 700, color: THEME.colors.textPrimary, margin: 0 }}>
                  Generate Staff Login Account
                </h3>
                <p style={{ fontSize: 13, color: THEME.colors.textSecondary, margin: '4px 0 0 0' }}>
                  Create secure login credentials so your staff can log directly into the QuickCut Staff App.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                style={{ background: 'none', color: THEME.colors.textMuted, padding: 4, display: 'flex' }}
              >
                <IconClose size={20} />
              </button>
            </div>

            <form onSubmit={handleInviteStaff} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                  Staff Barber Full Name *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Marcus Vance"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  style={{ width: '100%', boxSizing: 'border-box' }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                  Staff Login Email *
                </label>
                <input
                  type="email"
                  placeholder="marcus.barber@quickcut.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  style={{ width: '100%', boxSizing: 'border-box' }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                  Initial Password *
                </label>
                <input
                  type="text"
                  placeholder="Password123!"
                  value={invitePassword}
                  onChange={(e) => setInvitePassword(e.target.value)}
                  style={{ width: '100%', boxSizing: 'border-box' }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                  Phone Number (Optional)
                </label>
                <input
                  type="tel"
                  placeholder="+91 98888 12345"
                  value={invitePhone}
                  onChange={(e) => setInvitePhone(e.target.value)}
                  style={{ width: '100%', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                  Role / Position
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as typeof inviteRole)}
                  style={{ width: '100%', boxSizing: 'border-box' }}
                >
                  <option value="barber">Barber / Stylist</option>
                  <option value="senior_barber">Senior Stylist</option>
                  <option value="manager">Shop Manager</option>
                  <option value="receptionist">Front Desk / Reception</option>
                </select>
              </div>

              <div style={{ marginTop: 4 }}>
                <button
                  type="button"
                  onClick={handleAutofillDemo}
                  style={{
                    backgroundColor: '#FAF8F5',
                    border: `1px solid ${THEME.colors.brandGoldBorder}`,
                    color: THEME.colors.brandEspresso,
                    padding: '8px 12px',
                    borderRadius: THEME.radii.md,
                    fontSize: 12,
                    fontWeight: 600,
                    width: '100%',
                    textAlign: 'center'
                  }}
                >
                  Autofill Demo Stylist Data
                </button>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: 10,
                  marginTop: 10,
                  paddingTop: 16,
                  borderTop: `1px solid ${THEME.colors.border}`
                }}
              >
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  style={{
                    backgroundColor: '#FFFFFF',
                    border: `1px solid ${THEME.colors.border}`,
                    color: THEME.colors.textSecondary,
                    padding: '8px 16px',
                    borderRadius: THEME.radii.md,
                    fontSize: 13,
                    fontWeight: 600
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={invitingStaff}
                  style={{
                    backgroundColor: THEME.colors.brandGold,
                    color: THEME.colors.brandEspresso,
                    padding: '8px 20px',
                    borderRadius: THEME.radii.md,
                    fontSize: 13,
                    fontWeight: 700
                  }}
                >
                  {invitingStaff ? 'Provisioning...' : 'Create Staff Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Issued Credentials Receipt */}
      {issuedCredentials && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: 460 }}>
            <div style={{ textAlign: 'center', marginBottom: 18 }}>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: THEME.radii.full,
                  backgroundColor: THEME.colors.status.successBg,
                  color: THEME.colors.status.success,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 10
                }}
              >
                <IconCheckCircle size={28} />
              </div>
              <h3 style={{ fontSize: 18, fontWeight: 700, color: THEME.colors.textPrimary, margin: 0 }}>
                Staff Account Created Successfully
              </h3>
              <p style={{ fontSize: 13, color: THEME.colors.textSecondary, margin: '4px 0 0 0' }}>
                Hand these login credentials to your staff member to access the QuickCut Staff App:
              </p>
            </div>

            <div
              style={{
                backgroundColor: '#FAF8F5',
                borderRadius: THEME.radii.lg,
                padding: '16px',
                marginBottom: 20,
                border: `1px solid ${THEME.colors.border}`
              }}
            >
              <div style={{ marginBottom: 12 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: THEME.colors.textMuted }}>STAFF NAME:</span>
                <p style={{ fontSize: 14, fontWeight: 700, color: THEME.colors.textPrimary, margin: '2px 0 0 0' }}>
                  {issuedCredentials.name}
                </p>
              </div>
              <div style={{ marginBottom: 12 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: THEME.colors.textMuted }}>LOGIN EMAIL:</span>
                <p style={{ fontSize: 15, fontWeight: 700, color: THEME.colors.brandEspresso, margin: '2px 0 0 0' }}>
                  {issuedCredentials.email}
                </p>
              </div>
              <div style={{ marginBottom: 12 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: THEME.colors.textMuted }}>PASSWORD:</span>
                <p style={{ fontSize: 15, fontWeight: 700, color: THEME.colors.brandEspresso, margin: '2px 0 0 0' }}>
                  {issuedCredentials.password}
                </p>
              </div>
              <div>
                <span style={{ fontSize: 11, fontWeight: 700, color: THEME.colors.textMuted }}>ROLE:</span>
                <p style={{ fontSize: 13, fontWeight: 700, color: THEME.colors.brandGoldHover, margin: '2px 0 0 0' }}>
                  {issuedCredentials.role.toUpperCase()}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={() => setIssuedCredentials(null)}
                style={{
                  backgroundColor: THEME.colors.brandEspresso,
                  color: '#FFFFFF',
                  padding: '9px 28px',
                  borderRadius: THEME.radii.md,
                  fontWeight: 700,
                  fontSize: 14
                }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
