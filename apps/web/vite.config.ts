import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The browser always calls the API on its own origin. Vite forwards /api to
// the Nest app in development and preview, so the session cookie is
// first-party and CORS never enters the picture.
const apiProxy = {
  '/api': { target: 'http://127.0.0.1:4000', changeOrigin: false }
};

export default defineConfig(({ mode }) => ({
  // `--mode showcase` builds the showroom bundle; the normal production build
  // replaces this with false, so the showcase screens are left out entirely.
  define: { __SHOWCASE__: JSON.stringify(mode === 'showcase') },
  plugins: [react(), tailwindcss()],
  server: { port: 5173, host: '127.0.0.1', proxy: apiProxy },
  preview: { port: 4173, host: '127.0.0.1', proxy: apiProxy }
}));
