import { test as setup, expect } from '@playwright/test'
import { execSync } from 'node:child_process'
import path from 'node:path'
import { QA, apiHost, appHost } from '../fixtures/roles'

const repoRoot = path.join(path.dirname(new URL(import.meta.url).pathname), '..', '..')

setup('servers reachable', async ({ request }) => {
  const api = await request.get(`${apiHost(QA)}/api/auth/login`, { failOnStatusCode: false }).catch(() => null)
  expect(api, `Django not reachable at ${apiHost(QA)} — start the backend (scripts/run.sh)`).not.toBeNull()
  const app = await request.get(`${appHost(QA)}/login`, { failOnStatusCode: false }).catch(() => null)
  expect(app, `Vite not reachable at ${appHost(QA)} — start the frontend dev server`).not.toBeNull()
})

setup('seed fixtures', async () => {
  execSync('uv run python e2e/fixtures/seed_e2e.py', { cwd: repoRoot, stdio: 'inherit' })
})
