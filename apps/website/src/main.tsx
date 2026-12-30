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
if (root.hasChildNodes()) hydrateRoot(root, <App path={path} />);
else {
  document.title = routes[path][0] + ' | Trimmly';
  createRoot(root).render(<App path={path} />);
  if (location.hash)
    requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
}
