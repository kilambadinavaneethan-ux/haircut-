import React from 'react';
import { Profile } from '@quickcut/shared';
import { actions, ADMIN_SCOPES, type AdminScope, useAccountAccess } from '../../../governance';
import { showTrimlyWebConfirm } from '../../utils/webDialog';
export function AccountAccess({
  target,
  onClose,
  onUpdate
}: {
  target: Profile;
  onClose: () => void;
  onUpdate: (profile: Profile) => void;
}) {
  const a = useAccountAccess(target.id, state => {
    const updated = { ...target, account_state: state };
    onUpdate(updated);
    onClose();
  });
  return (
    <div className="modal-overlay">
      <div
        className="modal-content"
        style={{ display: 'grid', gap: 16, maxHeight: '85vh', overflowY: 'auto' }}
      >
        <h3>{target.full_name} · Access</h3>
        <p>{a.description}</p>
        {a.preview && (
          <>
            <p>
              {a.notice} Restricting access signs the user out and preserves all business records.
            </p>
            <label>
              Audit reason
              <input value={a.reason} onChange={e => a.setReason(e.target.value)} maxLength={300} />
            </label>
            {a.options.map(state => (
              <button
                key={state}
                type="button"
                style={{
                  background: 'var(--bg-subtle)',
                  color: 'var(--text-primary)',
                  padding: 12,
                  borderRadius: 8
                }}
                disabled={a.busy}
                onClick={() => {
                  void showTrimlyWebConfirm(
                    actions[state] + '?',
                    actions[state] +
                      ' for ' +
                      target.full_name +
                      '? ' +
                      (state === 'active'
                        ? 'A new sign-in will be required.'
                        : 'Access will stop immediately. ' + a.notice),
                    { confirmLabel: actions[state], destructive: state !== 'active' }
                  ).then(ok => {
                    if (ok) void a.change(state);
                  });
                }}
              >
                {actions[state]}
              </button>
            ))}
            {target.role === 'admin' && (
              <div style={{ display: 'grid', gap: 8 }}>
                <strong>Administrative Role Scope</strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {ADMIN_SCOPES.map(sc => (
                    <button
                      key={sc.key}
                      type="button"
                      disabled={a.busy}
                      onClick={() => {
                        void a.setAdminScope(sc.key as AdminScope);
                        onUpdate({ ...target, admin_scope: sc.key });
                      }}
                      style={{
                        padding: '6px 10px',
                        borderRadius: 6,
                        background:
                          (a.activeScope || target.admin_scope) === sc.key
                            ? 'var(--accent-gold-light)'
                            : 'var(--bg-subtle)',
                        border: '1px solid var(--border-color)',
                        color: 'var(--text-primary)',
                        fontSize: 12,
                        fontWeight: 600
                      }}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {a.preview.shops.length > 0 && (
              <>
                <label>
                  New owner ID
                  <input value={a.owner} onChange={e => a.setOwner(e.target.value)} />
                </label>
                {a.preview.shops.map(s => (
                  <button
                    key={s.id}
                    type="button"
                    disabled={a.busy || !a.owner.trim()}
                    onClick={() => {
                      void showTrimlyWebConfirm(
                        'Transfer Ownership?',
                        'Transfer ' +
                          s.name +
                          ' to ' +
                          a.owner +
                          '? The current owner will lose ownership.',
                        { confirmLabel: 'Transfer', destructive: true }
                      ).then(ok => {
                        if (ok) void a.transfer(s.id);
                      });
                    }}
                  >
                    Transfer {s.name}
                  </button>
                ))}
              </>
            )}
          </>
        )}
        <p role="status">{a.message}</p>
        <button disabled={a.busy} type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
