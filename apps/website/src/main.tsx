import { createRoot, hydrateRoot } from 'react-dom/client';
import { App } from './App';
import { resolvePath, routes } from './routes';
import './styles.css';

const path = resolvePath(location.pathname);
const root = document.getElementById('root')!;
try {
  document.documentElement.dataset.theme = localStorage.getItem('trimmly-web-theme') || 'system';
} catch {
  /* theme is optional */
}
const callback = new URLSearchParams(location.hash.slice(1));
if (
  location.pathname === '/' &&
  (callback.get('type') === 'recovery' || callback.get('error_code') === 'otp_expired')
) {
  history.replaceState(null, '', '/');
  document.title = 'Reset your password | Trimmly';
  root.textContent = 'Checking your link…';
  const view = createRoot(root);
  import('./pages/ResetPassword')
    .then(({ ResetPassword }) => view.render(<ResetPassword callback={callback} />))
    .catch(() => view.render(<p>Unable to load this page. Request a new link from Trimmly.</p>));
} else if (root.hasChildNodes()) hydrateRoot(root, <App path={path} />);
else {
  document.title = routes[path][0] + ' | Trimmly';
  createRoot(root).render(<App path={path} />);
  if (location.hash)
    requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
}
