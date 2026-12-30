import console from 'node:console';
import { readFile, writeFile } from 'node:fs/promises';
import { render, origin, paths, indexable, config } from '../build/render.js';

const shell = await readFile('dist/index.html', 'utf8');
if (!shell.includes('<div id="root"></div>')) throw Error('Missing static render target');
for (const path of paths) {
  const { head, body } = render(path);
  const html = shell
    .replace(/<title>.*?<\/title>/, '')
    .replace(/<meta name="robots"[^>]+>/, '')
    .replace('</head>', () => head + '</head>')
    .replace('<div id="root"></div>', () => '<div id="root">' + body + '</div>');
  await writeFile('dist' + (path === '/' ? '/index' : path) + '.html', html);
}
await writeFile(
  'dist/sitemap.xml',
  '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    indexable.map(p => '<url><loc>' + origin + p + '</loc></url>').join('') +
    '</urlset>'
);
await writeFile(
  'dist/robots.txt',
  indexable.length
    ? 'User-agent: *\nAllow: /\nSitemap: ' + origin + '/sitemap.xml\n'
    : 'User-agent: *\nDisallow: /\n'
);
if (!config.url || !config.key) {
  console.warn(
    'Policy pages are offline. Set both VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY for the website and rebuild to read published policies.'
  );
}
const challenge = config.enabled ? 'https://challenges.cloudflare.com' : '';
const headers = [
  '/*',
  '  X-Content-Type-Options: nosniff',
  '  X-Frame-Options: DENY',
  '  Referrer-Policy: strict-origin-when-cross-origin',
  '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()',
  "  Content-Security-Policy: default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; script-src 'self' " +
    challenge +
    '; frame-src ' +
    (challenge || "'none'") +
    "; connect-src 'self' " +
    config.url +
    ' ' +
    challenge +
    "; img-src 'self' data:; style-src 'self'",
  ...(!config.indexed ? ['  X-Robots-Tag: noindex, nofollow'] : []),
  '/assets/*',
  '  Cache-Control: public, max-age=31536000, immutable',
  'https://:project.pages.dev/*',
  '  X-Robots-Tag: noindex, nofollow'
];
await writeFile('dist/_headers', headers.map(x => x.trimEnd()).join('\n') + '\n');
console.log('Pre-rendered ' + paths.length + ' pages. Indexable: ' + indexable.length);
