import { defineConfig, devices } from '@playwright/test';
import { API_PORT, HOST, testEnv, WEB_PORT } from './env';

/**
 * The real stack on its own ports: the built API against the test database and
 * the Angular dev server proxying /api to it. Servers are never reused, so a
 * developer's running app is never what gets tested.
 */
export default defineConfig({
  testDir: '.',
  testMatch: '*.e2e.ts',
  globalSetup: './global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: process.env['CI'] ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://${HOST}:${WEB_PORT}`,
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
  },
  webServer: [
    {
      command: 'node ../apps/api/dist/main.js',
      url: `http://${HOST}:${API_PORT}/api/health`,
      env: { ...(process.env as Record<string, string>), ...testEnv() },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `pnpm --filter web exec ng serve --host ${HOST} --port ${WEB_PORT} --proxy-config ../../e2e/proxy.e2e.json`,
      url: `http://${HOST}:${WEB_PORT}`,
      // The Angular dev server prefers PORT over --port, and the root .env sets PORT for the
      // API. Playwright merges the parent environment in, so override it rather than delete it.
      env: { PORT: String(WEB_PORT), NG_CLI_ANALYTICS: 'false' },
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
