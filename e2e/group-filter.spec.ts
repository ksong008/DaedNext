import { checkWidth, expect, locales, test } from './fixtures/browser'

for (const [locale, strings] of locales) {
  const words = strings.groupPicker
  test.describe(locale, () => {
    test.use({ locale })
    for (const width of [1366, 768, 390, 320]) {
      test(`filter-${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 860 })
        await page.emulateMedia({ colorScheme: [768, 320].includes(width) ? 'dark' : 'light' })
        await page.goto('/#/')
        await page.getByRole('button', { name: words.editGroupResources, exact: true }).first().click()
        const dlg = page.getByRole('dialog').last()
        await dlg.getByRole('button', { name: words.editSubscriptionPicker }).first().click()
        await dlg.getByRole('button', { name: words.addRow, exact: true }).click()
        const toggle = dlg.locator('summary').filter({ hasText: words.optionalExclude }).first()
        await expect(toggle).toBeVisible()
        const grid = toggle.locator('../..')
        const include = grid.getByRole('textbox', { name: words.includeFilter, exact: true })
        const exclude = grid.getByRole('textbox', { name: words.excludeFilter, exact: true })
        await expect(exclude).toBeHidden()
        await toggle.click()
        await expect(exclude).toBeVisible()
        await page.evaluate(async () => {
          await document.fonts.ready
        })
        await exclude.scrollIntoViewIfNeeded()
        await expect(async () => {
          const [left, right] = await Promise.all([include.boundingBox(), exclude.boundingBox()])
          if (!left || !right) throw new Error('Both name inputs must be visible')
          expect(Math.abs(left.width - right.width)).toBeLessThanOrEqual(1)
          if (width >= 768) {
            expect(Math.abs(left.y - right.y)).toBeLessThanOrEqual(1)
            expect(left.x + left.width).toBeLessThanOrEqual(right.x)
          } else {
            expect(left.y + left.height).toBeLessThanOrEqual(right.y)
            expect(Math.abs(left.x - right.x)).toBeLessThanOrEqual(1)
          }
          expect(left.x).toBeGreaterThanOrEqual(-1)
          expect(right.x + right.width).toBeLessThanOrEqual(width + 1)
        }).toPass({ timeout: 5000 })
        await expect.poll(() => dlg.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1)
        await include.fill('HK|香港')
        await exclude.fill('过期|维护')
        await toggle.focus()
        await page.keyboard.press('Enter')
        await expect(exclude).toBeHidden()
        await page.keyboard.press('Space')
        await expect(exclude).toHaveValue('过期|维护')
        await expect(include).toHaveValue('HK|香港')
        const chip = dlg.getByRole('button', { name: 'TROJAN', exact: true }).first()
        await chip.click()
        await expect(chip).toHaveAttribute('aria-pressed', 'true')
        await chip.click()
        await expect(chip).toHaveAttribute('aria-pressed', 'false')
        await checkWidth(page)
      })
    }
  })
}
