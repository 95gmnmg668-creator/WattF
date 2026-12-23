import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e', workers: 1, use: { baseURL: 'http://localhost:4802', launchOptions: { executablePath: process.env.CHROMIUM_PATH } },
  webServer: { command: 'node server/main.ts', url: 'http://localhost:4802/api/state', env: { PORT: '4802', WATTF_DATA: 'test-results/geen-data-4802' }, timeout: 60_000 }
});
