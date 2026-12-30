import dashboard from '../apps/web/package.json' with { type: 'json' }
import { checkWidth, expect, locales, test } from './fixtures/browser'

for (const [locale, strings] of locales) {
  const words = strings.groupPicker
  test.describe(locale, () => {
    test.use({ locale })
    test('dashboard version matches the package on setup and in the sidebar', async ({ page }) => {
      const version = `v${dashboard.version}`
      await page.setViewportSize({ width: 1366, height: 860 })
      await page.goto('/#/setup')
      await expect(page.getByText(`DAE / NEXT · ${version}`, { exact: true })).toBeVisible()
      await page.goto('/#/')
      const value = page
        .locator('dt')
        .filter({ hasText: /^DaedNext$/ })
        .locator('+ dd')
      await expect(value).toBeVisible()
      await expect(value).toHaveText(version)
      await expect(value).toHaveAttribute('title', version)
    })
    test('setup', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto('/#/setup')
      await expect(page.locator('form input').first()).toBeVisible()
      await expect(page.locator('form button').first()).toBeVisible()
      await checkWidth(page)
    })
    test('latency diagnostics in the workspace', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto('/#/')
      const panel = page.getByTestId('latency-panel')
      await expect(panel).toHaveCount(0)
      await page.locator('.shell-mobile-nav').getByRole('button', { name: strings.latency.nav, exact: true }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(strings.latency.panel)
      await expect(panel.getByRole('searchbox')).toBeVisible()
      await panel.getByRole('button', { name: strings.latency.all.replace('{{n}}', '14'), exact: true }).click()
      await expect(panel.getByRole('status')).toContainText(strings.latency.completed)
      await expect(panel.locator('[data-family="ipv4"]').first()).toContainText('ms')
      await expect(panel.locator('[data-family="ipv4"]').first()).not.toContainText(strings.latency.stale)
      await expect(panel.locator('[data-probe-node]')).toHaveCount(14)
      await checkWidth(page)
      await page.goto('/#/?panel=node')
      await expect(panel).toHaveCount(0)
      await page.goto('/#/?panel=diagnostics')
      await expect(panel.getByRole('status')).toContainText(strings.latency.completed)
      await checkWidth(page)
    })
    test('shows DNS metrics alongside system metrics only on the overview', async ({ page }) => {
      await page.goto('/#/')
      const dns = page.locator('.overview-dns .overview-metric')
      const labels = strings.trafficOverview
      await expect(dns.locator('p')).toHaveText([
        labels.dnsHitRate,
        labels.dnsEntries,
        labels.dnsEvictions,
        labels.dnsUpstream,
      ])
      await expect(dns.locator('div')).toHaveText([/75\.1\s*%/, /412\s*\/ 16,384/, '18', '1,253'])
      for (const width of [1366, 1024, 768, 640, 390, 320]) {
        await page.setViewportSize({ width, height: 860 })
        await checkWidth(page)
        const boxes = await dns.evaluateAll((nodes) =>
          nodes.map((node) => {
            const { x, y } = node.getBoundingClientRect()
            const title = node.querySelector('p')!
            return { x, y, overflow: node.scrollWidth > node.clientWidth || title.scrollWidth > title.clientWidth + 1 }
          }),
        )
        expect(boxes.every((box) => !box.overflow)).toBe(true)
        expect(new Set(boxes.map((box) => box.x)).size).toBe(width >= 1024 ? 1 : width >= 640 ? 4 : 2)
        expect(new Set(boxes.map((box) => box.y)).size).toBe(width >= 1024 ? 4 : width >= 640 ? 1 : 2)
      }
      await page.goto('/#/?panel=dns')
      await expect(dns).toHaveCount(0)
    })
    test('overview-width-768', async ({ page }) => {
      await page.setViewportSize({ width: 768, height: 860 })
      await page.emulateMedia({ colorScheme: 'dark' })
      await page.goto('/#/')
      await expect(page.getByRole('button', { name: words.editGroupResources, exact: true }).first()).toBeVisible()
      await page.evaluate(async () => {
        await document.fonts.ready
      })
      await checkWidth(page)
    })
    test('resize and open transfer menu', async ({ page }) => {
      await page.setViewportSize({ width: 1366, height: 860 })
      await page.goto('/#/')
      await expect(page.getByRole('button', { name: words.editGroupResources, exact: true }).first()).toBeVisible()
      const transfer = page.getByRole('button', { name: strings.shell.transfer, exact: true })
      await expect(transfer).toBeVisible()
      await expect(transfer.getByText(strings.shell.transfer, { exact: true })).toBeVisible()
      for (const width of [810, 775, 768, 390, 768]) {
        await page.setViewportSize({ width, height: 860 })
        await expect(transfer).toBeVisible()
        await checkWidth(page)
      }
      await expect(transfer.getByText(strings.shell.transfer, { exact: true })).toBeHidden()
      await page.evaluate(async () => {
        await document.fonts.ready
      })
      await checkWidth(page)
      await transfer.click()
      await expect(page.getByRole('menu')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('menu')).toBeHidden()
      await page.setViewportSize({ width: 1366, height: 860 })
      await expect(transfer.getByText(strings.shell.transfer, { exact: true })).toBeVisible()
    })
  })
}
