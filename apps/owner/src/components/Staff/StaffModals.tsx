import React, { RefObject } from 'react';
import { translate } from '@quickcut/shared';
import { THEME } from '../../theme';
import { IssuedStaffCredentials, StaffRoleOption } from '../../utils/ownerStats';
import { getWebInputErrorStyle, WebFieldError, WebValidationSummary } from '../WebValidationUI';
import { IconAlertCircle, IconCheckCircle, IconClose } from '../../components/Icons';

export type OwnerWebStaffField = 'fullName' | 'email' | 'password' | 'phone';

interface ConfirmDeleteTarget {
  type: 'barber' | 'staff';
  id: string;
  name: string;
}

interface StaffModalsProps {
  confirmDeleteId: ConfirmDeleteTarget | null;
  onCancelDelete: () => void;
  onConfirmDeleteStaff: (staffId: string) => void;
  onConfirmDeleteBarber: (barberId: string) => void;
  createModalOpen: boolean;
  onCloseCreateModal: () => void;
  inviteName: string;
  onChangeInviteName: (value: string) => void;
  inviteEmail: string;
  onChangeInviteEmail: (value: string) => void;
  invitePassword: string;
  onChangeInvitePassword: (value: string) => void;
  invitePhone: string;
  onChangeInvitePhone: (value: string) => void;
  inviteRole: StaffRoleOption;
  onChangeInviteRole: (value: StaffRoleOption) => void;
  inviteErrors: Partial<Record<OwnerWebStaffField, string>>;
  inviteServerError?: string | null;
  inviteFieldRefs: Partial<Record<OwnerWebStaffField, RefObject<HTMLInputElement | null>>>;
  invitingStaff: boolean;
  onSubmitInvite: (e: React.FormEvent) => void;
  onAutofillDemo: () => void;
  issuedCredentials: IssuedStaffCredentials | null;
  onCloseIssuedCredentials: () => void;
}

