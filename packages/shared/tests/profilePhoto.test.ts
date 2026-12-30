import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildVersionedAvatarFilename,
  extractGoogleAvatarFromAuthUser,
  extractTrimlyInitials,
  getCustomerProfilePhotoRelativeDir,
  getGoogleCacheRelativePath,
  getLocalProfilePhotoStorageKey,
  isLocalOnlyProfilePhotoUri,
  PROFILE_PHOTO_JPEG_QUALITY,
  PROFILE_PHOTO_MAX_DIMENSION,
  resolveCustomerProfilePhotoPriority,
  sanitizeUserIdForPhotoStorage,
  translate
} from '../src';

const REPO_ROOT = path.resolve(__dirname, '../../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

test('extractTrimlyInitials produces Trimmly brand initials cleanly', () => {
  assert.equal(extractTrimlyInitials('Navaneethan S.S'), 'NS');
  assert.equal(extractTrimlyInitials('Rahul Sharma'), 'RS');
  assert.equal(extractTrimlyInitials('Priya Kumar'), 'PK');
  assert.equal(extractTrimlyInitials('Arjun'), 'AR');
  assert.equal(extractTrimlyInitials(''), 'T');
  assert.equal(extractTrimlyInitials(null), 'T');
});

test('Customer account isolation uses UUID-scoped relative directories and never emails/phones', () => {
  const userA = '00000000-0000-0000-0000-000000000004';
  const userB = '00000000-0000-0000-0000-000000000005';

  assert.equal(
    getCustomerProfilePhotoRelativeDir(userA),
    'profile-photos/customer/00000000-0000-0000-0000-000000000004'
  );
  assert.notEqual(
    getCustomerProfilePhotoRelativeDir(userA),
    getCustomerProfilePhotoRelativeDir(userB)
  );
  assert.notEqual(getLocalProfilePhotoStorageKey(userA), getLocalProfilePhotoStorageKey(userB));

  assert.throws(() => sanitizeUserIdForPhotoStorage('rahul@quickcut.com'));
  assert.throws(() => sanitizeUserIdForPhotoStorage(''));
});

test('Versioned avatar filename & optimization constants prevent stale caching', () => {
  const f1 = buildVersionedAvatarFilename(1700000000000);
  const f2 = buildVersionedAvatarFilename(1700000000001);
  assert.equal(f1, 'avatar-1700000000000.jpg');
  assert.notEqual(f1, f2);
  assert.equal(PROFILE_PHOTO_MAX_DIMENSION, 512);
  assert.equal(PROFILE_PHOTO_JPEG_QUALITY, 0.8);
  assert.equal(
    isLocalOnlyProfilePhotoUri(
      'file:///data/user/0/app/files/profile-photos/customer/abc/avatar-1.jpg'
    ),
    true
  );
  assert.equal(isLocalOnlyProfilePhotoUri('https://example.com/photo.jpg'), false);
});

test('English & Tamil profile photo translations resolve without raw keys', () => {
  assert.equal(translate('profile_photo.take', 'en'), 'Take Photo');
  assert.equal(translate('profile_photo.take', 'ta'), 'புகைப்படம் எடுக்கவும்');
  assert.equal(translate('profile_photo.choose_gallery', 'ta'), 'கேலரியிலிருந்து தேர்ந்தெடுக்கவும்');
  assert.equal(translate('profile_photo.remove', 'ta'), 'தனிப்பயன் புகைப்படத்தை அகற்றவும்');
  assert.equal(translate('profile_photo.view', 'ta'), 'சுயவிவரப் புகைப்படத்தைப் பார்க்கவும்');
  assert.equal(translate('profile_photo.updated', 'ta'), 'சுயவிவரப் புகைப்படம் புதுப்பிக்கப்பட்டது');
});

test('LocalProfilePhotoService uses private document storage without Supabase Storage uploads', () => {
  const service = readRepoFile('apps/customer/src/services/localProfilePhotoService.ts');
  assert.ok(service.includes('Paths.document'));
  assert.ok(service.includes('manipulateAsync'));
  assert.ok(service.includes('SaveFormat.JPEG'));
  assert.ok(service.includes('allowsEditing: true'));
  assert.ok(service.includes('exif: false'));
  assert.equal(service.includes('.storage.'), false);
  assert.equal(service.includes('avatars'), false);

  const hook = readRepoFile('apps/customer/src/hooks/useLocalProfilePhoto.ts');
  assert.ok(hook.includes('setPhotoState(EMPTY_STATE)'));
  assert.ok(hook.includes('broadcastUserPhoto'));

  const sections = readRepoFile('apps/customer/src/screens/Profile/ProfileSettingsSections.tsx');
  assert.ok(sections.includes('purgeAccountPhotos'));
});

test('3-tier profile photo priority: Custom > Google > Initials', () => {
  const customWins = resolveCustomerProfilePhotoPriority({
    customLocalUri: 'file:///docs/avatar-1.jpg',
    googleCachedUri: 'file:///docs/google-cache.jpg',
    googleRemoteUri: 'https://lh3.googleusercontent.com/a/photo'
  });
  assert.deepEqual(customWins, { uri: 'file:///docs/avatar-1.jpg', source: 'custom' });

  const googleCachedWins = resolveCustomerProfilePhotoPriority({
    customLocalUri: null,
    googleCachedUri: 'file:///docs/google-cache.jpg',
    googleRemoteUri: 'https://lh3.googleusercontent.com/a/photo'
  });
  assert.deepEqual(googleCachedWins, { uri: 'file:///docs/google-cache.jpg', source: 'google' });

  const googleRemoteFallback = resolveCustomerProfilePhotoPriority({
    customLocalUri: null,
    googleCachedUri: null,
    googleRemoteUri: 'https://lh3.googleusercontent.com/a/photo'
  });
  assert.deepEqual(googleRemoteFallback, {
    uri: 'https://lh3.googleusercontent.com/a/photo',
    source: 'google'
  });

  const initialsFallback = resolveCustomerProfilePhotoPriority({
    customLocalUri: null,
    googleCachedUri: null,
    googleRemoteUri: null
  });
  assert.deepEqual(initialsFallback, { uri: null, source: 'initials' });
});

test('extractGoogleAvatarFromAuthUser isolates Google provider and ignores email-only accounts', () => {
  const googleRes = extractGoogleAvatarFromAuthUser({
    app_metadata: { provider: 'google' },
    user_metadata: { picture: 'https://lh3.googleusercontent.com/a/avatar' }
  });
  assert.deepEqual(googleRes, {
    isGoogleAccount: true,
    googleAvatarUrl: 'https://lh3.googleusercontent.com/a/avatar'
  });

  const emailRes = extractGoogleAvatarFromAuthUser({
    app_metadata: { provider: 'email' },
    user_metadata: { avatar_url: 'https://example.com/ignored.jpg' }
  });
  assert.deepEqual(emailRes, { isGoogleAccount: false, googleAvatarUrl: null });

  assert.equal(
    getGoogleCacheRelativePath('00000000-0000-0000-0000-000000000004'),
    'profile-photos/customer/00000000-0000-0000-0000-000000000004/google-cache.jpg'
  );
});

test('Google OAuth Sign-In and ProfilePhotoActionSheet contracts are wired', () => {
  const authService = readRepoFile('apps/customer/src/services/authService.ts');
  assert.ok(authService.includes('signInWithGoogle'));
  assert.ok(authService.includes("provider: 'google'"));
  assert.ok(authService.includes('exchangeCodeForSession'));

  const sheet = readRepoFile('apps/customer/src/screens/Profile/ProfilePhotoActionSheet.tsx');
  assert.ok(sheet.includes('profile_photo.use_google'));
  assert.ok(sheet.includes('profile_photo.device_only_note'));
  assert.equal(
    translate('profile_photo.use_google', 'ta'),
    'Google சுயவிவரப் புகைப்படத்தைப் பயன்படுத்து'
  );
});
