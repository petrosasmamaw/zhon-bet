import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';

// Content-Security-Policy for the production build only (dev needs Vite's inline HMR preamble).
// Scripts only from this origin: blocks injected/third-party script (XSS). Fonts from Google Fonts.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob:",
  "connect-src 'self' ws: wss:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');
const cspPlugin = (): Plugin => ({
  name: 'zhon-csp',
  apply: 'build',
  transformIndexHtml: html => html.replace('<head>', `<head>
    <meta http-equiv="Content-Security-Policy" content="${CSP}" />
    <meta name="referrer" content="strict-origin-when-cross-origin" />`),
});
// Headers a host should send for the built site (meta CSP cannot set frame-ancestors).
const SITE_HEADERS = {
  'Content-Security-Policy': CSP + "; frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

// Backend runs on port 6000 (see backend/.env). All /api and /socket.io
// traffic is proxied there, so the browser only ever talks to port 2000.
const BACKEND_URL = 'http://localhost:6000';

export default defineConfig({
  plugins: [react(), tailwindcss(), cspPlugin()],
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
    headers: SITE_HEADERS,
    port: 2001,
    strictPort: true,
    proxy: {
      '/api': { target: BACKEND_URL },
      '/socket.io': { target: BACKEND_URL, ws: true },
    },
  },
});
