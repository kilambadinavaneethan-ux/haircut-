import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildSalonLogoStoragePath,
  extractSalonInitials,
  getApprovedSalonLogoUrl,
  SALON_LOGO_COLORS,
  SALON_LOGO_MAX_DIMENSION,
  SALON_LOGO_MAX_ORIGINAL_BYTES,
  SALON_LOGO_MAX_UPLOAD_BYTES,
  SALON_LOGO_RESOLUTION_SEQUENCE,
  translate,
  validateCompressedSalonLogo,
  validateOriginalLogoSelection
} from '../src';

const REPO_ROOT = path.resolve(__dirname, '../../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

test('extractSalonInitials handles English and Tamil salon names cleanly', () => {
  assert.equal(extractSalonInitials('Urban Fades Lounge'), 'UF');
  assert.equal(extractSalonInitials('Crown & Blade Barbershop'), 'CB');
  assert.equal(extractSalonInitials('Friends Salon'), 'FS');
  assert.equal(extractSalonInitials('Royal Salon'), 'RS');
  assert.equal(extractSalonInitials('Trimly'), 'TR');
  assert.equal(extractSalonInitials('டிரிம்லி சலூன்'), 'டச');
  assert.equal(extractSalonInitials(''), 'T');
  assert.equal(SALON_LOGO_COLORS.background, '#381B15');
  assert.equal(SALON_LOGO_COLORS.gold, '#C9A968');
});

test('validateOriginalLogoSelection rejects > 5 MB and unsupported formats', () => {
  assert.equal(
    validateOriginalLogoSelection({ fileSize: 2_000_000, mimeType: 'image/png' }).valid,
    true
  );
  const tooLarge = validateOriginalLogoSelection({
    fileSize: SALON_LOGO_MAX_ORIGINAL_BYTES + 1,
    mimeType: 'image/jpeg'
  });
  assert.equal(tooLarge.valid, false);

  const badMime = validateOriginalLogoSelection({
    fileSize: 100_000,
    mimeType: 'image/svg+xml'
  });
  assert.equal(badMime.valid, false);
});

test('validateCompressedSalonLogo enforces <= 10,000 bytes and <= 256x256', () => {
  assert.equal(SALON_LOGO_MAX_UPLOAD_BYTES, 10_000);
  assert.equal(SALON_LOGO_MAX_DIMENSION, 256);
  assert.deepEqual([...SALON_LOGO_RESOLUTION_SEQUENCE], [256, 224, 192, 160, 128, 96]);

  assert.equal(
    validateCompressedSalonLogo({
      sizeBytes: 6_420,
      width: 256,
      height: 256,
      mimeType: 'image/webp'
    }).valid,
    true
  );

  assert.equal(
    validateCompressedSalonLogo({
      sizeBytes: 10_001,
      width: 256,
      height: 256,
      mimeType: 'image/webp'
    }).valid,
    false
  );

  assert.equal(
    validateCompressedSalonLogo({
      sizeBytes: 5_000,
      width: 300,
      height: 300,
      mimeType: 'image/webp'
    }).valid,
    false
  );
});

test('getApprovedSalonLogoUrl hides pending/rejected logos and preserves approved logo during replacement', () => {
  assert.equal(
    getApprovedSalonLogoUrl({
      logo_url: 'https://signed.example/pending.webp',
      logo_path: null,
      logo_status: 'pending'
    }),
    null
  );

  assert.equal(
    getApprovedSalonLogoUrl({
      logo_url: 'https://signed.example/approved.webp',
      logo_path: 'shop-1/123.webp',
      logo_status: 'pending'
    }),
    'https://signed.example/approved.webp'
  );

  assert.equal(
    getApprovedSalonLogoUrl({
      logo_url: 'https://signed.example/rejected.webp',
      logo_path: null,
      logo_status: 'rejected'
    }),
    null
  );

  assert.equal(
    buildSalonLogoStoragePath('shop-1', 'webp', 1700000000000),
    'shop-1/1700000000000.webp'
  );
});

test('English & Tamil salon logo translations resolve cleanly', () => {
  assert.equal(translate('salon_logo.title', 'en'), 'Salon Logo');
  assert.equal(translate('salon_logo.title', 'ta'), 'சலூன் லோகோ');
  assert.equal(
    translate('salon_logo.submitted', 'en'),
    'Logo submitted successfully. Waiting for admin approval.'
  );
  assert.equal(
    translate('salon_logo.helper', 'en'),
    'Your logo will be automatically optimized to 10 KB.'
  );
});

test('Salon logo SQL migration, Edge Function, Owner, Customer, Staff & Admin contracts', () => {
  const sql = readRepoFile('supabase/migrations/20261217000001_salon_logo_management.sql');
  assert.ok(sql.includes("'salon-logos'"));
  assert.ok(sql.includes('file_size_limit = 10000'));
  assert.ok(sql.includes('fn_protect_shop_logo_fields'));
  assert.ok(sql.includes('owner_submit_salon_logo'));
  assert.ok(sql.includes('owner_remove_salon_logo'));
  assert.ok(sql.includes('admin_moderate_salon_logo'));

  const edge = readRepoFile('supabase/functions/salon-logo/index.ts');
  assert.ok(edge.includes('inspectImageHeader'));
  assert.ok(edge.includes('MAX_BYTES = 10_000'));
  assert.ok(edge.includes('upload_pending'));
  assert.ok(edge.includes('moderate'));

  const ownerSvc = readRepoFile('apps/owner/mobile/src/services/salonLogoService.ts');
  assert.ok(ownerSvc.includes('compressImageToSalonLogo'));
  assert.ok(ownerSvc.includes('SaveFormat.WEBP'));

  const staffHero = readRepoFile('apps/staff/src/screens/Home/HomeHeroCard.tsx');
  assert.ok(staffHero.includes('SalonLogo'));
  assert.equal(staffHero.includes('uploadOptimizedSalonLogo'), false);

  const adminShops = readRepoFile('apps/admin/mobile/src/screens/Shops/ShopsScreen.tsx');
  assert.ok(adminShops.includes('LogoApprovalsModal'));
});
