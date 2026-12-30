import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyAdminSession } from './src/services/adminVerification';

function client(enrolled: boolean, alreadyVerified = false, upgrade = true) {
  let verified = alreadyVerified;
  return {
    getUser: async () => ({
      data: {
        user: {
          id: 'fixture',
          factors: enrolled
            ? [{ id: 'fixture-factor', status: 'verified', factor_type: 'totp' }]
            : []
        }
      }
    }),
    mfa: {
      getAuthenticatorAssuranceLevel: async () => ({
        data: {
          currentLevel: verified ? 'aal2' : 'aal1',
          nextLevel: enrolled ? 'aal2' : 'aal1'
        }
      }),
      challengeAndVerify: async ({ factorId, code }: { factorId: string; code: string }) => {
        assert.equal(factorId, 'fixture-factor');
        if (code !== '123456') return { error: new Error('fixture rejection') };
        verified = upgrade;
        return { error: null };
      }
    }
  } as unknown as Parameters<typeof verifyAdminSession>[0];
}

test('only unenrolled staging users can continue at aal1', async () => {
  await verifyAdminSession(client(false), 'fixture', false);
  await assert.rejects(verifyAdminSession(client(false), 'fixture', true));
  await assert.rejects(verifyAdminSession(client(false), 'fixture', false, '123456'));
});
test('enrolled admins need a valid code and confirmed aal2', async () => {
  for (const code of ['', '00000', '654321']) {
    await assert.rejects(verifyAdminSession(client(true), 'fixture', false, code));
  }
  await assert.rejects(verifyAdminSession(client(true, false, false), 'fixture', true, '123456'));
  await verifyAdminSession(client(true), 'fixture', true, '123456');
});
test('restore checks identity and assurance', async () => {
  await assert.rejects(verifyAdminSession(client(true, true), 'other', true));
  await assert.rejects(verifyAdminSession(client(true), 'fixture', true));
  await verifyAdminSession(client(true, true), 'fixture', true);
});
