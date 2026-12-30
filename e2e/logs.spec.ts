import { readFile } from 'node:fs/promises'
import en from '../apps/web/src/i18n/locales/en.json' with { type: 'json' }
import { expect, locales, test } from './fixtures/browser'

for (const [locale, strings] of locales) {
  test.describe(locale, () => {
    test.use({ locale })
    test('log-settings-draft', async ({ page }) => {
      await page.goto('/#/?panel=log')
      const open = page.getByRole('button', { name: strings.logs.settings, exact: true })
      await open.click()
      const dialog = page.getByRole('dialog')
      const count = dialog.getByRole('spinbutton').first()
      await expect(count).toHaveValue(/^\d+$/)
      const saved = await count.inputValue()
      await count.fill('1234')
      await dialog.getByRole('button', { name: strings.confirmModal.cancel, exact: true }).click()
      await expect(dialog).toBeHidden()
      await open.click()
      await expect(count).toHaveValue(saved)
      await count.fill('1234')
      await dialog.getByRole('button', { name: strings.confirmModal.confirm, exact: true }).click()
      await expect(dialog).toBeHidden()
      await open.click()
      await expect(count).toHaveValue('1234')
    })
  })
}

declare global {
  interface Window {
    testFeed: {
      log: (id: number) => void
      runtime: (sequence: number) => void
      delta: (sequence: number, available?: boolean) => void
      fallback: () => void
      reset: () => void
      read: () => {
        logs: number
        runtime: number
        reads: number
        max: number
        requests: { q?: string; before_id?: number }[]
      }
    }
  }
}

test.describe('synthetic streams', () => {
  test.use({ site: 'feed', locale: 'en-US' })
  test('DNS shares the overview stream and pauses while hidden', async ({ page }) => {
    const state = () => page.evaluate(() => window.testFeed.read())
    const setVisible = (visible: boolean) =>
      page.evaluate((show) => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, value: show ? 'visible' : 'hidden' })
        document.dispatchEvent(new Event('visibilitychange'))
      }, visible)
    await page.goto('/?overview')
    await expect.poll(state).toMatchObject({ runtime: 1, reads: 0 })
    const values = page.locator('.overview-dns .overview-metric > div')
    await page.evaluate(() => window.testFeed.runtime(0))
    await expect(values).toHaveText(['—', /0\s*\/ 262,144/, '0', '0'])
    await page.evaluate(() => window.testFeed.delta(262144))
    await expect(values).toHaveText([/100\s*%/, /262,144\s*\/ 262,144/, '0', '262,144'])
    await setVisible(false)
    await expect.poll(state).toMatchObject({ runtime: 0, reads: 0 })
    await setVisible(true)
    await expect.poll(state).toMatchObject({ runtime: 1, max: 1 })
    await page.evaluate(() => window.testFeed.runtime(2))
    await expect(values.last()).toHaveText('2')
    await page.evaluate(() => window.testFeed.fallback())
    await expect(values.last()).toHaveText(/^9\d\d$/)
    await setVisible(false)
    await expect.poll(state).toMatchObject({ runtime: 0 })
    const paused = (await state()).reads
    await page.waitForTimeout(1200)
    expect((await state()).reads).toBe(paused)
    await setVisible(true)
    await expect.poll(state).toMatchObject({ runtime: 1, max: 1 })
    await page.evaluate(() => window.testFeed.runtime(1000))
    await expect(values.last()).toHaveText('1,000')
    await page.evaluate(() => window.testFeed.delta(1001, false))
    await expect(values).toHaveText(['—', '—', '—', '—'])
  })

  test('deduplicate, recover live traffic, filter and clear logs', async ({ page }) => {
    // Structured log views display the event field. Plain views display the message.
    const supportsHistory = 'pause' in en.logs
    const entry = (s: string) => page.getByText(supportsHistory ? s.replaceAll('-', '') : s, { exact: true })
    const state = () => page.evaluate(() => window.testFeed.read())
    await page.goto('/')
    await expect(entry('sample-20').first()).toBeVisible()
    await expect.poll(state).toMatchObject({ logs: 1, runtime: 1 })
    await page.evaluate(() => {
      window.testFeed.runtime(1)
      window.testFeed.runtime(2)
      window.testFeed.log(21)
    })
    await expect(entry('sample-21')).toHaveCount(1)
    await expect(page.locator('#traffic')).toHaveText('2')
    const before = (await state()).reads
    await page.evaluate(() => window.testFeed.fallback())
    await expect.poll(async () => (await state()).reads).toBeGreaterThan(before)
    await page.evaluate(() => {
      window.testFeed.runtime(1000)
      window.testFeed.runtime(1001)
    })
    await expect(page.locator('#traffic')).toHaveText('1001')
    const recovered = (await state()).reads
    // Cover one full REST poll interval without reaching the stale-stream watchdog.
    await page.waitForTimeout(1200)
    expect((await state()).reads).toBe(recovered)

    if (supportsHistory) {
      await page.getByText('Pause', { exact: true }).click()
      await page.evaluate(() => window.testFeed.log(22))
      await page.getByRole('button', { name: /Resume.*1 unread/ }).click()
      await expect(entry('sample-22').first()).toBeVisible()
      await page.getByText('Earlier entries', { exact: true }).click()
      await expect(entry('sample-19').first()).toBeVisible()
    }
    const search = page.locator('input[placeholder]').first()
    await search.fill('sample-21')
    await search.press('Enter')
    await expect.poll(async () => (await state()).requests.at(-1)?.q).toBe('sample-21')
    await expect(entry('sample-21').first()).toBeVisible()
    expect((await state()).requests.every((q) => !q.q || !q.before_id)).toBe(true)
    await search.fill('')
    await search.press('Enter')
    await expect(entry('sample-20').first()).toBeVisible()

    if (supportsHistory) {
      await page.evaluate(() => window.testFeed.reset())
      await expect(entry('regenerated').first()).toBeVisible()
      await expect(entry('sample-20')).toHaveCount(0)
    }
    await page.locator('button:has(svg.lucide-trash-2)').click()
    if (supportsHistory)
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /sure|confirm/i })
        .click()
    await expect(page.getByText(/no logs/i).first()).toBeVisible()
    await expect.poll(state).toMatchObject({ logs: 1 })
    await page.evaluate(() => window.testFeed.log(47))
    await expect(entry('sample-47').first()).toBeVisible()
    expect((await state()).max).toBe(1)
  })
})

