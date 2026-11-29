import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { COMPONENT_SECTIONS } from '../src/routes/sections/componentSections'

test('showcase renders every component section with no axe violations', async ({ page }) => {
  await page.goto('/design-system')

  for (const name of COMPONENT_SECTIONS) {
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
  }

  const results = await new AxeBuilder({ page }).analyze()
  expect(results.violations).toEqual([])
})

test('dark toggle flips the theme', async ({ page }) => {
  await page.goto('/design-system')

  const html = page.locator('html')
  const before = await html.getAttribute('data-theme')

  await page.getByRole('button', { name: /dark|light/i }).click()

  await expect(html).toHaveAttribute('data-theme', /dark|light/)
  await expect(html).not.toHaveAttribute('data-theme', before ?? '')
})
