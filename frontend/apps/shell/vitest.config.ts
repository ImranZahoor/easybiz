import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    // Playwright owns e2e/*.spec.ts (run via `playwright test`) — Vitest's default
    // `*.spec.ts` glob would otherwise try to collect them too and fail, since they
    // call Playwright's `test()` outside of the Playwright runner.
    exclude: ['**/node_modules/**', '**/dist/**', 'e2e/**'],
  },
})
