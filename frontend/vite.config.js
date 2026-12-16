import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig(({ command, mode }) => {
  const values = loadEnv(mode, process.cwd(), '');
  const apiBase = (process.env.VITE_API_BASE_URL || values.VITE_API_BASE_URL || '/api/v1').replace(/^\uFEFF/, '').trim();
  if (command === 'build' && apiBase !== '/api/v1') {
    throw new Error('Production builds require same-origin VITE_API_BASE_URL=/api/v1.');
  }
  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: {
      port: 5173,
      proxy: { '/api': { target: process.env.VITE_BACKEND_URL || 'http://localhost:4000', changeOrigin: true } },
    },
  };
});
