import { POPUP_THEME } from '@quickcut/shared';

type WebDialogKind = 'alert' | 'confirm' | 'prompt';

interface WebDialogOptions {
  kind: WebDialogKind;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  placeholder?: string;
  destructive?: boolean;
}

function getPalette() {
  const isDark =
    typeof window !== 'undefined' &&
    Boolean(
      document.documentElement.classList.contains('dark') ||
      window.matchMedia?.('(prefers-color-scheme: dark)').matches
    );
  return isDark ? POPUP_THEME.dark : POPUP_THEME.light;
}

function openTrimlyWebDialog(opts: WebDialogOptions): Promise<{ ok: boolean; value: string }> {
  return new Promise(resolve => {
    const pal = getPalette();
    const prevFocus = document.activeElement as HTMLElement | null;

    const overlay = document.createElement('div');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', opts.title);
    overlay.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:99999',
      `background:${pal.overlay}`,
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:20px',
      'backdrop-filter:blur(2px)'
    ].join(';');

    const card = document.createElement('div');
    card.style.cssText = [
      'width:100%',
      'max-width:420px',
      `background:${pal.surface}`,
      `color:${pal.text}`,
      `border:1px solid ${pal.border}`,
      `border-radius:${POPUP_THEME.animation.dialogRadius}px`,
      'padding:24px',
      'display:grid',
      'gap:14px',
      'box-shadow:0 16px 40px ' + pal.overlay,
      'font-family:inherit'
    ].join(';');

    const heading = document.createElement('h3');
    heading.textContent = opts.title;
    heading.style.cssText = `margin:0;font-size:19px;font-weight:800;color:${pal.text}`;
    card.appendChild(heading);

    const body = document.createElement('p');
    body.textContent = opts.message;
    body.style.cssText = `margin:0;font-size:14px;line-height:1.5;color:${pal.textSecondary}`;
    card.appendChild(body);

    let input: HTMLInputElement | null = null;
    if (opts.kind === 'prompt') {
      input = document.createElement('input');
      input.type = 'text';
      input.placeholder = opts.placeholder || '';
      input.style.cssText = [
        'width:100%',
        'box-sizing:border-box',
        'min-height:44px',
        'padding:10px 12px',
        'border-radius:10px',
        `border:1.5px solid ${pal.gold}`,
        `background:${pal.secondarySurface}`,
        `color:${pal.text}`,
        'font-size:14px',
        'outline:none'
      ].join(';');
      card.appendChild(input);
    }

    const row = document.createElement('div');
    row.style.cssText =
      'display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;margin-top:4px';

    const finish = (ok: boolean) => {
      document.removeEventListener('keydown', onKeyDown, true);
      overlay.remove();
      prevFocus?.focus?.();
      resolve({ ok, value: input?.value ?? '' });
    };

    const cancelBtn = document.createElement('button');
    if (opts.kind !== 'alert') {
      cancelBtn.type = 'button';
      cancelBtn.textContent = opts.cancelLabel || 'Cancel';
      cancelBtn.style.cssText = [
        'min-height:42px',
        'padding:0 16px',
        'border-radius:10px',
        `border:1px solid ${pal.border}`,
        `background:${pal.surface}`,
        `color:${pal.text}`,
        'font-weight:700',
        'cursor:pointer'
      ].join(';');
      cancelBtn.onclick = () => finish(false);
      row.appendChild(cancelBtn);
    }

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.textContent = opts.confirmLabel || (opts.kind === 'alert' ? 'OK' : 'Confirm');
    const bg = opts.destructive ? pal.error.solid : pal.primary;
    const fg = opts.destructive ? POPUP_THEME.light.surface : pal.background;
    confirmBtn.style.cssText = [
      'min-height:42px',
      'padding:0 18px',
      'border-radius:10px',
      'border:none',
      `background:${bg}`,
      `color:${fg}`,
      'font-weight:700',
      'cursor:pointer'
    ].join(';');
    confirmBtn.onclick = () => finish(true);
    row.appendChild(confirmBtn);

    card.appendChild(row);
    overlay.appendChild(card);
    overlay.addEventListener('click', e => {
      if (e.target === overlay && opts.kind !== 'alert') finish(false);
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      } else if (e.key === 'Enter' && opts.kind === 'prompt' && document.activeElement === input) {
        e.preventDefault();
        finish(true);
      } else if (e.key === 'Tab') {
        const focusables = [input, opts.kind !== 'alert' ? cancelBtn : null, confirmBtn].filter(
          Boolean
        ) as HTMLElement[];
        if (focusables.length < 2) return;
        const idx = focusables.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey && idx <= 0) {
          e.preventDefault();
          focusables[focusables.length - 1].focus();
        } else if (!e.shiftKey && idx === focusables.length - 1) {
          e.preventDefault();
          focusables[0].focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.body.appendChild(overlay);
    (input || confirmBtn).focus();
  });
}

export async function showTrimlyWebAlert(title: string, message: string): Promise<void> {
  await openTrimlyWebDialog({ kind: 'alert', title, message, confirmLabel: 'OK' });
}

export async function showTrimlyWebConfirm(
  title: string,
  message: string,
  opts?: { confirmLabel?: string; cancelLabel?: string; destructive?: boolean }
): Promise<boolean> {
  const res = await openTrimlyWebDialog({
    kind: 'confirm',
    title,
    message,
    confirmLabel: opts?.confirmLabel,
    cancelLabel: opts?.cancelLabel,
    destructive: opts?.destructive
  });
  return res.ok;
}

export async function showTrimlyWebPrompt(
  title: string,
  message: string,
  placeholder?: string
): Promise<string | null> {
  const res = await openTrimlyWebDialog({
    kind: 'prompt',
    title,
    message,
    placeholder,
    confirmLabel: 'Submit'
  });
  return res.ok ? res.value : null;
}
