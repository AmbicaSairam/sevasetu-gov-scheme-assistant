import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 45000,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:5173',
    channel: 'chrome',
    headless: true,
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'node ../../infra/scripts/dev.mjs',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: true,
    timeout: 90000,
  },
});
