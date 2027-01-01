import {
  ACTIVE_SUPPORT_EMAIL,
  CONTACT_EMAIL
} from '../../../../packages/shared/src/constants/brand';
import { useEffect, useRef, useState } from 'react';
import { policies, routes } from '../routes';

const links = [
  ['/', 'Home'],
  ['/#how', 'How It Works'],
  ['/#customers', 'For Customers'],
  ['/#salons', 'For Salon Owners'],
  ['/about', 'About Us'],
  ['/contact', 'Contact'],
  ['/account', 'Sign in']
];
function Logo() {
  return (
    <a href="/" className="logo">
      <img alt="Trimmly home" src="/images/wordmark.png" width="146" height="46" />
    </a>
  );
}
export function Header({ path, download }: { path: string; download: () => void }) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState('system');
  const menu = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    try {
      setTheme(localStorage.getItem('trimmly-web-theme') || 'system');
    } catch {
      /* system preference */
    }
    function close(e: KeyboardEvent) {
      if (e.key === 'Escape' && open) {
        setOpen(false);
        menu.current?.focus();
      }
    }
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);
  function changeTheme() {
    const value = theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system';
    setTheme(value);
    document.documentElement.dataset.theme = value;
    try {
      localStorage.setItem('trimmly-web-theme', value);
    } catch {
      /* session only */
    }
  }
  const label =
    'Theme: ' +
    theme +
    '. Switch to ' +
    (theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system');
  return (
    <header>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <div className="wrap top">
        <Logo />
        <button
          type="button"
          className="menu icon"
          aria-controls="navigation"
          ref={menu}
          aria-expanded={open}
          aria-label={open ? 'Close navigation' : 'Open navigation'}
          onClick={() => setOpen(!open)}
        >
          {open ? '×' : '☰'}
        </button>
        <nav
          id="navigation"
          className={open ? 'open' : ''}
          aria-label="Main"
          onClick={() => setOpen(false)}
        >
          {links.map(([href, title]) => (
            <a aria-current={href === path ? 'page' : undefined} key={href} href={href}>
              {title}
            </a>
          ))}
        </nav>
        <button
          type="button"
          className="icon"
          onClick={changeTheme}
          aria-label={label}
          title={label}
        >
          {theme === 'system' ? '◐' : theme === 'light' ? '☀' : '☾'}
        </button>
        <button className="btn small" onClick={download}>
          Get the App
        </button>
      </div>
    </header>
  );
}
export function Download({ dialog }: { dialog: React.RefObject<HTMLDialogElement | null> }) {
  return (
    <dialog aria-labelledby="download" ref={dialog}>
      <form method="dialog">
        <button className="icon close" aria-label="Close">
          ×
        </button>
      </form>
      <div className="kicker">Trimmly</div>
      <h2 id="download">Get the app</h2>
      {__SITE__.android ? (
        <a className="btn" href={__SITE__.android}>
          Google Play ↗
        </a>
      ) : (
        <p>Android · Coming soon</p>
      )}
      {__SITE__.ios ? (
        <a className="btn" href={__SITE__.ios}>
          App Store ↗
        </a>
      ) : (
        <p>iOS · Coming soon</p>
      )}
      <a className="under" onClick={() => dialog.current?.close()} href="/#demo">
        Try the interactive demo →
      </a>
    </dialog>
  );
}
export function Footer() {
  const [year, setYear] = useState(new Date().getFullYear());
  useEffect(() => setYear(new Date().getFullYear()), []);
  return (
    <footer>
      <div className="wrap">
        <div className="footgrid">
          <div>
            <Logo />
            <p>Find a salon, book a slot or follow your place in line.</p>
          </div>
          <div>
            <b>Explore</b>
            <a href="/#how">How it works</a>
            <a href="/#demo">Try the demo</a>
            <a href="/about">About us</a>
            <a href="/partner">Partner with us</a>
          </div>
          <div>
            <b>Support</b>
            <a href="/help">Help centre</a>
            <a href="/contact">Contact us</a>
            <a href={'mailto:' + CONTACT_EMAIL} style={{ overflowWrap: 'anywhere' }}>
              {CONTACT_EMAIL}
            </a>
            <a href={'mailto:' + ACTIVE_SUPPORT_EMAIL} style={{ overflowWrap: 'anywhere' }}>
              {ACTIVE_SUPPORT_EMAIL}
            </a>
            <a href="/delete-account">Delete account</a>
          </div>
          <div>
            <b>Policies</b>
            {Object.keys(policies).map(key => (
              <a key={key} href={key}>
                {routes[key][0]}
              </a>
            ))}
          </div>
        </div>
        <div className="copyright">
          <span suppressHydrationWarning>© {year} Trimmly. All rights reserved.</span>
          <a href="#top">Back to top ↑</a>
        </div>
      </div>
    </footer>
  );
}
