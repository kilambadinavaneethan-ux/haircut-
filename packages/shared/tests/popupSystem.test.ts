import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { POPUP_THEME } from '../src/index';

const ROOT = path.resolve(__dirname, '../../..');

describe('Trimmly Premium Pop-Up Design System', () => {
  it('defines exact Light & Dark mode brand popup palettes and durations', () => {
    assert.equal(POPUP_THEME.light.primary, '#3C2117');
    assert.equal(POPUP_THEME.light.primaryDark, '#321A13');
    assert.equal(POPUP_THEME.light.gold, '#C9A968');
    assert.equal(POPUP_THEME.light.background, '#FAF8F3');
    assert.equal(POPUP_THEME.light.surface, '#FFFFFF');
    assert.equal(POPUP_THEME.light.success.solid, '#217346');
    assert.equal(POPUP_THEME.light.error.solid, '#B42318');
    assert.equal(POPUP_THEME.light.warning.solid, '#A15C00');
    assert.equal(POPUP_THEME.light.info.solid, '#285EA8');

    assert.equal(POPUP_THEME.dark.background, '#15110F');
    assert.equal(POPUP_THEME.dark.surface, '#241B17');
    assert.equal(POPUP_THEME.dark.secondarySurface, '#30241E');
    assert.equal(POPUP_THEME.dark.gold, '#E0BC78');
    assert.equal(POPUP_THEME.dark.border, '#49382F');

    assert.deepEqual(POPUP_THEME.toastDurationsMs, {
      success: 2500,
      info: 3000,
      warning: 4000,
      error: 5000
    });
    assert.ok(POPUP_THEME.animation.sheetRadius >= 24 && POPUP_THEME.animation.sheetRadius <= 28);
  });

  it('exports all reusable popup components and wires TrimlyPopupProvider into all 4 mobile apps', () => {
    const popupIdx = fs.readFileSync(
      path.join(ROOT, 'packages/ui/src/components/popups/index.ts'),
      'utf8'
    );
    const dialogSrc = fs.readFileSync(
      path.join(ROOT, 'packages/ui/src/components/popups/TrimlyDialog.tsx'),
      'utf8'
    );
    const sheetSrc = fs.readFileSync(
      path.join(ROOT, 'packages/ui/src/components/popups/TrimlySheets.tsx'),
      'utf8'
    );
    const gallerySrc = fs.readFileSync(
      path.join(ROOT, 'packages/ui/src/components/popups/PopupPreviewGallery.tsx'),
      'utf8'
    );
    const modalSheetSrc = fs.readFileSync(
      path.join(ROOT, 'packages/ui/src/components/ModalSheet.tsx'),
      'utf8'
    );

    for (const sym of [
      'TrimlyDialog',
      'TrimlyConfirmDialog',
      'TrimlyAlertDialog',
      'TrimlySuccessDialog',
      'TrimlyErrorDialog',
      'TrimlyWarningDialog',
      'TrimlyInfoDialog',
      'TrimlyLoadingDialog'
    ]) {
      assert.ok(dialogSrc.includes(`export function ${sym}`), `Missing ${sym}`);
    }
    for (const sym of [
      'TrimlyBottomSheet',
      'TrimlyFormModal',
      'TrimlyActionSheet',
      'TrimlySelectionSheet',
      'TrimlyQRCodeModal',
      'TrimlyDateTimePicker',
      'TrimlyImageViewer'
    ]) {
      assert.ok(sheetSrc.includes(sym), `Missing ${sym}`);
    }
    assert.ok(popupIdx.includes('TrimlyPopupProvider'));
    assert.ok(gallerySrc.includes('if (!__DEV__) return null;'));
    assert.ok(modalSheetSrc.includes('confirmBeforeClose'));
    assert.ok(modalSheetSrc.includes('handlePan'));
    assert.ok(dialogSrc.includes('isReduceMotionEnabled'));

    for (const appEntry of [
      'apps/customer/App.tsx',
      'apps/staff/App.tsx',
      'apps/owner/mobile/App.tsx',
      'apps/admin/mobile/App.tsx'
    ]) {
      const src = fs.readFileSync(path.join(ROOT, appEntry), 'utf8');
      assert.ok(
        src.includes('<TrimlyPopupProvider>'),
        `Missing TrimlyPopupProvider in ${appEntry}`
      );
    }
  });

  it('replaces 100% of direct Alert.alert calls across all 4 mobile apps without monkey-patching Alert', () => {
    const appRoots = ['apps/customer', 'apps/staff', 'apps/owner/mobile', 'apps/admin/mobile'];
    const skip = new Set(['node_modules', 'dist', 'build', '.expo', 'android', 'ios', 'tests']);
    const leftovers: string[] = [];
    const scan = (dir: string) => {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (skip.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) scan(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) {
          const src = fs.readFileSync(full, 'utf8');
          if (/\bAlert\.alert\s*\(/.test(src)) leftovers.push(full);
        }
      }
    };
    for (const rel of appRoots) scan(path.join(ROOT, rel));
    assert.deepEqual(leftovers, [], `Leftover Alert.alert calls: ${leftovers.join(', ')}`);

    const providerSrc = fs.readFileSync(
      path.join(ROOT, 'packages/ui/src/components/popups/TrimlyPopupProvider.tsx'),
      'utf8'
    );
    assert.ok(providerSrc.includes('export function trimlyAlert'));
    assert.ok(!/Alert\.alert\s*=/.test(providerSrc), 'Must never monkey-patch Alert.alert');
  });

  it('replaces 100% of window.alert, window.confirm, and window.prompt calls across web dashboards', () => {
    for (const webFile of [
      'apps/admin/src/components/Accounts/AccountAccess.tsx',
      'apps/admin/src/components/Settings/Finance.tsx',
      'apps/owner/src/services/ownerWebQueueService.ts'
    ]) {
      const src = fs.readFileSync(path.join(ROOT, webFile), 'utf8');
      assert.ok(
        !/\bwindow\.(alert|confirm|prompt)\s*\(/.test(src),
        `Leftover browser dialog in ${webFile}`
      );
      assert.ok(src.includes('webDialog'), `Missing webDialog import in ${webFile}`);
    }
  });
});