test.describe('redacted log sharing', () => {
  test.use({ site: 'feed', locale: 'en-US' })

  test('HTTP copy pastes exactly the exported entry in both modes', async ({ page }) => {
    await page.goto('/?share')
    await page.locator('article button').first().click()
    expect(await page.evaluate(() => window.isSecureContext)).toBe(false)
    await page.evaluate(() => {
      const target = document.createElement('textarea')
      target.id = 'paste'
      document.body.append(target)
    })
    const copy = page.getByRole('button', { name: en.logs.copy })
    for (const strict of [false, true]) {
      if (strict) await page.getByText(en.logs.privacy, { exact: true }).click()
      const pending = page.waitForEvent('download')
      await page.getByRole('button', { name: en.logs.export }).click()
      const file = await pending
      const text = await readFile(await file.path(), 'utf8')
      expect(text).not.toMatch(/PRIVATE|__daed|192\.0|198\.51|00:11:22/)
      const exported = JSON.parse(text)
      expect(exported.items).toHaveLength(1)
      if (strict) expect(exported.items[0].fields).toEqual({ category: 'tcp', outcome: 'ok', elapsed_ms: '561' })
      else
        expect(exported.items[0].fields).toMatchObject({
          peer: '192.*.*.*:59638',
          ip: '198.*.*.*:443',
          mac: '00:**:**:**:**:**',
          dialer: 'US node',
          sniffed: 'www.example.com',
        })
      const paste = page.locator('#paste')
      await paste.fill('')
      await copy.click()
      await expect(page.getByText(en.logs.copied).first()).toBeVisible()
      await expect(page.locator('textarea')).toHaveCount(1)
      await paste.press('Control+v')
      await expect(paste).toHaveValue(JSON.stringify(exported.items[0], null, 2))
    }
  })

  test('async clipboard success, refusal, and selected manual copy on double failure', async ({ page }) => {
    await page.goto('/?share')
    await page.locator('article button').first().click()
    const copy = page.getByRole('button', { name: en.logs.copy })
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (value: string) => {
            document.body.dataset.copied = value
          },
        },
      })
    })
    await copy.click()
    const value = await page.locator('body').getAttribute('data-copied')
    expect(value).toContain('US node')
    expect(value).not.toMatch(/PRIVATE|__daed|192\.0|198\.51|00:11:22/)
    await page.evaluate(() => {
      navigator.clipboard.writeText = async () => {
        throw new Error('denied')
      }
      document.execCommand = () => {
        document.body.dataset.fallback = (document.activeElement as HTMLTextAreaElement).value
        return true
      }
    })
    await copy.click()
    await expect(page.locator('body')).toHaveAttribute('data-fallback', value!)
    await page.evaluate(() => {
      document.execCommand = () => false
    })
    await copy.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText(en.logs.manualCopy)
    const field = dialog.getByRole('textbox')
    await expect(field).toHaveValue(value!)
    await expect(field).toBeFocused()
    expect(
      await field.evaluate(
        (input: HTMLTextAreaElement) =>
          input.readOnly && input.selectionStart === 0 && input.selectionEnd === input.value.length,
      ),
    ).toBe(true)
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })
})
