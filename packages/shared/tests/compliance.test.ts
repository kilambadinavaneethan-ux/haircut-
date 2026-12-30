import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  ADMIN_SUBROLES,
  ASSET_LICENSE_INVENTORY,
  buildConsentRecord,
  COMPLIANCE_CHECKLIST_ITEMS,
  COMPLIANCE_DEFAULT_DOCUMENTS,
  COMPLIANCE_STORAGE_CONSENT_VERSION,
  computeGrievanceSla,
  COOKIE_STORAGE_INVENTORY,
  formatCustomerDataExport,
  hasAdminPermission,
  hasValidCookieConsent,
  redactSensitiveLogData,
  THIRD_PARTY_DATA_PROCESSORS,
  TRIMLY_LEGAL_BUSINESS_DETAILS,
  validateLegalDocumentDraft
} from '../src/index';

const ROOT = path.resolve(__dirname, '../../..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Legal documents cover all 5 types in EN/TA and NEVER auto-publish', () => {
  const types = new Set(COMPLIANCE_DEFAULT_DOCUMENTS.map(d => d.docType));
  assert.deepEqual(
    [...types].sort(),
    [
      'cancellation_refund_policy',
      'cookie_policy',
      'privacy_policy',
      'terms_conditions',
      'wallet_policy'
    ].sort()
  );

  for (const doc of COMPLIANCE_DEFAULT_DOCUMENTS) {
    assert.equal(doc.status, 'draft', `${doc.docType} must default to draft`);
    assert.equal(doc.isLegalReviewed, false, `${doc.docType} must not claim legal review`);
    assert.equal(doc.effectiveAt, null, `${doc.docType} must not auto-set effective date`);
    assert.ok(doc.titleEn.length > 5 && doc.titleTa.length > 3);
    assert.ok(doc.sections.length >= 2);
    for (const s of doc.sections) {
      assert.ok(s.headingEn.length > 3 && s.headingTa.length > 2);
      assert.ok(s.bodyEn.length > 30 && s.bodyTa.length > 20);
    }
  }
});

test('Business details use explicit placeholders (no invented CIN/GST/address)', () => {
  assert.equal(TRIMLY_LEGAL_BUSINESS_DETAILS.configured, false);
  assert.match(TRIMLY_LEGAL_BUSINESS_DETAILS.legalEntityName, /To be configured/);
  assert.match(TRIMLY_LEGAL_BUSINESS_DETAILS.grievanceOfficerName, /To be configured/);
  assert.match(TRIMLY_LEGAL_BUSINESS_DETAILS.registrationDetails, /To be configured/);
});

test('Consent records enforce version, timestamp, and easy withdrawal', () => {
  const granted = buildConsentRecord({
    docType: 'privacy_policy',
    docVersion: '1.0.0',
    purpose: 'marketing_email',
    granted: true,
    sourceApp: 'customer',
    nowIso: '2026-12-27T10:00:00.000Z'
  });
  assert.equal(granted.granted, true);
  assert.equal(granted.withdrawn_at, null);
  assert.equal(granted.doc_version, '1.0.0');

  const withdrawn = buildConsentRecord({
    docType: 'privacy_policy',
    docVersion: '1.0.0',
    purpose: 'marketing_email',
    granted: false,
    sourceApp: 'customer',
    nowIso: '2026-12-27T11:00:00.000Z'
  });
  assert.equal(withdrawn.granted, false);
  assert.equal(withdrawn.withdrawn_at, '2026-12-27T11:00:00.000Z');

  assert.throws(() =>
    buildConsentRecord({
      docType: 'privacy_policy',
      docVersion: '  ',
      purpose: 'terms_privacy',
      granted: true,
      sourceApp: 'customer'
    })
  );
});

test('Sensitive log redaction strips PII, keys, secrets, and GPS coordinates', () => {
  const redacted = redactSensitiveLogData({
    user: 'guest',
    email: 'test@example.com',
    phone: '+91 9876543210',
    password: 'SecretPassword123!',
    razorpay_signature: 'sig_abc',
    latitude: 11.341,
    longitude: 77.717,
    message: 'Call 9876543210 or mail user@domain.in key rzp_test_123456'
  });
  assert.equal(redacted.email, '[REDACTED]');
  assert.equal(redacted.phone, '[REDACTED]');
  assert.equal(redacted.password, '[REDACTED]');
  assert.equal(redacted.razorpay_signature, '[REDACTED]');
  assert.equal(redacted.latitude, '[REDACTED]');
  assert.equal(redacted.longitude, '[REDACTED]');
  assert.match(String(redacted.message), /\[REDACTED_PHONE\]/);
  assert.match(String(redacted.message), /\[REDACTED_EMAIL\]/);
  assert.match(String(redacted.message), /\[REDACTED_KEY\]/);
});

test('Grievance SLA enforces 48h acknowledgment and 30-day resolution (India E-Commerce Rules)', () => {
  const sla = computeGrievanceSla('2026-12-01T00:00:00.000Z');
  assert.equal(sla.ackHoursLimit, 48);
  assert.equal(sla.resolutionDaysLimit, 30);
  assert.equal(sla.ackDueAt, '2026-12-03T00:00:00.000Z');
  assert.equal(sla.resolutionDueAt, '2026-12-31T00:00:00.000Z');
});

