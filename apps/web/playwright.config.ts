import { defineConfig } from '@playwright/test';

// Tests never touch a real machine: every test that connects installs reference/webusb-mock.js first.
export default defineConfig({
  testDir: 'e2e',
  use: {
    baseURL: 'http://localhost:4173',
    channel: process.env.CI ? undefined : 'chrome',
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: 'pnpm build && pnpm preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
  },
});
