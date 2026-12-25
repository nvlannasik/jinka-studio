import { defineConfig } from '@playwright/test';

const server = (command: string, port: number) => ({
  command: `${command} --port ${port} --strictPort`,
  url: `http://localhost:${port}`,
  reuseExistingServer: false,
});

// Tests never touch a real machine: every test that connects installs reference/webusb-mock.js first.
// Both servers are tested, because the build rewrites CSS that the dev server passes on unchanged.
export default defineConfig({
  testDir: 'e2e',
  // Without a graphics card, as on GitHub, the first picture of the 3D view alone takes about 5 s.
  expect: { timeout: process.env.CI ? 20_000 : 5_000 },
  use: {
    channel: process.env.CI ? undefined : 'chrome',
    viewport: { width: 1440, height: 900 },
    // Only install.spec.ts needs the copy for use without a server.
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'build', use: { baseURL: 'http://localhost:4173' } },
    // Only the build can be installed.
    { name: 'dev', testIgnore: 'install.spec.ts', use: { baseURL: 'http://localhost:4174' } },
  ],
  webServer: [server('pnpm build && pnpm preview', 4173), server('pnpm dev --bypass-lock', 4174)],
});
