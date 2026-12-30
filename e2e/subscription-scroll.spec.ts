import { checkWidth, expect, test } from './fixtures/browser'

for (const [width, height, motion] of [
  [1280, 660, 'no-preference'],
  [375, 680, 'reduce'],
  [375, 468, 'no-preference'],
] as const) {
  test(`expanding the last subscription reveals the first node at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: motion })
    await page.goto('/#/?panel=subscription')
    const last = page.getByTestId('subscription-card').last()
    const trigger = last.locator('[data-slot="accordion-trigger"]')
    await expect(trigger).toBeVisible()
    await trigger.evaluate((button) => button.scrollIntoView({ block: 'end' }))
    if (width > 768) {
      await trigger.click()
    } else {
      await trigger.focus()
      await page.keyboard.press('Enter')
    }
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await expect(last.locator('[data-rfd-draggable-id]').first()).toBeVisible()
    await expect
      .poll(() =>
        last.evaluate((card) => {
          const list = card.parentElement!.getBoundingClientRect()
          const header = document.querySelector('.console-header')!.getBoundingClientRect()
          const nav = document.querySelector('.shell-mobile-nav')!.getBoundingClientRect()
          const top = Math.max(header.bottom, list.top)
          const bottom = Math.min(innerHeight, nav.height ? nav.top : innerHeight, list.bottom)
          const button = card.querySelector('[data-slot="accordion-trigger"]')!.getBoundingClientRect()
          const content = card.querySelector('[data-slot="accordion-content"]')!.getBoundingClientRect()
          const first = card.querySelector('[data-rfd-draggable-id]')!.getBoundingClientRect()
          const end = content.bottom - button.top <= bottom - top ? content.bottom : first.bottom
          return button.top >= top - 1 && first.bottom <= content.bottom + 1 && end <= bottom + 1
        }),
      )
      .toBe(true)
    await expect(trigger).toBeFocused()
    await checkWidth(page)
  })
}

test('opening a fully visible subscription leaves both scroll positions unchanged', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1024 })
  await page.goto('/#/?panel=subscription')
  const first = page.getByTestId('subscription-card').first()
  const trigger = first.locator('[data-slot="accordion-trigger"]')
  await expect(trigger).toBeVisible()
  const position = () => first.evaluate((card) => [scrollY, card.parentElement!.scrollTop])
  const before = await position()
  await trigger.click()
  await expect(first.locator('[data-rfd-draggable-id]').first()).toBeVisible()
  await expect(first.getByText('Tokyo-Premium-01')).toBeInViewport({ ratio: 1 })
  expect(await position()).toEqual(before)
})

test('collapsing during the opening animation cancels the pending scroll', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 660 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/#/?panel=subscription')
  const last = page.getByTestId('subscription-card').last()
  const trigger = last.locator('[data-slot="accordion-trigger"]')
  await trigger.evaluate((button) => button.scrollIntoView({ block: 'end' }))
  const position = () => last.evaluate((card) => [scrollY, card.parentElement!.scrollTop])
  const before = await position()
  const clickTrigger = () =>
    trigger.evaluate((button) => {
      if (!(button instanceof HTMLButtonElement)) throw new Error('Expected an accordion button')
      button.click()
    })
  await clickTrigger()
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await clickTrigger()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await expect(last.locator('[data-rfd-draggable-id]').first()).toHaveCount(0)
  expect(await position()).toEqual(before)
})
