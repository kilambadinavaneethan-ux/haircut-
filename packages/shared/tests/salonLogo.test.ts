import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildSalonCoverStoragePath,
  buildSalonLogoStoragePath,
  extractSalonInitials,
  getApprovedSalonCoverUrl,
  getApprovedSalonLogoUrl,
  resolveSalonMediaDisplay,
  SALON_COMBINED_MAX_ACTIVE_BYTES,
  SALON_COVER_MAX_HEIGHT,
  SALON_COVER_MAX_ORIGINAL_BYTES,
  SALON_COVER_MAX_UPLOAD_BYTES,
  SALON_COVER_MAX_WIDTH,
  SALON_LOGO_COLORS,
  SALON_LOGO_MAX_DIMENSION,
  SALON_LOGO_MAX_ORIGINAL_BYTES,
  SALON_LOGO_MAX_UPLOAD_BYTES,
  SALON_LOGO_RESOLUTION_SEQUENCE,
  translate,
  validateCompressedSalonCover,
  validateCompressedSalonLogo,
  validateOriginalLogoSelection,
  validateOriginalSalonImageSelection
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
  assert.ok(edge.includes('maxBytes: 10_000'));
  assert.ok(edge.includes('maxBytes: 50_000'));
  assert.ok(edge.includes('upload_pending'));
  assert.ok(edge.includes('moderate'));

  const ownerSvc = readRepoFile('apps/owner/mobile/src/services/salonLogoService.ts');
  assert.ok(ownerSvc.includes('compressImageToSalonLogo'));
  assert.ok(ownerSvc.includes('compressImageToSalonCover'));
  assert.ok(ownerSvc.includes('SaveFormat.WEBP'));

  const staffHero = readRepoFile('apps/staff/src/screens/Home/HomeHeroCard.tsx');
  assert.ok(staffHero.includes('SalonLogo'));
  assert.equal(staffHero.includes('uploadOptimizedSalonLogo'), false);

  const adminShops = readRepoFile('apps/admin/mobile/src/screens/Shops/ShopsScreen.tsx');
  assert.ok(adminShops.includes('LogoApprovalsModal'));
});

test('Shop cover photo validation enforces 15 MB original, <= 50,000 bytes compressed, <= 960x540, and 60 KB combined cap', () => {
  assert.equal(SALON_LOGO_MAX_ORIGINAL_BYTES, 10 * 1024 * 1024);
  assert.equal(SALON_COVER_MAX_ORIGINAL_BYTES, 15 * 1024 * 1024);
  assert.equal(SALON_COVER_MAX_UPLOAD_BYTES, 50_000);
  assert.equal(SALON_COVER_MAX_WIDTH, 960);
  assert.equal(SALON_COVER_MAX_HEIGHT, 540);
  assert.equal(SALON_COMBINED_MAX_ACTIVE_BYTES, 60_000);

  assert.equal(
    validateOriginalSalonImageSelection({
      imageType: 'cover',
      fileSize: 12 * 1024 * 1024,
      mimeType: 'image/heic'
    }).valid,
    true
  );
  assert.equal(
    validateOriginalSalonImageSelection({
      imageType: 'cover',
      fileSize: SALON_COVER_MAX_ORIGINAL_BYTES + 1,
      mimeType: 'image/jpeg'
    }).valid,
    false
  );
  assert.equal(
    validateCompressedSalonCover({
      sizeBytes: 42_500,
      width: 960,
      height: 540,
      mimeType: 'image/webp'
    }).valid,
    true
  );
  assert.equal(
    validateCompressedSalonCover({
      sizeBytes: 50_001,
      width: 960,
      height: 540,
      mimeType: 'image/webp'
    }).valid,
    false
  );
  assert.equal(
    validateCompressedSalonCover({
      sizeBytes: 20_000,
      width: 1280,
      height: 720,
      mimeType: 'image/webp'
    }).valid,
    false
  );
  assert.equal(
    buildSalonCoverStoragePath('shop-2', 'webp', 1700000000001),
    'shop-2/1700000000001.webp'
  );
});