test('Web storage consent validates version and rejects stale/corrupt values', () => {
  assert.equal(hasValidCookieConsent(null), null);
  assert.equal(hasValidCookieConsent('not-json'), null);
  assert.equal(
    hasValidCookieConsent(
      JSON.stringify({
        version: 'old',
        necessary: true,
        optionalDiagnostics: false,
        decidedAt: '2026-12-27T00:00:00.000Z'
      })
    ),
    null
  );
  const valid = hasValidCookieConsent(
    JSON.stringify({
      version: COMPLIANCE_STORAGE_CONSENT_VERSION,
      necessary: true,
      optionalDiagnostics: false,
      decidedAt: '2026-12-27T00:00:00.000Z'
    })
  );
  assert.ok(valid);
  assert.equal(valid.optionalDiagnostics, false);
});

test('Legal draft validation and customer data export payload safety', () => {
  assert.equal(
    validateLegalDocumentDraft({
      version: 'bad',
      titleEn: 'A',
      titleTa: '',
      bodyEn: 'short',
      bodyTa: 'short'
    }).valid,
    false
  );
  assert.equal(
    validateLegalDocumentDraft({
      version: '1.0.0',
      titleEn: 'Privacy Policy',
      titleTa: 'தனியுரிமைக் கொள்கை',
      bodyEn: 'This is a valid policy document body exceeding thirty characters cleanly.',
      bodyTa: 'இது இருபது எழுத்துகளுக்கு மேல் உள்ள சரியான கொள்கை.'
    }).valid,
    true
  );

  const exported = formatCustomerDataExport({
    profile: { id: 'u1', full_name: 'Karthik', password_hash: 'secret', access_token: 'tok' },
    consents: [],
    bookings: [],
    reviews: [],
    walletSummary: { cash_paise: 0 },
    privacyRequests: []
  });
  assert.equal(exported.format, 'trimly-customer-data-export-v1');
  assert.equal(exported.profile?.password_hash, undefined);
  assert.equal(exported.profile?.access_token, undefined);
  assert.equal(exported.profile?.full_name, 'Karthik');
});

test('Compliance RBAC locks legal.publish and legal.manage strictly to super_admin', () => {
  for (const role of ADMIN_SUBROLES) {
    assert.equal(hasAdminPermission(role, 'legal.view'), true);
    if (role === 'super_admin') {
      assert.equal(hasAdminPermission(role, 'legal.publish'), true);
      assert.equal(hasAdminPermission(role, 'legal.manage'), true);
    } else {
      assert.equal(hasAdminPermission(role, 'legal.publish'), false, `${role} must not publish`);
      assert.equal(
        hasAdminPermission(role, 'legal.manage'),
        false,
        `${role} must not manage drafts`
      );
    }
  }
  assert.equal(hasAdminPermission('support_admin', 'grievances.manage'), true);
  assert.equal(hasAdminPermission('finance_admin', 'grievances.manage'), true);
  assert.equal(hasAdminPermission('account_admin', 'privacy.manage'), true);
  assert.equal(hasAdminPermission('read_only_analyst', 'grievances.manage'), false);
});

test('Compliance checklist, third-party processors, storage & asset inventories are complete', () => {
  assert.equal(COMPLIANCE_CHECKLIST_ITEMS.length, 20);
  assert.ok(THIRD_PARTY_DATA_PROCESSORS.some(p => /Supabase/i.test(p.name)));
  assert.ok(THIRD_PARTY_DATA_PROCESSORS.some(p => /Razorpay/i.test(p.name)));
  assert.ok(COOKIE_STORAGE_INVENTORY.every(c => c.technology !== 'cookie'));
  assert.ok(ASSET_LICENSE_INVENTORY.some(a => /Scissors Logo/i.test(a.asset)));
});

test('SQL migration 20261227000005 enforces RLS, fail-closed flags, and zero auto-publishing', () => {
  const sql = read('supabase/migrations/20261227000005_legal_privacy_compliance_system.sql');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.legal_documents/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.user_policy_acceptances/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.privacy_requests/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.legal_business_settings/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.compliance_checklist_items/);
  assert.match(sql, /idx_review_reports_review_created/);
  assert.match(sql, /uq_review_report_once/);
  assert.match(sql, /wallet_refund_policy_approved BOOLEAN NOT NULL DEFAULT false/);
  assert.match(sql, /ppi_legal_review_completed BOOLEAN NOT NULL DEFAULT false/);
  assert.match(sql, /is_legal_reviewed IS NOT TRUE/);
  assert.match(sql, /SET search_path = public, pg_temp/);
  assert.match(sql, /report_shop_review_v2/);
  assert.doesNotMatch(sql, /INSERT INTO public\.legal_documents.*published/i);
  assert.doesNotMatch(sql, /FROM public\.admin_users/i);
});
