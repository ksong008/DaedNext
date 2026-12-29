import type { Page } from 'playwright/test'
import { existsSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import process from 'node:process'
import { test as base, expect } from 'playwright/test'
import en from '../../apps/web/src/i18n/locales/en.json' with { type: 'json' }
import zh from '../../apps/web/src/i18n/locales/zh-Hans.json' with { type: 'json' }

export { expect }
export const locales = [
  ['zh-CN', zh],
  ['en-US', en],
] as const

export const test = base.extend<{ site: 'mock' | 'feed' }>({
  site: 'mock',
  page: async ({ page, context, baseURL, site }, run) => {
    const build = process.env.DAED_E2E_BUILD
    if (!build) throw new Error('Missing Playwright build')
    const dist = resolve(build, site)
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))
    await context.routeWebSocket('**/*', (socket) => {
      errors.push('Unexpected WebSocket')
      void socket.close()
    })
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      if (url.hostname === 'avatars.githubusercontent.com' && route.request().resourceType() === 'image')
        return route.fulfill({
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"/>',
        })
      const file = resolve(dist, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1)))
      if (url.origin !== baseURL || !file.startsWith(dist + sep) || !existsSync(file)) {
        errors.push(`Blocked request: ${url.pathname}`)
        return route.abort()
      }
      return route.fulfill({ path: file })
    })
    await run(page)
    expect(errors).toEqual([])
  },
})

export async function checkWidth(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
}
