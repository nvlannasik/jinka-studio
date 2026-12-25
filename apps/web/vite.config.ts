import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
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

/** Lists every built file in the service worker, under a name that changes when any of them does. */
let dist = '';
const offline: Plugin = {
  name: 'offline',
  apply: 'build',
  configResolved(config) {
    dist = join(config.root, config.build.outDir);
  },
  closeBundle() {
    const code = readFileSync(join(import.meta.dirname, 'sw.js'), 'utf8');
    const names = readdirSync(dist, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile() && !f.name.startsWith('.') && f.name !== 'sw.js')
      .map((f) => join(f.parentPath, f.name))
      .sort();
    const hash = createHash('sha256').update(code);
    for (const name of names) hash.update(name.slice(dist.length)).update(readFileSync(name));
    const files = names.map((name) => name.slice(dist.length).replace(/^\/index\.html$/, '/'));
    writeFileSync(
      join(dist, 'sw.js'),
      `const CACHE = 'jinka-${hash.digest('hex').slice(0, 12)}';\nconst FILES = ${JSON.stringify(files)};\n${code}`,
    );
  },
};

export default defineConfig({
  plugins: [react(), csp, offline],
  // Finds its .wasm file next to itself, which pre-bundling would break.
  optimizeDeps: { exclude: ['harfbuzzjs'] },
});
