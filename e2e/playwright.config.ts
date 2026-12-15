import { defineConfig, devices } from '@playwright/test'

/**
 * HR module E2E. Drives the real UI (Vite :5173, tenant from the browser host) and makes raw-API
 * assertions (Django :8000) for data-scoping the UI can't show. Prerequisite: both dev servers
 * running (see README). The `setup` project seeds fixtures and saves one storageState per role;
 * every other test depends on it. workers:1 — the specs mutate shared HR data on the fixture tenant.
 */
export default defineConfig({
  testDir: '.',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: 15_000,
    navigationTimeout: 20_000,
  },
  projects: [
    { name: 'setup', testMatch: /setup\/global\.setup\.ts/ },
    {
      name: 'hr',
      testMatch: /tests\/.*\.spec\.ts/,
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'] },
    },
  ],
})