export function StaffModals({
  confirmDeleteId,
  onCancelDelete,
  onConfirmDeleteStaff,
  onConfirmDeleteBarber,
  createModalOpen,
  onCloseCreateModal,
  inviteName,
  onChangeInviteName,
  inviteEmail,
  onChangeInviteEmail,
  invitePassword,
  onChangeInvitePassword,
  invitePhone,
  onChangeInvitePhone,
  inviteRole,
  onChangeInviteRole,
  inviteErrors,
  inviteServerError,
  inviteFieldRefs,
  invitingStaff,
  onSubmitInvite,
  onAutofillDemo,
  issuedCredentials,
  onCloseIssuedCredentials
}: StaffModalsProps) {
  return (
    <>
      {confirmDeleteId && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: 440 }}>
            <h3
              style={{ fontSize: 18, fontWeight: 700, color: THEME.colors.textPrimary, margin: 0 }}
            >
              {confirmDeleteId.type === 'staff' ? 'Leave Owner Shop?' : 'Leave Shop Station?'}
            </h3>
            <p
              style={{
                fontSize: 13,
                color: THEME.colors.textSecondary,
                margin: '8px 0 20px 0',
                lineHeight: 1.5
              }}
            >
              Remove <strong>&quot;{confirmDeleteId.name}&quot;</strong> from your shop? Their
              QuickCut staff account will not be deleted — they will leave this shop and can join
              another shop anytime.
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                onClick={onCancelDelete}
                style={{
                  backgroundColor: THEME.colors.card,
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
                    onConfirmDeleteStaff(confirmDeleteId.id);
                  } else {
                    onConfirmDeleteBarber(confirmDeleteId.id);
                  }
                }}
                style={{
                  backgroundColor: THEME.colors.status.error,
                  color: THEME.colors.textInverse,
                  padding: '8px 18px',
                  borderRadius: THEME.radii.md,
                  fontSize: 13,
                  fontWeight: 700
                }}
              >
                Leave Shop
              </button>
            </div>
          </div>
        </div>
      )}

      {createModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: 500 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                marginBottom: 16
              }}
            >
              <div>
                <h3
                  style={{
                    fontSize: 18,
                    fontWeight: 700,
                    color: THEME.colors.textPrimary,
                    margin: 0
                  }}
                >
                  Generate Staff Login Account
                </h3>
                <p style={{ fontSize: 13, color: THEME.colors.textSecondary, margin: '4px 0 0 0' }}>
                  Create secure login credentials so your staff can log directly into the QuickCut
                  Staff App.
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseCreateModal}
                style={{
                  background: 'none',
                  color: THEME.colors.textMuted,
                  padding: 4,
                  display: 'flex'
                }}
              >
                <IconClose size={20} />
              </button>
            </div>

            {inviteServerError && (
              <div
                style={{
                  backgroundColor: THEME.colors.status.errorBg,
                  border: `1px solid ${THEME.colors.status.errorBorder}`,
                  color: THEME.colors.status.error,
                  padding: '10px 12px',
                  borderRadius: THEME.radii.md,
                  fontSize: 12.5,
                  marginBottom: 14,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8
                }}
              >
                <IconAlertCircle size={16} color={THEME.colors.status.error} />
                <span>{inviteServerError}</span>
              </div>
            )}

            <form
              noValidate
              onSubmit={onSubmitInvite}
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                  Staff Barber Full Name *
                </label>
                <input
                  ref={inviteFieldRefs.fullName}
                  type="text"
                  placeholder="e.g. Marcus Vance"
                  value={inviteName}
                  onChange={e => onChangeInviteName(e.target.value)}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    ...getWebInputErrorStyle(Boolean(inviteErrors.fullName))
                  }}
                />
                <WebFieldError message={inviteErrors.fullName} />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                  Staff Login Email *
                </label>
                <input
                  ref={inviteFieldRefs.email}
                  type="email"
                  placeholder="marcus.barber@quickcut.com"
                  value={inviteEmail}
                  onChange={e => onChangeInviteEmail(e.target.value)}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    ...getWebInputErrorStyle(Boolean(inviteErrors.email))
                  }}
                />
                <WebFieldError message={inviteErrors.email} />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                  Initial Password *
                </label>
                <input
                  ref={inviteFieldRefs.password}
                  type="text"
                  placeholder="Minimum 6 characters"
                  value={invitePassword}
                  onChange={e => onChangeInvitePassword(e.target.value)}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    ...getWebInputErrorStyle(Boolean(inviteErrors.password))
                  }}
                />
                {!inviteErrors.password && (
                  <div style={{ fontSize: 11.5, color: THEME.colors.textMuted, marginTop: 4 }}>
                    {translate('validation.password_policy', 'en')}
                  </div>
                )}
                <WebFieldError message={inviteErrors.password} />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                  Phone Number (Optional)
                </label>
                <input
                  ref={inviteFieldRefs.phone}
                  type="tel"
                  placeholder="+91 98888 12345"
                  value={invitePhone}
                  onChange={e => onChangeInvitePhone(e.target.value)}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    ...getWebInputErrorStyle(Boolean(inviteErrors.phone))
                  }}
                />
                <WebFieldError message={inviteErrors.phone} />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                  Role / Position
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

              <WebValidationSummary
                errorCount={Object.values(inviteErrors).filter(Boolean).length}
              />

              <div style={{ marginTop: 4 }}>
                <button
                  type="button"
                  onClick={onAutofillDemo}
                  style={{
                    backgroundColor: THEME.colors.bgSubtle,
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
                  onClick={onCloseCreateModal}
                  style={{
                    backgroundColor: THEME.colors.card,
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
                  {invitingStaff ? 'Creating Account...' : 'Create Staff Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
              <h3
                style={{
                  fontSize: 18,
                  fontWeight: 700,
                  color: THEME.colors.textPrimary,
                  margin: 0
                }}
              >
                Staff Account Created Successfully
              </h3>
              <p style={{ fontSize: 13, color: THEME.colors.textSecondary, margin: '4px 0 0 0' }}>
                Hand these login credentials to your staff member to access the QuickCut Staff App:
              </p>
            </div>

            <div
              style={{
                backgroundColor: THEME.colors.bgSubtle,
                borderRadius: THEME.radii.lg,
                padding: '16px',
                marginBottom: 20,
                border: `1px solid ${THEME.colors.border}`
              }}
            >
              <div style={{ marginBottom: 12 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: THEME.colors.textMuted }}>
                  STAFF NAME:
                </span>
                <p
                  style={{
                    fontSize: 14,
                    fontWeight: 700,
                    color: THEME.colors.textPrimary,
                    margin: '2px 0 0 0'
                  }}
                >
                  {issuedCredentials.name}
                </p>
              </div>
              <div style={{ marginBottom: 12 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: THEME.colors.textMuted }}>
                  LOGIN EMAIL:
                </span>
                <p
                  style={{
                    fontSize: 15,
                    fontWeight: 700,
                    color: THEME.colors.brandEspresso,
                    margin: '2px 0 0 0'
                  }}
                >
                  {issuedCredentials.email}
                </p>
              </div>
              <div style={{ marginBottom: 12 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: THEME.colors.textMuted }}>
                  PASSWORD:
                </span>
                <p
                  style={{
                    fontSize: 15,
                    fontWeight: 700,
                    color: THEME.colors.brandEspresso,
                    margin: '2px 0 0 0'
                  }}
                >
                  {issuedCredentials.password}
                </p>
              </div>
              <div>
                <span style={{ fontSize: 11, fontWeight: 700, color: THEME.colors.textMuted }}>
                  ROLE:
                </span>
                <p
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: THEME.colors.brandGoldHover,
                    margin: '2px 0 0 0'
                  }}
                >
                  {issuedCredentials.role.toUpperCase()}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={onCloseIssuedCredentials}
                style={{
                  backgroundColor: THEME.colors.brandEspresso,
                  color: THEME.colors.textInverse,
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
    </>
  );
}
