// Playwright configuration: starts the backend on SQLite in test mode and serves the production build with vite preview. Run through pnpm test:e2e.
import { defineConfig, devices } from '@playwright/test';

const WEB_PORT = 4173;
const API_PORT = 3000;
const WEB_ORIGIN = `http://localhost:${WEB_PORT}`;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
  ],
  expect: {
    timeout: 15_000,
  },
  use: {
    baseURL: WEB_ORIGIN,
    trace: 'on-first-retry',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1920, height: 1080 },
      },
    },
  ],
  webServer: [
    {
      command: [
        'rm -f "$PWD/.data/e2e.sqlite"',
        'pnpm -C ../../services/backend build',
        `NODE_ENV=test SQLITE_PATH="$PWD/.data/e2e.sqlite" PORT=${API_PORT} WEB_ORIGIN=${WEB_ORIGIN} WEB_BASE_URL=${WEB_ORIGIN} COLLAB_PUBLIC_URL=ws://localhost:${WEB_PORT}/collab node ../../services/backend/dist/main.js`,
      ].join(' && '),
      port: API_PORT,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `pnpm run build && pnpm exec vite preview --port ${WEB_PORT} --strictPort`,
      url: WEB_ORIGIN,
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
});
