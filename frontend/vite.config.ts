import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

// Backend runs on port 6000 (see backend/.env). All /api and /socket.io
// traffic is proxied there, so the browser only ever talks to port 2000.
const BACKEND_URL = 'http://localhost:6000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  server: {
    port: 2000,
    strictPort: true,
    proxy: {
      '/api': { target: BACKEND_URL },
      '/socket.io': { target: BACKEND_URL, ws: true },
    },
  },
  preview: {
    port: 2001,
    strictPort: true,
    proxy: {
      '/api': { target: BACKEND_URL },
      '/socket.io': { target: BACKEND_URL, ws: true },
    },
  },
});
