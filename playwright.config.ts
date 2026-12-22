import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e', workers: 1, use: { baseURL: 'http://localhost:4790', launchOptions: { executablePath: process.env.CHROMIUM_PATH } },
  webServer: { command: 'npm start', url: 'http://localhost:4790/api/state', env: { PORT: '4790', WATTF_DATA: 'test-results/geen-data' }, timeout: 60_000 }
});