test('resolveSalonMediaDisplay strictly handles all 4 fallback cases and hides unapproved images', () => {
  const both = resolveSalonMediaDisplay({
    logo_url: 'https://x/logo.webp',
    logo_path: 's/l.webp',
    logo_status: 'approved',
    cover_photo_url: 'https://x/cover.webp',
    cover_photo_path: 's/c.webp',
    cover_photo_status: 'approved'
  });
  assert.equal(both.mode, 'both');
  assert.equal(both.showOverlappingLogo, true);

  const logoOnly = resolveSalonMediaDisplay({
    logo_url: 'https://x/logo.webp',
    logo_path: 's/l.webp',
    logo_status: 'approved',
    cover_photo_url: 'https://x/pending-cover.webp',
    cover_photo_path: null,
    cover_photo_status: 'pending'
  });
  assert.equal(logoOnly.mode, 'logo_only');
  assert.equal(logoOnly.showOverlappingLogo, false);
  assert.equal(logoOnly.coverUrl, null);

  const coverOnly = resolveSalonMediaDisplay({
    logo_url: 'https://x/rejected-logo.webp',
    logo_path: null,
    logo_status: 'rejected',
    cover_photo_url: 'https://x/cover.webp',
    cover_photo_path: 's/c.webp',
    cover_photo_status: 'approved'
  });
  assert.equal(coverOnly.mode, 'cover_only');
  assert.equal(coverOnly.showOverlappingLogo, true);
  assert.equal(coverOnly.logoUrl, null);

  const none = resolveSalonMediaDisplay({
    logo_url: null,
    logo_path: null,
    logo_status: 'none',
    cover_photo_url: null,
    cover_photo_path: null,
    cover_photo_status: 'none'
  });
  assert.equal(none.mode, 'none');
  assert.equal(none.showOverlappingLogo, false);

  assert.equal(
    getApprovedSalonCoverUrl({
      cover_photo_url: 'https://x/approved-cover.webp',
      cover_photo_path: 's/c.webp',
      cover_photo_status: 'pending'
    }),
    'https://x/approved-cover.webp'
  );
});

test('Cover photo migration, Edge Function, UI components, and Tamil/English keys are wired', () => {
  const mig = readRepoFile(
    'supabase/migrations/20261220000001_salon_cover_photos_and_image_settings.sql'
  );
  assert.match(mig, /'salon-covers'/);
  assert.match(mig, /50000/);
  assert.match(mig, /can_moderate_salon_images/);
  assert.match(mig, /owner_submit_salon_cover_photo/);
  assert.match(mig, /admin_moderate_salon_cover_photo/);
  assert.match(mig, /salon_image_settings/);
  assert.match(mig, /admin_get_salon_image_storage_stats/);

  const setupAll = readRepoFile('supabase/setup_all.sql');
  assert.match(setupAll, /20261220000001_salon_cover_photos_and_image_settings\.sql/);

  const fn = readRepoFile('supabase/functions/salon-logo/index.ts');
  assert.match(fn, /salon-covers/);
  assert.match(fn, /50_000/);
  assert.match(fn, /get_storage_stats/);
  assert.match(fn, /update_settings/);

  assert.match(
    readRepoFile('apps/customer/src/components/home/HomeSalonHorizontalCard.tsx'),
    /SalonCoverPhoto/
  );
  assert.match(
    readRepoFile('apps/customer/src/screens/ShopDetail/ShopDetailHeader.tsx'),
    /FullscreenImageViewer/
  );
  assert.match(
    readRepoFile('apps/customer/src/screens/Favourites/FavouritesScreen.tsx'),
    /SalonCoverPhoto/
  );
  assert.equal(translate('salon_cover.title', 'en'), 'Shop Cover Photo');
  assert.equal(translate('salon_cover.title', 'ta'), 'கடை முகப்பு புகைப்படம்');
  assert.equal(translate('salon_images.title', 'en'), 'Salon Images');
  assert.equal(translate('salon_images.title', 'ta'), 'சலூன் படங்கள்');
});
