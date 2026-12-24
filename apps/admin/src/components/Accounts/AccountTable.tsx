import { accessLabel } from '../../../governance';
import React from 'react';
import { classifyCustomerGender, type Profile } from '@quickcut/shared';
import { getWebAccountEmail } from '../../utils/anomalyDetector';

interface AccountTableProps {
  profiles: Profile[];
  adminId: string;
  currentPage: number;
  totalPages: number;
  totalFiltered: number;
  onPageChange: (page: number) => void;
  onSelectEditRole: (profile: Profile) => void;
  onSelectAccess: (profile: Profile) => void;
}

export function AccountTable({
  profiles,
  adminId,
  currentPage,
  totalPages,
  totalFiltered,
  onPageChange,
  onSelectEditRole,
  onSelectAccess
}: AccountTableProps) {
  return (
    <div className="admin-card" style={{ padding: 0, overflow: 'hidden' }}>
      <div className="table-responsive">
        <table className="record-table">
          <thead>
            <tr>
              <th>Account Holder</th>
              <th>Email / Contact</th>
              <th>Platform Role</th>
              <th>Status</th>
              <th>Registered</th>
              <th style={{ textAlign: 'right' }}>Governance Actions</th>
            </tr>
          </thead>
          <tbody>
            {profiles.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}
                >
                  No accounts matching your search or filter criteria.
                </td>
              </tr>
            ) : (
              profiles.map(profile => {
                const isSelf = profile.id === adminId;
                const email = getWebAccountEmail(profile);

                return (
                  <tr key={profile.id}>
                    <td data-label="Account Holder">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: '50%',
                            background: 'var(--bg-subtle)',
                            border: '1px solid var(--border-color)',
                            color: 'var(--accent-gold-text)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 700,
                            fontSize: 13
                          }}
                        >
                          {(profile.full_name || 'U').charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div
                            style={{
                              fontWeight: 700,
                              fontSize: 13.5,
                              color: 'var(--text-primary)'
                            }}
                          >
                            {profile.full_name || 'Unnamed Account'}
                            {isSelf && (
                              <span
                                style={{
                                  marginLeft: 6,
                                  fontSize: 10.5,
                                  padding: '1px 6px',
                                  borderRadius: 4,
                                  background: 'var(--accent-gold-light)',
                                  color: 'var(--accent-gold-text)',
                                  fontWeight: 700
                                }}
                              >
                                YOU
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {profile.role === 'customer'
                              ? `Gender: ${
                                  classifyCustomerGender(profile.gender) === 'male'
                                    ? 'Male'
                                    : classifyCustomerGender(profile.gender) === 'female'
                                      ? 'Female'
                                      : 'Unspecified'
                                } · ${profile.customer_code || profile.id.slice(0, 8)}`
                              : `ID: ${profile.id}`}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td data-label="Email / Contact">
                      <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>{email}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {profile.phone || 'No phone registered'}
                      </div>
                    </td>
                    <td data-label="Platform Role">
                      <span className={`badge badge-${profile.role}`}>{profile.role}</span>
                    </td>
                    <td data-label="Status">{accessLabel(profile)}</td>
                    <td
                      data-label="Registered"
                      style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}
                    >
                      {new Date(profile.created_at).toLocaleDateString()}
                    </td>
                    <td data-label="Governance Actions" style={{ textAlign: 'right' }}>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                        <button
                          type="button"
                          onClick={() => onSelectEditRole(profile)}
                          style={{
                            padding: '6px 12px',
                            borderRadius: 6,
                            fontSize: 12,
                            fontWeight: 600,
                            background: 'var(--bg-subtle)',
                            border: '1px solid var(--border-color)',
                            color: 'var(--text-primary)'
                          }}
                        >
                          Edit Role
                        </button>
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => onSelectAccess(profile)}
                          title={
                            isSelf
                              ? 'Self-management is disabled'
                              : 'Preview account and manage access'
                          }
                          style={{
                            padding: '6px 12px',
                            borderRadius: 6,
                            fontSize: 12,
                            fontWeight: 600,
                            background: 'var(--accent-rose-bg)',
                            border: '1px solid var(--accent-rose-border)',
                            color: 'var(--accent-rose-text)',
                            opacity: isSelf ? 0.45 : 1
                          }}
                        >
                          Access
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

      {totalFiltered > 0 && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '14px 20px',
            borderTop: '1px solid var(--border-color)',
            background: 'var(--bg-page)',
            fontSize: 13,
            color: 'var(--text-secondary)'
          }}
        >
          <span>
            Showing page <strong>{currentPage}</strong> of <strong>{totalPages}</strong> (
            {totalFiltered} accounts)
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => onPageChange(currentPage - 1)}
              style={{
                padding: '6px 12px',
                borderRadius: 6,
                background: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                fontSize: 12.5,
                fontWeight: 600,
                color: 'var(--text-primary)'
              }}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => onPageChange(currentPage + 1)}
              style={{
                padding: '6px 12px',
                borderRadius: 6,
                background: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                fontSize: 12.5,
                fontWeight: 600,
                color: 'var(--text-primary)'
              }}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
