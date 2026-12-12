import React, { useMemo, useState } from 'react';
import type { Profile } from '@quickcut/shared';
import { logAdminAction } from '../../utils/adminAudit';
import { getWebAccountEmail } from '../../utils/anomalyDetector';
import {
  deleteWebUserAccount,
  provisionWebAccount,
  updateWebUserRole
} from '../../services/adminWebAccountService';
import { AccountTable } from './AccountTable';
import {
  DeleteAccountModal,
  EditRoleModal,
  ProvisionAccountModal,
  SuspendAccountModal
} from './AccountModals';

interface AccountManagementProps {
  adminId: string;
  profiles: Profile[];
  onProfileUpdated: (updatedProfile: Profile) => void;
  onProfileDeleted: (deletedProfile: Profile) => void;
}

const ITEMS_PER_PAGE = 8;
const SUSPENDED_STORAGE_KEY = 'quickcut_suspended_users';
const ROLE_FILTERS: Array<'all' | Profile['role']> = ['all', 'customer', 'owner', 'staff', 'admin'];

function readSuspendedIds(): string[] {
  try {
    const raw = localStorage.getItem(SUSPENDED_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function AccountManagement({
  adminId,
  profiles,
  onProfileUpdated,
  onProfileDeleted
}: AccountManagementProps) {
  const [roleFilter, setRoleFilter] = useState<'all' | Profile['role']>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const [suspendedIds, setSuspendedIds] = useState<string[]>(readSuspendedIds);

  const [suspendTarget, setSuspendTarget] = useState<Profile | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [editRoleTarget, setEditRoleTarget] = useState<Profile | null>(null);
  const [selectedNewRole, setSelectedNewRole] = useState<Profile['role']>('customer');
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null);

  const [showProvisionModal, setShowProvisionModal] = useState(false);
  const [provisionedProfiles, setProvisionedProfiles] = useState<Profile[]>([]);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('Password123!');
  const [newRole, setNewRole] = useState<Profile['role']>('staff');

  const [loading, setLoading] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const combinedProfiles = useMemo(() => {
    const existingIds = new Set(profiles.map(p => p.id));
    const additions = provisionedProfiles.filter(p => !existingIds.has(p.id));
    return [...additions, ...profiles];
  }, [profiles, provisionedProfiles]);

  const filteredProfiles = useMemo(() => {
    const query = searchTerm.toLowerCase();
    return combinedProfiles.filter(p => {
      const matchesRole = roleFilter === 'all' || p.role === roleFilter;
      const email = getWebAccountEmail(p);
      const matchesSearch =
        (p.full_name && p.full_name.toLowerCase().includes(query)) ||
        email.toLowerCase().includes(query) ||
        (p.phone && p.phone.toLowerCase().includes(query));
      return matchesRole && matchesSearch;
    });
  }, [combinedProfiles, roleFilter, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredProfiles.length / ITEMS_PER_PAGE));
  const paginatedProfiles = filteredProfiles.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  const handleToggleSuspend = async () => {
    if (!suspendTarget) return;
    setLoading(true);
    setFeedbackMessage(null);

    try {
      const isCurrentlySuspended = suspendedIds.includes(suspendTarget.id);
      const nextList = isCurrentlySuspended
        ? suspendedIds.filter(id => id !== suspendTarget.id)
        : [...suspendedIds, suspendTarget.id];

      localStorage.setItem(SUSPENDED_STORAGE_KEY, JSON.stringify(nextList));
      setSuspendedIds(nextList);

      const actionName = isCurrentlySuspended
        ? 'USER_ACCOUNT_UNSUSPENDED'
        : 'USER_ACCOUNT_SUSPENDED';

      await logAdminAction(adminId, actionName, 'profiles', suspendTarget.id, {
        user_name: suspendTarget.full_name,
        role: suspendTarget.role,
        reason: suspendReason || 'Administrative intervention'
      });

      setFeedbackMessage({
        type: 'success',
        text: isCurrentlySuspended
          ? `Account "${suspendTarget.full_name}" has been restored to active standing.`
          : `Account "${suspendTarget.full_name}" has been suspended.`
      });
      setSuspendTarget(null);
      setSuspendReason('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to persist audit log';
      setFeedbackMessage({
        type: 'error',
        text: `Failed to update account standing: ${msg}`
      });
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateRole = async () => {
    if (!editRoleTarget) return;
    setLoading(true);
    setFeedbackMessage(null);

    try {
      const updatedProfile = await updateWebUserRole({
        adminId,
        profile: editRoleTarget,
        newRole: selectedNewRole
      });
      onProfileUpdated(updatedProfile);
      setFeedbackMessage({
        type: 'success',
        text: `Updated role for "${editRoleTarget.full_name}" to ${selectedNewRole.toUpperCase()}.`
      });
      setEditRoleTarget(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Update error';
      setFeedbackMessage({
        type: 'error',
        text: `Error updating role: ${msg}`
      });
    } finally {
      setLoading(false);
    }
  };

  const handleProvisionAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim() || !newPassword.trim()) return;

    setLoading(true);
    setFeedbackMessage(null);

    try {
      const created = await provisionWebAccount({
        adminId,
        role: newRole,
        name: newName.trim(),
        email: newEmail.trim(),
        phone: newPhone.trim() || null,
        password: newPassword
      });

      setProvisionedProfiles(prev => [created, ...prev]);
      onProfileUpdated(created);

      setFeedbackMessage({
        type: 'success',
        text: `Successfully provisioned ${newRole.toUpperCase()} account for ${newName} (${newEmail}).`
      });
      setShowProvisionModal(false);
      setNewName('');
      setNewEmail('');
      setNewPhone('');
      setNewPassword('Password123!');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Auth provisioning failed';
      setFeedbackMessage({
        type: 'error',
        text: `Provisioning failed: ${msg}`
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!deleteTarget) return;
    setLoading(true);
    setFeedbackMessage(null);

    try {
      await deleteWebUserAccount(deleteTarget.id);
      setProvisionedProfiles(prev => prev.filter(p => p.id !== deleteTarget.id));
      onProfileDeleted(deleteTarget);
      setFeedbackMessage({
        type: 'success',
        text: `Deleted account for "${deleteTarget.full_name || 'User'}" (${deleteTarget.role.toUpperCase()}).`
      });
      setDeleteTarget(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Delete error';
      setFeedbackMessage({
        type: 'error',
        text: `Could not delete account: ${msg}`
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      {feedbackMessage && (
        <div
          className={`inline-alert inline-alert-${feedbackMessage.type === 'success' ? 'success' : 'danger'}`}
          style={{ marginBottom: 20 }}
        >
          <span style={{ fontWeight: 800 }}>{feedbackMessage.type === 'success' ? '✓' : '•'}</span>
          <div style={{ flex: 1 }}>{feedbackMessage.text}</div>
          <button
            type="button"
            onClick={() => setFeedbackMessage(null)}
            style={{ background: 'transparent', color: 'inherit', fontWeight: 700 }}
          >
            ✕
          </button>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16,
          marginBottom: 24
        }}
      >
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800 }}>User Account Management</h1>
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 2 }}>
            Manage customers, salon owners, barbers, and administrators across QuickCut
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowProvisionModal(true)}
          style={{
            background: 'var(--accent-gold)',
            color: 'var(--text-inverse)',
            fontWeight: 700,
            padding: '10px 18px',
            borderRadius: 8,
            fontSize: 13.5,
            boxShadow: 'var(--shadow-gold-glow)',
            display: 'flex',
            alignItems: 'center',
            gap: 8
          }}
        >
          + Provision Account
        </button>
      </div>

      <div
        className="admin-card"
        style={{
          padding: 16,
          marginBottom: 20,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16
        }}
      >
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {ROLE_FILTERS.map(rf => {
            const count =
              rf === 'all'
                ? combinedProfiles.length
                : combinedProfiles.filter(p => p.role === rf).length;
            const active = roleFilter === rf;
            return (
              <button
                key={rf}
                type="button"
                onClick={() => {
                  setRoleFilter(rf);
                  setCurrentPage(1);
                }}
                style={{
                  padding: '6px 14px',
                  borderRadius: 6,
                  fontSize: 12.5,
                  fontWeight: 600,
                  textTransform: 'capitalize',
                  background: active ? 'var(--accent-gold-light)' : 'var(--bg-subtle)',
                  border: active ? '1px solid var(--accent-gold-border)' : '1px solid transparent',
                  color: active ? 'var(--accent-gold-text)' : 'var(--text-secondary)'
                }}
              >
                {rf} ({count})
              </button>
            );
          })}
        </div>

        <div style={{ flex: '1 1 240px', maxWidth: 320 }}>
          <input
            type="text"
            placeholder="Search by email or name..."
            value={searchTerm}
            onChange={e => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            style={{ width: '100%' }}
          />
        </div>
      </div>

      <AccountTable
        profiles={paginatedProfiles}
        adminId={adminId}
        suspendedIds={suspendedIds}
        currentPage={currentPage}
        totalPages={totalPages}
        totalFiltered={filteredProfiles.length}
        onPageChange={setCurrentPage}
        onSelectSuspend={profile => {
          setSuspendTarget(profile);
          setSuspendReason('');
        }}
        onSelectEditRole={profile => {
          setEditRoleTarget(profile);
          setSelectedNewRole(profile.role);
        }}
        onSelectDelete={profile => setDeleteTarget(profile)}
      />

      {deleteTarget && (
        <DeleteAccountModal
          target={deleteTarget}
          loading={loading}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => void handleDeleteAccount()}
        />
      )}

      {suspendTarget && (
        <SuspendAccountModal
          target={suspendTarget}
          isSuspended={suspendedIds.includes(suspendTarget.id)}
          reason={suspendReason}
          loading={loading}
          onReasonChange={setSuspendReason}
          onClose={() => setSuspendTarget(null)}
          onConfirm={() => void handleToggleSuspend()}
        />
      )}

      {editRoleTarget && (
        <EditRoleModal
          target={editRoleTarget}
          selectedRole={selectedNewRole}
          loading={loading}
          onSelectRole={setSelectedNewRole}
          onClose={() => setEditRoleTarget(null)}
          onConfirm={() => void handleUpdateRole()}
        />
      )}

      {showProvisionModal && (
        <ProvisionAccountModal
          role={newRole}
          name={newName}
          email={newEmail}
          phone={newPhone}
          password={newPassword}
          loading={loading}
          onRoleChange={setNewRole}
          onNameChange={setNewName}
          onEmailChange={setNewEmail}
          onPhoneChange={setNewPhone}
          onPasswordChange={setNewPassword}
          onClose={() => setShowProvisionModal(false)}
          onSubmit={e => void handleProvisionAccount(e)}
        />
      )}
    </div>
  );
}
