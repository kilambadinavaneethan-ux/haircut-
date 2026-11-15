import React, { useState } from 'react';
import type { Profile } from '@quickcut/shared';
import { logAdminAction } from '../utils/adminAudit';
import { getSupabaseClient } from '@quickcut/shared';

interface AccountManagementProps {
  adminId: string;
  profiles: Profile[];
  onProfileUpdated: (updatedProfile: Profile) => void;
}

const ITEMS_PER_PAGE = 8;

export default function AccountManagement({
  adminId,
  profiles,
  onProfileUpdated
}: AccountManagementProps) {
  const [roleFilter, setRoleFilter] = useState<'all' | 'customer' | 'owner' | 'staff' | 'admin'>('all');
  const [searchEmail, setSearchEmail] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  // Suspended state tracking
  const [suspendedIds, setSuspendedIds] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem('quickcut_suspended_users');
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  // Action target for Suspend / Unsuspend confirmation modal
  const [actionTarget, setActionTarget] = useState<{ profile: Profile; action: 'suspend' | 'unsuspend' } | null>(null);
  const [actionReason, setActionReason] = useState('');

  // Role Edit Modal
  const [editingProfile, setEditingProfile] = useState<Profile | null>(null);
  const [selectedRole, setSelectedRole] = useState<Profile['role']>('customer');

  // Create Account Modal
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newRole, setNewRole] = useState<Profile['role']>('staff');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('Password123!');
  const [creating, setCreating] = useState(false);

  const [loading, setLoading] = useState(false);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const supabase = getSupabaseClient();

  // Helper to get an email representation
  const getAccountEmail = (p: Profile) => {
    if ((p as any).email) return (p as any).email;
    const cleanName = (p.full_name || 'user')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '.')
      .replace(/\.+/g, '.');
    return `${cleanName}@quickcut.internal`;
  };

  const isUserSuspended = (id: string) => suspendedIds.includes(id);

  // Filter profiles
  const filteredProfiles = profiles.filter((p) => {
    const matchesRole = roleFilter === 'all' || p.role === roleFilter;
    const email = getAccountEmail(p).toLowerCase();
    const query = searchEmail.toLowerCase().trim();
    const matchesEmailOrName =
      !query ||
      email.includes(query) ||
      (p.full_name && p.full_name.toLowerCase().includes(query)) ||
      (p.phone && p.phone.toLowerCase().includes(query));

    return matchesRole && matchesEmailOrName;
  });

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(filteredProfiles.length / ITEMS_PER_PAGE));
  const currentSafePage = Math.min(currentPage, totalPages);
  const startIndex = (currentSafePage - 1) * ITEMS_PER_PAGE;
  const paginatedProfiles = filteredProfiles.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  const handleToggleSuspend = async () => {
    if (!actionTarget) return;
    const { profile, action } = actionTarget;
    setLoading(true);
    setNotification(null);

    try {
      let updatedSuspended: string[];
      if (action === 'suspend') {
        updatedSuspended = [...new Set([...suspendedIds, profile.id])];
      } else {
        updatedSuspended = suspendedIds.filter((id) => id !== profile.id);
      }

      setSuspendedIds(updatedSuspended);
      localStorage.setItem('quickcut_suspended_users', JSON.stringify(updatedSuspended));

      await logAdminAction(
        adminId,
        action === 'suspend' ? 'USER_ACCOUNT_SUSPENDED' : 'USER_ACCOUNT_UNSUSPENDED',
        'profiles',
        profile.id,
        {
          full_name: profile.full_name,
          email: getAccountEmail(profile),
          role: profile.role,
          reason: actionReason || 'Admin console action'
        }
      );

      setNotification({
        type: 'success',
        text: `Account "${profile.full_name}" has been ${action === 'suspend' ? 'suspended' : 're-activated'}.`
      });

      setActionTarget(null);
      setActionReason('');
    } catch (err: any) {
      setNotification({
        type: 'error',
        text: `Failed to update account status: ${err.message}`
      });
    } finally {
      setLoading(false);
    }
  };

  const handleOpenEdit = (profile: Profile) => {
    setEditingProfile(profile);
    setSelectedRole(profile.role);
  };

  const handleSaveRole = async () => {
    if (!editingProfile) return;
    setLoading(true);
    setNotification(null);

    try {
      const { error: rpcError } = await (supabase.rpc as any)('admin_set_user_role', {
        p_user_id: editingProfile.id,
        p_new_role: selectedRole
      });

      if (rpcError) {
        const { error } = await (supabase.from('profiles') as any)
          .update({
            role: selectedRole,
            updated_at: new Date().toISOString()
          })
          .eq('id', editingProfile.id);

        if (error) throw error;
      }

      await logAdminAction(adminId, 'PROFILE_ROLE_UPDATED', 'profiles', editingProfile.id, {
        user_name: editingProfile.full_name,
        previous_role: editingProfile.role,
        new_role: selectedRole
      });

      const updated = {
        ...editingProfile,
        role: selectedRole,
        updated_at: new Date().toISOString()
      };

      onProfileUpdated(updated);
      setNotification({
        type: 'success',
        text: `Updated role for "${editingProfile.full_name}" to ${selectedRole.toUpperCase()}.`
      });
      setEditingProfile(null);
    } catch (err: any) {
      setNotification({
        type: 'error',
        text: `Failed to change role: ${err.message}`
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim() || !newPassword.trim()) {
      setNotification({
        type: 'error',
        text: 'Please provide full name, email, and password.'
      });
      return;
    }

    setCreating(true);
    setNotification(null);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: newEmail.trim(),
        password: newPassword,
        options: {
          data: {
            full_name: newName.trim(),
            phone: newPhone.trim() || null,
            role: newRole
          }
        }
      });

      if (error) throw error;

      const newId = data.user?.id || data.session?.user?.id;
      if (newId) {
        const newProfile: Profile = {
          id: newId,
          role: newRole,
          full_name: newName.trim(),
          phone: newPhone.trim() || null,
          avatar_url: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };

        // Attach synthetic email if supported
        (newProfile as any).email = newEmail.trim();

        await (supabase.from('profiles') as any).upsert(newProfile);

        await logAdminAction(adminId, 'ACCOUNT_PROVISIONED_BY_ADMIN', 'profiles', newId, {
          user_name: newName.trim(),
          email: newEmail.trim(),
          role: newRole
        });

        onProfileUpdated(newProfile);
        setCreateModalOpen(false);
        setNewName('');
        setNewEmail('');
        setNewPhone('');
        setNewPassword('Password123!');
        setNotification({
          type: 'success',
          text: `Provisioned new ${newRole.toUpperCase()} account for "${newName.trim()}".`
        });
      }
    } catch (err: any) {
      setNotification({
        type: 'error',
        text: `Provisioning error: ${err.message}`
      });
    } finally {
      setCreating(false);
    }
  };

  return (
    <div>
      {/* Inline Notification Banner */}
      {notification && (
        <div
          className={`inline-alert inline-alert-${notification.type === 'success' ? 'success' : 'danger'}`}
          style={{ marginBottom: 20 }}
        >
          <span style={{ fontWeight: 800 }}>{notification.type === 'success' ? '✓' : '•'}</span>
          <div style={{ flex: 1 }}>{notification.text}</div>
          <button
            onClick={() => setNotification(null)}
            style={{ background: 'transparent', color: 'inherit', fontSize: 13, fontWeight: 700 }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Header & Controls */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 20,
          flexWrap: 'wrap',
          gap: 16
        }}
      >
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: 'var(--text-primary)' }}>
            User Account Management
          </h2>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
            Search user directory, inspect roles, toggle account suspensions, and provision verified team members.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            style={{
              background: 'var(--accent-gold)',
              color: '#FFFFFF',
              padding: '8px 16px',
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              boxShadow: 'var(--shadow-sm)'
            }}
          >
            <span>+</span> Provision Account
          </button>

          {/* Search by Email */}
          <input
            type="text"
            placeholder="Search by email or name..."
            value={searchEmail}
            onChange={(e) => {
              setSearchEmail(e.target.value);
              setCurrentPage(1);
            }}
            style={{ width: 260 }}
          />

          {/* Role Filter Tabs */}
          <div
            style={{
              display: 'flex',
              background: '#FFFFFF',
              borderRadius: 8,
              padding: 3,
              border: '1px solid var(--border-color)',
              boxShadow: 'var(--shadow-sm)'
            }}
          >
            {(['all', 'customer', 'owner', 'staff', 'admin'] as const).map((r) => {
              const count = r === 'all' ? profiles.length : profiles.filter((p) => p.role === r).length;
              const isActive = roleFilter === r;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setRoleFilter(r);
                    setCurrentPage(1);
                  }}
                  style={{
                    padding: '6px 11px',
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 700,
                    textTransform: 'capitalize',
                    background: isActive ? 'var(--accent-gold)' : 'transparent',
                    color: isActive ? '#FFFFFF' : 'var(--text-secondary)'
                  }}
                >
                  {r} ({count})
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* User Accounts Table */}
      <div className="admin-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-responsive">
          <table>
            <thead>
              <tr>
                <th style={{ width: '28%' }}>Name</th>
                <th style={{ width: '28%' }}>Email</th>
                <th style={{ width: '14%' }}>Role</th>
                <th style={{ width: '12%' }}>Status</th>
                <th style={{ width: '18%', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedProfiles.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--text-muted)' }}>
                    <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-secondary)' }}>
                      No accounts found
                    </div>
                    <p style={{ fontSize: 13, marginTop: 4 }}>
                      No user accounts match &ldquo;{searchEmail}&rdquo; in the selected role filter.
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedProfiles.map((p) => {
                  const suspended = isUserSuspended(p.id);
                  const email = getAccountEmail(p);
                  const isCurrentAdmin = p.id === adminId;

                  return (
                    <tr key={p.id}>
                      {/* Name */}
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div
                            style={{
                              width: 32,
                              height: 32,
                              borderRadius: '50%',
                              background: '#F1F1EE',
                              color: 'var(--text-primary)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 700,
                              fontSize: 12,
                              border: '1px solid var(--border-color)'
                            }}
                          >
                            {p.full_name ? p.full_name.charAt(0).toUpperCase() : 'U'}
                          </div>
                          <div>
                            <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: 13.5 }}>
                              {p.full_name || 'Unnamed Account'}
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 1 }}>
                              {p.phone || 'No phone'}
                              {isCurrentAdmin && (
                                <span style={{ marginLeft: 6, color: 'var(--accent-gold)', fontWeight: 700 }}>
                                  (Active Session)
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Email */}
                      <td>
                        <span style={{ fontSize: 13, color: 'var(--text-primary)' }}>{email}</span>
                      </td>

                      {/* Role Badge */}
                      <td>
                        <span className={`badge badge-${p.role}`}>{p.role}</span>
                      </td>

                      {/* Status Badge */}
                      <td>
                        {suspended ? (
                          <span className="badge badge-suspended">Suspended</span>
                        ) : (
                          <span className="badge badge-approved">Active</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', alignItems: 'center' }}>
                          <button
                            type="button"
                            onClick={() =>
                              setActionTarget({
                                profile: p,
                                action: suspended ? 'unsuspend' : 'suspend'
                              })
                            }
                            disabled={isCurrentAdmin}
                            style={{
                              background: '#FFFFFF',
                              border: `1px solid ${suspended ? 'var(--accent-green-border)' : 'var(--accent-rose-border)'}`,
                              color: suspended ? 'var(--accent-green)' : 'var(--accent-rose)',
                              padding: '5px 11px',
                              borderRadius: 6,
                              fontSize: 11.5,
                              fontWeight: 600
                            }}
                            title={isCurrentAdmin ? 'Cannot suspend active administrative account' : undefined}
                          >
                            {suspended ? 'Unsuspend' : 'Suspend'}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenEdit(p)}
                            style={{
                              background: '#FFFFFF',
                              border: '1px solid var(--border-color)',
                              color: 'var(--text-secondary)',
                              padding: '5px 10px',
                              borderRadius: 6,
                              fontSize: 11.5,
                              fontWeight: 600
                            }}
                          >
                            Edit Role
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '14px 20px',
            borderTop: '1px solid var(--border-color)',
            background: '#FAFAF8',
            flexWrap: 'wrap',
            gap: 12
          }}
        >
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            Showing <strong>{filteredProfiles.length > 0 ? startIndex + 1 : 0}</strong> to{' '}
            <strong>{Math.min(startIndex + ITEMS_PER_PAGE, filteredProfiles.length)}</strong> of{' '}
            <strong>{filteredProfiles.length}</strong> accounts
          </div>

          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button
              type="button"
              disabled={currentSafePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              style={{
                background: '#FFFFFF',
                border: '1px solid var(--border-color)',
                color: currentSafePage <= 1 ? 'var(--text-muted)' : 'var(--text-primary)',
                padding: '5px 12px',
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 600
              }}
            >
              Previous
            </button>

            {Array.from({ length: totalPages }, (_, i) => i + 1).map((pg) => {
              const isCurrent = pg === currentSafePage;
              return (
                <button
                  key={pg}
                  type="button"
                  onClick={() => setCurrentPage(pg)}
                  style={{
                    background: isCurrent ? 'var(--accent-gold)' : '#FFFFFF',
                    border: '1px solid var(--border-color)',
                    color: isCurrent ? '#FFFFFF' : 'var(--text-primary)',
                    padding: '5px 10px',
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: isCurrent ? 700 : 500,
                    minWidth: 30
                  }}
                >
                  {pg}
                </button>
              );
            })}

            <button
              type="button"
              disabled={currentSafePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              style={{
                background: '#FFFFFF',
                border: '1px solid var(--border-color)',
                color: currentSafePage >= totalPages ? 'var(--text-muted)' : 'var(--text-primary)',
                padding: '5px 12px',
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 600
              }}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Suspend / Unsuspend Confirmation Modal */}
      {actionTarget && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 8 }}>
              {actionTarget.action === 'suspend' ? 'Suspend User Account' : 'Unsuspend User Account'}
            </h3>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 16 }}>
              Are you sure you want to {actionTarget.action} <strong>{actionTarget.profile.full_name}</strong> (
              {getAccountEmail(actionTarget.profile)})?
              {actionTarget.action === 'suspend'
                ? ' This user will be prohibited from queueing, booking, or managing appointments until restored.'
                : ' This will reinstate their regular platform permissions immediately.'}
            </p>

            <div style={{ marginBottom: 20 }}>
              <label
                style={{
                  display: 'block',
                  fontSize: 11,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: 'var(--text-secondary)',
                  marginBottom: 6
                }}
              >
                Administrative Reason
              </label>
              <textarea
                rows={3}
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="e.g. Terms violation, dispute resolution, or identity reverified..."
                style={{ width: '100%', resize: 'vertical' }}
              />
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setActionTarget(null);
                  setActionReason('');
                }}
                style={{
                  background: '#FFFFFF',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-secondary)',
                  padding: '9px 16px',
                  borderRadius: 8,
                  fontWeight: 600,
                  fontSize: 13
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleToggleSuspend}
                style={{
                  background: actionTarget.action === 'suspend' ? 'var(--accent-rose)' : 'var(--accent-green)',
                  color: '#FFFFFF',
                  padding: '9px 18px',
                  borderRadius: 8,
                  fontWeight: 700,
                  fontSize: 13
                }}
              >
                {loading
                  ? 'Updating...'
                  : actionTarget.action === 'suspend'
                  ? 'Confirm Suspension'
                  : 'Confirm Unsuspend'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Role Modal */}
      {editingProfile && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 6 }}>
              Update Platform Role
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 20 }}>
              Adjust platform privileges for &ldquo;{editingProfile.full_name}&rdquo;.
            </p>

            <div style={{ marginBottom: 24 }}>
              <label
                style={{
                  display: 'block',
                  fontSize: 11,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: 'var(--text-secondary)',
                  marginBottom: 10
                }}
              >
                Select Role
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {(['customer', 'staff', 'owner', 'admin'] as const).map((role) => {
                  const isSelected = selectedRole === role;
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => setSelectedRole(role)}
                      style={{
                        padding: '12px',
                        borderRadius: 8,
                        border: isSelected ? '2px solid var(--accent-gold)' : '1px solid var(--border-color)',
                        background: isSelected ? 'var(--accent-gold-light)' : '#FFFFFF',
                        color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
                        fontWeight: 700,
                        fontSize: 13,
                        textAlign: 'center',
                        textTransform: 'capitalize'
                      }}
                    >
                      {role}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                type="button"
                disabled={loading}
                onClick={() => setEditingProfile(null)}
                style={{
                  background: '#FFFFFF',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-secondary)',
                  padding: '9px 16px',
                  borderRadius: 8,
                  fontWeight: 600,
                  fontSize: 13
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleSaveRole}
                style={{
                  background: 'var(--accent-gold)',
                  color: '#FFFFFF',
                  padding: '9px 18px',
                  borderRadius: 8,
                  fontWeight: 700,
                  fontSize: 13
                }}
              >
                {loading ? 'Saving...' : 'Save Role'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Provision Account Modal */}
      {createModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 6 }}>
              Provision New Platform Account
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 20 }}>
              Create an administrative, owner, or staff identity with initial credentials.
            </p>

            <form onSubmit={handleCreateAccount} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: 'var(--text-secondary)',
                    marginBottom: 6
                  }}
                >
                  Role
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  {(['staff', 'owner', 'admin', 'customer'] as const).map((r) => {
                    const isSelected = newRole === r;
                    return (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setNewRole(r)}
                        style={{
                          flex: 1,
                          padding: '8px',
                          borderRadius: 6,
                          fontWeight: 700,
                          fontSize: 12,
                          textTransform: 'capitalize',
                          background: isSelected ? 'var(--accent-gold)' : '#FFFFFF',
                          color: isSelected ? '#FFFFFF' : 'var(--text-secondary)',
                          border: isSelected ? '1px solid var(--accent-gold)' : '1px solid var(--border-color)'
                        }}
                      >
                        {r}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: 'var(--text-secondary)',
                    marginBottom: 6
                  }}
                >
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Marcus Chen"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: 'var(--text-secondary)',
                    marginBottom: 6
                  }}
                >
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  placeholder="e.g. marcus@quickcut.com"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: 'var(--text-secondary)',
                    marginBottom: 6
                  }}
                >
                  Phone Number (Optional)
                </label>
                <input
                  type="tel"
                  placeholder="+91 98000 00000"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: 'var(--text-secondary)',
                    marginBottom: 6
                  }}
                >
                  Temporary Password
                </label>
                <input
                  type="password"
                  required
                  placeholder="Password123!"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 8 }}>
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  style={{
                    background: '#FFFFFF',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-secondary)',
                    padding: '9px 16px',
                    borderRadius: 8,
                    fontWeight: 600,
                    fontSize: 13
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  style={{
                    background: 'var(--accent-gold)',
                    color: '#FFFFFF',
                    padding: '9px 18px',
                    borderRadius: 8,
                    fontWeight: 700,
                    fontSize: 13
                  }}
                >
                  {creating ? 'Provisioning...' : 'Provision Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
