import React, { useMemo, useRef, useState } from 'react';
import {
  classifyCustomerGender,
  mapSupabaseAuthError,
  normalizeIndianMobile,
  type Profile,
  validateAdminProvisionAccount,
  validateConfirmPassword,
  validateEmail,
  validateFullName,
  validateMobileNumber,
  validatePassword
} from '@quickcut/shared';
import { AccountAccess } from './AccountAccess';
import { getWebAccountEmail } from '../../utils/anomalyDetector';
import { provisionWebAccount, updateWebUserRole } from '../../services/adminWebAccountService';
import { AccountTable } from './AccountTable';
import { AdminWebProvisionField, EditRoleModal, ProvisionAccountModal } from './AccountModals';

interface AccountManagementProps {
  adminId: string;
  profiles: Profile[];
  onProfileUpdated: (updatedProfile: Profile) => void;
}

const ITEMS_PER_PAGE = 8;
const ROLE_FILTERS: Array<'all' | Profile['role']> = ['all', 'customer', 'owner', 'staff', 'admin'];

export function AccountManagement({ adminId, profiles, onProfileUpdated }: AccountManagementProps) {
  const [roleFilter, setRoleFilter] = useState<'all' | Profile['role']>('all');
  const [genderFilter, setGenderFilter] = useState<'all' | 'male' | 'female' | 'unspecified'>(
    'all'
  );
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended' | 'deactivated'>(
    'all'
  );
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | '7d' | '30d'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const [editRoleTarget, setEditRoleTarget] = useState<Profile | null>(null);
  const [selectedNewRole, setSelectedNewRole] = useState<Profile['role']>('customer');
  const [accessTarget, setAccessTarget] = useState<Profile | null>(null);

  const [showProvisionModal, setShowProvisionModal] = useState(false);
  const [provisionedProfiles, setProvisionedProfiles] = useState<Profile[]>([]);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newConfirmPassword, setNewConfirmPassword] = useState('');
  const [newRole, setNewRole] = useState<Profile['role']>('staff');
  const [hasAttemptedProvision, setHasAttemptedProvision] = useState(false);
  const [provisionFieldErrors, setProvisionFieldErrors] = useState<
    Partial<Record<AdminWebProvisionField, string>>
  >({});
  const [provisionServerError, setProvisionServerError] = useState<string | null>(null);

  const provisionLockRef = useRef(false);
  const fullNameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmPasswordRef = useRef<HTMLInputElement>(null);
  const provisionFieldRefs = {
    fullName: fullNameRef,
    email: emailRef,
    phone: phoneRef,
    password: passwordRef,
    confirmPassword: confirmPasswordRef
  };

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
    const nowMs = Date.now();
    const cutoffMs =
      dateFilter === 'today'
        ? new Date(new Date().setHours(0, 0, 0, 0)).getTime()
        : dateFilter === '7d'
          ? nowMs - 7 * 24 * 60 * 60 * 1000
          : dateFilter === '30d'
            ? nowMs - 30 * 24 * 60 * 60 * 1000
            : 0;

    return combinedProfiles.filter(p => {
      const matchesRole = roleFilter === 'all' || p.role === roleFilter;
      const matchesGender =
        roleFilter !== 'customer' ||
        genderFilter === 'all' ||
        classifyCustomerGender(p.gender) === genderFilter;
      const st = p.account_state ?? 'active';
      const matchesStatus = statusFilter === 'all' || st === statusFilter;
      const matchesDate =
        dateFilter === 'all' || (p.created_at ? Date.parse(p.created_at) >= cutoffMs : false);

      const email = getWebAccountEmail(p);
      const matchesSearch =
        !query ||
        (p.full_name && p.full_name.toLowerCase().includes(query)) ||
        email.toLowerCase().includes(query) ||
        (p.phone && p.phone.toLowerCase().includes(query)) ||
        (p.customer_code && p.customer_code.toLowerCase().includes(query));
      return matchesRole && matchesGender && matchesStatus && matchesDate && matchesSearch;
    });
  }, [combinedProfiles, roleFilter, genderFilter, statusFilter, dateFilter, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredProfiles.length / ITEMS_PER_PAGE));
  const paginatedProfiles = filteredProfiles.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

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
    if (provisionLockRef.current || loading) return;
    setHasAttemptedProvision(true);
    setProvisionServerError(null);

    const validation = validateAdminProvisionAccount({
      role: newRole,
      fullName: newName,
      email: newEmail,
      phone: newPhone,
      password: newPassword,
      confirmPassword: newConfirmPassword
    });
    setProvisionFieldErrors(validation.errors as Partial<Record<AdminWebProvisionField, string>>);
    if (!validation.valid) {
      const first = validation.firstErrorField as AdminWebProvisionField | null;
      if (first && first !== 'role') {
        const el = provisionFieldRefs[first]?.current;
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus();
        }
      }
      return;
    }

    provisionLockRef.current = true;
    setLoading(true);
    setFeedbackMessage(null);

    try {
      const normalizedPhone = newPhone.trim() ? normalizeIndianMobile(newPhone) : null;
      const created = await provisionWebAccount({
        adminId,
        role: newRole,
        name: newName.trim(),
        email: newEmail.trim(),
        phone: normalizedPhone,
        password: newPassword
      });

      setProvisionedProfiles(prev => [created, ...prev]);
      onProfileUpdated(created);

      setFeedbackMessage({
        type: 'success',
        text: `Successfully provisioned ${newRole.toUpperCase()} account for ${newName.trim()} (${newEmail.trim()}).`
      });
      setShowProvisionModal(false);
      setNewName('');
      setNewEmail('');
      setNewPhone('');
      setNewPassword('');
      setNewConfirmPassword('');
      setHasAttemptedProvision(false);
      setProvisionFieldErrors({});
      setProvisionServerError(null);
    } catch (err: unknown) {
      setProvisionServerError(mapSupabaseAuthError(err, { context: 'provision' }));
    } finally {
      provisionLockRef.current = false;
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
            Manage customers, salon owners, barbers, and administrators across Trimmly
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setProvisionFieldErrors({});
            setProvisionServerError(null);
            setHasAttemptedProvision(false);
            setShowProvisionModal(true);
          }}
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
                  if (rf !== 'customer') setGenderFilter('all');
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

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {roleFilter === 'customer' ? (
            <select
              aria-label="Filter by customer gender"
              value={genderFilter}
              onChange={e => {
                setGenderFilter(e.target.value as 'all' | 'male' | 'female' | 'unspecified');
                setCurrentPage(1);
              }}
              style={{ padding: '6px 10px', borderRadius: 6, fontSize: 12.5 }}
            >
              <option value="all">Gender: All</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="unspecified">Unspecified</option>
            </select>
          ) : null}

          <select
            aria-label="Filter by account status"
            value={statusFilter}
            onChange={e => {
              setStatusFilter(e.target.value as 'all' | 'active' | 'suspended' | 'deactivated');
              setCurrentPage(1);
            }}
            style={{ padding: '6px 10px', borderRadius: 6, fontSize: 12.5 }}
          >
            <option value="all">Status: All</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="deactivated">Deactivated</option>
          </select>

          <select
            aria-label="Filter by registration date"
            value={dateFilter}
            onChange={e => {
              setDateFilter(e.target.value as 'all' | 'today' | '7d' | '30d');
              setCurrentPage(1);
            }}
            style={{ padding: '6px 10px', borderRadius: 6, fontSize: 12.5 }}
          >
            <option value="all">Date: All Time</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>

          {roleFilter !== 'all' ||
          genderFilter !== 'all' ||
          statusFilter !== 'all' ||
          dateFilter !== 'all' ||
          searchTerm ? (
            <button
              type="button"
              className="btn btn-outline"
              style={{ fontSize: 12, padding: '6px 10px' }}
              onClick={() => {
                setRoleFilter('all');
                setGenderFilter('all');
                setStatusFilter('all');
                setDateFilter('all');
                setSearchTerm('');
                setCurrentPage(1);
              }}
            >
              Reset
            </button>
          ) : null}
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
        currentPage={currentPage}
        totalPages={totalPages}
        totalFiltered={filteredProfiles.length}
        onPageChange={setCurrentPage}
        onSelectEditRole={profile => {
          setEditRoleTarget(profile);
          setSelectedNewRole(profile.role);
        }}
        onSelectAccess={profile => setAccessTarget(profile)}
      />

      {accessTarget && (
        <AccountAccess
          key={accessTarget.id}
          target={accessTarget}
          onUpdate={onProfileUpdated}
          onClose={() => setAccessTarget(null)}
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
          confirmPassword={newConfirmPassword}
          loading={loading}
          fieldErrors={provisionFieldErrors}
          serverError={provisionServerError}
          fieldRefs={provisionFieldRefs}
          onRoleChange={setNewRole}
          onNameChange={val => {
            setNewName(val);
            if (hasAttemptedProvision || provisionFieldErrors.fullName) {
              const err = validateFullName(val);
              setProvisionFieldErrors(prev => {
                const next = { ...prev };
                if (err) next.fullName = err;
                else delete next.fullName;
                return next;
              });
            }
          }}
          onEmailChange={val => {
            setNewEmail(val);
            if (hasAttemptedProvision || provisionFieldErrors.email) {
              const err = validateEmail(val);
              setProvisionFieldErrors(prev => {
                const next = { ...prev };
                if (err) next.email = err;
                else delete next.email;
                return next;
              });
            }
          }}
          onPhoneChange={val => {
            setNewPhone(val);
            if (hasAttemptedProvision || provisionFieldErrors.phone) {
              const err = validateMobileNumber(val, { required: false });
              setProvisionFieldErrors(prev => {
                const next = { ...prev };
                if (err) next.phone = err;
                else delete next.phone;
                return next;
              });
            }
          }}
          onPasswordChange={val => {
            setNewPassword(val);
            if (hasAttemptedProvision || provisionFieldErrors.password) {
              const err = validatePassword(val);
              setProvisionFieldErrors(prev => {
                const next = { ...prev };
                if (err) next.password = err;
                else delete next.password;
                return next;
              });
            }
            if (hasAttemptedProvision || provisionFieldErrors.confirmPassword) {
              const err = validateConfirmPassword(val, newConfirmPassword);
              setProvisionFieldErrors(prev => {
                const next = { ...prev };
                if (err) next.confirmPassword = err;
                else delete next.confirmPassword;
                return next;
              });
            }
          }}
          onConfirmPasswordChange={val => {
            setNewConfirmPassword(val);
            if (hasAttemptedProvision || provisionFieldErrors.confirmPassword) {
              const err = validateConfirmPassword(newPassword, val);
              setProvisionFieldErrors(prev => {
                const next = { ...prev };
                if (err) next.confirmPassword = err;
                else delete next.confirmPassword;
                return next;
              });
            }
          }}
          onClose={() => {
            setShowProvisionModal(false);
            setProvisionFieldErrors({});
            setProvisionServerError(null);
            setHasAttemptedProvision(false);
          }}
          onSubmit={e => void handleProvisionAccount(e)}
        />
      )}
    </div>
  );
}
