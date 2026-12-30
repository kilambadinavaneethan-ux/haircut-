// This command runs a private dev server only. No draft files enter the Pages build.
import { fileURLToPath, URL } from 'node:url';
import process from 'node:process';
import console from 'node:console';
import { createServer } from 'vite';

if (process.env.CF_PAGES || process.env.CI || process.env.NODE_ENV === 'production')
  throw Error('Policy review is only available locally.');

const root = fileURLToPath(new URL('../', import.meta.url));

process.chdir(root);
const server = await createServer({
  root,
  mode: 'policy-review',
  server: {
    host: '127.0.0.1',
    port: 3014,
    strictPort: true,
    cors: false,
    headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }
  }
});
await server.listen();
console.log('Private drafts only. Restart after editing the review files.');
for (const path of ['privacy-policy', 'terms', 'refund-policy', 'wallet-policy', 'cookie-policy'])
  console.log('http://127.0.0.1:3014/' + path);
