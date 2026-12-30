import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { publicConfig } from './src/settings';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

export default defineConfig(({ mode, command }) => {
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env };
  const config = publicConfig(env);
  if (
    command === 'build' &&
    config.stage === 'production' &&
    env.WEBSITE_ARTWORK_APPROVED !== 'true'
  ) {
    throw new Error(
      'Confirm commercial artwork rights or replace preview images before production.'
    );
  }
  return {
    plugins: [
      react(),
      {
        name: 'trimmly-pages-preview',
        configurePreviewServer(server) {
          // Match Pages clean URLs and its top-level 404.html during local QA.
          server.middlewares.use((req, res, next) => {
            const path = (req.url || '/').split('?')[0].replace(/\/+$/, '') || '/';
            if (!req.headers.accept?.includes('text/html') && path.includes('.')) return next();
            const file = path === '/' ? 'index' : path.slice(1);
            if (/^[a-z-]+$/.test(file) && existsSync(resolve('dist', file + '.html'))) {
              req.url = '/' + file + '.html';
              return next();
            }
            if (/^\/[a-z-]+\.html$/.test(path) && existsSync(resolve('dist', path.slice(1))))
              return next();
            res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(readFileSync(resolve('dist', '404.html')));
          });
        }
      }
    ],
    define: { __SITE__: JSON.stringify(config) },
    server: { host: '127.0.0.1', headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    preview: { host: '127.0.0.1', headers: { 'X-Robots-Tag': 'noindex, nofollow' } }
  };
});
