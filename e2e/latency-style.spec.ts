import { checkWidth, expect, locales, test } from './fixtures/browser'

for (const [locale, strings] of locales) {
  test.describe(locale, () => {
    test.use({ locale })
    test('readable status and uniform latency backgrounds', async ({ page }) => {
      await page.setViewportSize({ width: 1366, height: 820 })
      await page.goto('/#/?panel=diagnostics')
      const panel = page.getByTestId('latency-panel')
      await panel.getByRole('button', { name: strings.latency.all, exact: true }).click()
      await expect(panel.getByRole('status')).toContainText(strings.latency.completed)
      const badges = page.locator('[data-latency]')
      await expect(badges.filter({ hasText: /ms · IPv4/ }).first()).toBeVisible()
      const colors = () =>
        badges.evaluateAll((items) => Array.from(new Set(items.map((item) => getComputedStyle(item).backgroundColor))))
      const light = await colors()
      expect(light).toHaveLength(1)
      expect(light[0]).not.toMatch(/transparent|rgba\(0, 0, 0, 0\)/)
      await page.goto('/#/')
      const state = page.locator('.traffic-panel').getByRole('status')
      const checkPair = async () => {
        const running = state.getByText(strings.trafficOverview.runtimeStates.running, { exact: true })
        const applied = state.getByText(strings.groupPicker.syncStates.aligned, { exact: true })
        await expect(running).toBeVisible()
        await expect(applied).toBeVisible()
        await expect(page.getByText(strings.groupPicker.syncStates.aligned, { exact: true })).toHaveCount(1)
        const left = await running.boundingBox()
        const right = await applied.boundingBox()
        expect(right!.x).toBeGreaterThan(left!.x)
        expect(Math.abs(left!.y - right!.y)).toBeLessThan(1)
        expect(await applied.getAttribute('class')).toBe(await running.getAttribute('class'))
      }
      await checkPair()
      await expect(state.locator('details, summary')).toHaveCount(0)
      await expect(state).not.toContainText(
        /运行代|运行版本|最新配置|版本顺序|Active revision|Latest revision|Revision order/,
      )
      await expect(badges.filter({ hasText: /ms · IPv4/ }).first()).toBeVisible()
      await expect.poll(() => badges.count()).toBeGreaterThanOrEqual(6)
      expect(await colors()).toEqual(light)
      for (const name of ['node', 'subscription', 'diagnostics']) {
        await page.goto(`/#/?panel=${name}`)
        await page.setViewportSize({ width: 390, height: 820 })
        if (name === 'subscription')
          await page.getByRole('button', { name: strings.actions['show content'] }).first().click()
        await expect(page.getByText(strings.groupPicker.syncStates.aligned, { exact: true })).toHaveCount(0)
        await expect(badges.first()).toBeVisible()
        expect(await colors()).toEqual(light)
        await checkWidth(page)
      }
      await page.emulateMedia({ colorScheme: 'dark' })
      await expect.poll(colors).not.toEqual(light)
      const dark = await colors()
      expect(dark).toHaveLength(1)
      await page.goto('/#/')
      await checkPair()
      await expect(badges.first()).toBeVisible()
      expect(await colors()).toEqual(dark)
      await checkWidth(page)
    })
  })
}
