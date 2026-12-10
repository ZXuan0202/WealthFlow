import {defineConfig, devices} from '@playwright/test';
import {testEnv} from './helpers/env.js';

const env = testEnv();

export default defineConfig({
  testDir: './tests',
  globalSetup: './global-setup.js',
  // Both test users are shared by every file, so runs are serial.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 90_000,
  expect: {timeout: 25_000},
  reporter: [['list'], ['html', {open: 'never'}]],
  use: {
    baseURL: `http://127.0.0.1:${env.port}`,
    // Keeps network routing and offline emulation deterministic. The installed-PWA
    // update check (release step 9) stays a manual check.
    serviceWorkers: 'block',
    trace: 'off',
    screenshot: 'only-on-failure',
    timezoneId: 'Asia/Kuala_Lumpur',
  },
  projects: [{name: 'chromium', use: {...devices['Desktop Chrome']}}],
  webServer: {
    command: 'node serve.js',
    url: `http://127.0.0.1:${env.port}/index.html`,
    reuseExistingServer: !process.env.CI,
    timeout: 15_000,
  },
});
