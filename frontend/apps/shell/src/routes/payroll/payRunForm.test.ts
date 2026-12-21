import { expect, it } from 'vitest'
import { canCompute, canExport, canMarkPaid, runSteps } from './payRunForm'

it('marks the active stage running, prior stages done, later waiting', () => {
  const steps = runSteps('approved')
  expect(steps.find((s) => s.key === 'draft')!.status).toBe('done')
  expect(steps.find((s) => s.key === 'approved')!.status).toBe('running')
  expect(steps.find((s) => s.key === 'paid')!.status).toBe('waiting')
})

it('gates actions by run status', () => {
  expect(canCompute('draft')).toBe(true)
  expect(canCompute('approved')).toBe(false)
  expect(canMarkPaid('approved')).toBe(true)
  expect(canMarkPaid('draft')).toBe(false)
  expect(canExport('paid')).toBe(true)
  expect(canExport('draft')).toBe(false)
})

it('treats a rejected run as back at draft', () => {
  expect(runSteps('rejected').find((s) => s.key === 'draft')!.status).toBe('running')
})
