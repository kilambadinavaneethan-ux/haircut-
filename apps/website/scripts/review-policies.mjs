// This command runs a private dev server only. No draft files enter the Pages build.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

if (process.env.CF_PAGES || process.env.CI || process.env.NODE_ENV === 'production')
  throw Error('Policy review is only available locally.');

const root = fileURLToPath(new URL('../', import.meta.url));
function readDraft(name) {
  const path = new URL('../../../docs/legal-review/' + name + '-en.md', import.meta.url);
  const [, notice, ...body] = readFileSync(path, 'utf8').trim().split(/\r?\n\r?\n+/);
  if (!notice?.startsWith('DRAFT FOR REVIEW') || !body.length)
    throw Error('Missing review notice or body for ' + name);
  return { notice, body: body.join('\n\n') };
}

process.chdir(root);
const server = await createServer({
  root,
  mode: 'policy-review',
  define: {
    __LOCAL_POLICY_DRAFTS__: JSON.stringify({
      privacy_policy: readDraft('privacy'),
      terms_conditions: readDraft('terms'),
      cancellation_refund_policy: readDraft('refund'),
      wallet_policy: readDraft('wallet'),
      cookie_policy: readDraft('cookie')
    })
  },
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
