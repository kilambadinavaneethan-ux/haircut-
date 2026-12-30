import React from 'react';
import { KeyboardAvoidingView, Modal, Platform } from 'react-native';
import { Profile } from '@quickcut/shared';
import { AppText, Input, Button, Screen, SectionCard, trimlyAlert } from '@quickcut/ui';
import { useAccountAccess, actions, ADMIN_SCOPES, type AdminScope } from '../../../../governance';
export function AccountAccess({
  target,
  onClose,
  onUpdate
}: {
  target: Profile;
  onClose: () => void;
  onUpdate: () => void;
}) {
  const a = useAccountAccess(target.id, onUpdate);
  return (
    <Modal
      visible
      onRequestClose={() => {
        if (!a.busy) onClose();
      }}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Screen scroll>
          <SectionCard title={target.full_name || 'Account access'}>
            <AppText selectable>{target.id}</AppText>
            <AppText>{a.description}</AppText>
            {a.preview && (
              <>
                <AppText>
                  {a.notice} Restricting access signs the user out and preserves all business
                  records.
                </AppText>
                <Input
                  label="Audit reason"
                  maxLength={300}
                  value={a.reason}
                  onChangeText={a.setReason}
                />
                {a.options.map(state => (
                  <Button
                    key={state}
                    variant="outline"
                    label={actions[state]}
                    disabled={a.busy}
                    onPress={() =>
                      trimlyAlert(
                        actions[state] + '?',
                        state === 'active'
                          ? 'The user can sign in again.'
                          : 'Access will stop immediately. ' + a.notice,
                        [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Confirm', onPress: () => void a.change(state) }
                        ]
                      )
                    }
                  />
                ))}
                {target.role === 'admin' && (
                  <>
                    <AppText weight="700">Administrative Role Scope</AppText>
                    {ADMIN_SCOPES.map(sc => (
                      <Button
                        key={sc.key}
                        variant={
                          (a.activeScope || target.admin_scope) === sc.key ? 'accent' : 'outline'
                        }
                        label={sc.label}
                        disabled={a.busy}
                        onPress={() => void a.setAdminScope(sc.key as AdminScope)}
                      />
                    ))}
                  </>
                )}
                {a.preview.shops.length > 0 && (
                  <>
                    <Input label="New owner ID" value={a.owner} onChangeText={a.setOwner} />
                    {a.preview.shops.map(s => (
                      <Button
                        key={s.id}
                        variant="outline"
                        label={'Transfer ' + s.name}
                        disabled={a.busy || !a.owner.trim()}
                        onPress={() =>
                          trimlyAlert(
                            'Transfer ownership?',
                            s.name + ' will belong to ' + a.owner,
                            [
                              { text: 'Cancel', style: 'cancel' },
                              { text: 'Transfer', onPress: () => void a.transfer(s.id) }
                            ]
                          )
                        }
                      />
                    ))}
                  </>
                )}
              </>
            )}
            <AppText>{a.message}</AppText>
            <Button disabled={a.busy} label="Close" onPress={onClose} />
          </SectionCard>
        </Screen>
      </KeyboardAvoidingView>
    </Modal>
  );
}
