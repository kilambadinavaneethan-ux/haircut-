import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const appEnv =
    process.env.VITE_APP_ENV ||
    env.VITE_APP_ENV ||
    env.APP_ENV ||
    (mode === 'production' ? 'production' : mode === 'staging' ? 'staging' : 'development');
  return {
    plugins: [react()],
    define: {
      'process.env.VITE_APP_ENV': JSON.stringify(appEnv),
      'process.env.VITE_SUPABASE_URL': JSON.stringify(
        process.env.VITE_SUPABASE_URL || env.VITE_SUPABASE_URL || ''
      ),
      'process.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(
        process.env.VITE_SUPABASE_ANON_KEY ||
          process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
          env.VITE_SUPABASE_ANON_KEY ||
          env.VITE_SUPABASE_PUBLISHABLE_KEY ||
          ''
      ),
      'process.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(
        process.env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || ''
      ),
      'process.env.VITE_API_BASE_URL': JSON.stringify(
        process.env.VITE_API_BASE_URL || env.VITE_API_BASE_URL || ''
      ),
      'process.env.VITE_PAYMENT_MODE': JSON.stringify(
        process.env.VITE_PAYMENT_MODE || env.VITE_PAYMENT_MODE || ''
      ),
      'process.env.VITE_PRODUCTION_PROJECT_REF': JSON.stringify(
        process.env.VITE_PRODUCTION_PROJECT_REF || env.VITE_PRODUCTION_PROJECT_REF || ''
      ),
      'process.env.VITE_STAGING_PROJECT_REF': JSON.stringify(
        process.env.VITE_STAGING_PROJECT_REF || env.VITE_STAGING_PROJECT_REF || ''
      )
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('@supabase')) return 'vendor-supabase';
            if (id.includes('node_modules/react')) return 'vendor-react';
            return undefined;
          }
        }
      }
    },
    server: {
      port: 3002,
      host: true
    }
  };
});
