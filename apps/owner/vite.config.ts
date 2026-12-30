import { defineConfig } from 'vite';
import { dashboardDefines } from '../dashboard-shared/environment';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  return {
    plugins: [react()],
    define: dashboardDefines(mode),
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
      port: 3001,
      host: true
    }
  };
});
