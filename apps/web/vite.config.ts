import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// Second line of defence behind the SVG sanitizer. Build only: the dev server needs inline scripts.
const csp: Plugin = {
  name: 'csp',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content:
          "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; base-uri 'none'",
      },
      injectTo: 'head-prepend',
    },
  ],
};

export default defineConfig({
  plugins: [react(), csp],
  // Finds its .wasm file next to itself, which pre-bundling would break.
  optimizeDeps: { exclude: ['harfbuzzjs'] },
});
