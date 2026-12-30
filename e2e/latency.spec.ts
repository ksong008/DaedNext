import type { Page } from 'playwright/test'
import { checkWidth, expect, test } from './fixtures/browser'

test.use({ site: 'feed' })

async function toggleOptions(page: Page, label: string, ...names: string[]) {
  await page.getByRole('button', { name: label, exact: true }).click()
  const menu = page.getByRole('dialog', { name: label })
  for (const name of names) await menu.getByRole('checkbox', { name, exact: true }).click()
  await menu.getByRole('button', { name: 'Done' }).click()
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const now = 1700000000
    const date = (age: number) => new Date((now - age) * 1000).toISOString()
    const clock = { server_now: now, ttl_sec: 1800 }
    const row = (id: number, age: number, ms: number | null) => ({
      id,
      testedAt: date(age),
      alive: ms !== null,
      latencyMs: ms,
      familyResults: [
        {
          family: 'ipv4',
          probeType: 'tcp',
          testedAt: date(age),
          alive: ms !== null,
          status: ms === null ? 'timeout' : 'ok',
          latencyMs: ms,
          lastSuccessMs: 77,
          lastSuccessAt: date(4000),
        },
        {
          family: 'ipv6',
          probeType: 'tcp',
          testedAt: date(age),
          alive: false,
          status: id === 1 ? 'not_applicable' : 'failed',
        },
      ],
    })
    const rows = [row(1, 2520, 142), row(2, 60, null), row(3, 20, 93)]
    if (location.hash.includes('filters')) {
      const dual = row(8, 12, null)
      dual.alive = true
      Object.assign(dual.familyResults[1], { alive: true, status: 'ok', latencyMs: 22 })
      rows.push(row(4, 4, 65), row(6, 4, 65), dual, row(10, 2000, 1), row(12, 10, 0))
    }
    const session = () => ({
      job_id: '10',
      status: 'running',
      snapshot_seq: 2,
      revision: 2,
      total: 14,
      completed: 2,
      succeeded: 1,
      failed: 1,
      saved: 2,
      failed_ids: [2],
      unfinished_ids: Array.from({ length: 12 }, (_, i) => i + 3),
      queuedAt: date(90),
    })
    let job: ReturnType<typeof session> | null = location.hash.startsWith('#idle')
      ? null
      : (JSON.parse(sessionStorage.getItem('liveJob') ?? 'null') ?? session())
    let stream: ReadableStreamDefaultController | undefined
    const posts: Record<string, unknown>[] = []
    const deletes: string[] = []
    const order: string[] = []
    let conflict = false
    const state = {
      read: () => ({ posts, deletes, order, live: !!stream }),
      busy() {
        conflict = true
      },
      disconnect() {
        stream?.close()
        stream = undefined
      },
      send(seq: number, completed: number, status = 'running', id = '10') {
        const progress = {
          ...session(),
          job_id: id,
          status,
          snapshot_seq: seq,
          revision: seq,
          completed,
          saved: completed,
          succeeded: completed - 1,
          unfinished_ids: session().unfinished_ids.slice(completed - 2),
        }
        const payload = { ...clock, job_id: id, event_seq: seq, progress, delta_results: [row(3, 0, 61)] }
        if (job && id === job.job_id && seq > job.snapshot_seq) {
          job = progress
          sessionStorage.setItem('liveJob', JSON.stringify(job))
        }
        stream?.enqueue(new TextEncoder().encode(`event: latency.progress\ndata: ${JSON.stringify(payload)}\n\n`))
      },
    }
    Object.assign(window, { latency: state })
    const original = window.fetch
    window.fetch = async (url, init) => {
      const u = new URL(String(url), location.href)
      if (!u.pathname.startsWith('/api/')) return original(url, init)
      if (u.pathname === '/api/groups') {
        const node = (id: number) => ({ id, name: `Sample ${id}`, link: '', address: '127.0.0.1', protocol: 'socks' })
        const group = {
          id: 23,
          name: 'Local',
          policy: 'random',
          policyParams: [],
          nodes: [node(1), node(2)],
          subscriptions: [{ subscriptionId: 19, matchedNodes: [2, 4, 6, 8, 10, 12].map(node), matchedCount: 6 }],
        }
        return Response.json({
          items: [
            group,
            { ...group, id: 24, nodes: [], subscriptions: [] },
            { ...group, id: 25, name: 'Second', nodes: [2, 3, 4, 7, 14].map(node), subscriptions: [] },
          ],
        })
      }
      if (u.pathname === '/api/events/latency') {
        order.push(`sse-${u.searchParams.get('after_seq')}`)
        const body = new ReadableStream({
          start(ctrl) {
            stream = ctrl
            init?.signal?.addEventListener('abort', () => {
              if (stream === ctrl) stream = undefined
            })
          },
        })
        return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } })
      }
      if (init?.method === 'POST') {
        posts.push(JSON.parse(String(init.body)))
        if (conflict) {
          job = { ...session(), job_id: '40' }
          return Response.json({ error: 'job_busy', errorCode: 'job_busy', job }, { status: 409 })
        }
        job = {
          ...session(),
          job_id: String(20 + posts.length),
          status: 'completed',
          total: 1,
          completed: 1,
          succeeded: 1,
          saved: 1,
          failed: 0,
          unfinished_ids: [],
          failed_ids: [],
        }
        return Response.json({ job, items: [], admission: 'started' })
      }
      if (init?.method === 'DELETE') {
        deletes.push(JSON.parse(String(init.body)).job_id)
        job = { ...session(), job_id: '40', status: 'cancelled', revision: 20, snapshot_seq: 20 }
        return Response.json({ job })
      }
      if (u.pathname.endsWith('/job')) {
        order.push(`get-${job?.snapshot_seq}`)
        return Response.json({ job })
      }
      order.push('rows')
      return Response.json({ ...clock, items: rows })
    }
  })
})
declare global {
  interface Window {
    latency: {
      read: () => { order: string[]; live: boolean; posts: Record<string, unknown>[]; deletes: string[] }
      busy: () => void
      disconnect: () => void
      send: (seq: number, n: number, status?: string, id?: string) => void
    }
  }
}

for (const width of [1280, 375]) {
  test(`snapshot, history, gap, reconnect and interrupted retry ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    await page.goto('/?latency')
    const status = page.getByRole('status')
    const btn = (name: string) => page.getByRole('button', { name, exact: true })
    const read = () => page.evaluate(() => window.latency.read())
    await expect(status).toContainText('Tested 2/14')
    await expect.poll(async () => (await read()).order).toContain('sse-2')
    await expect(page.getByText('1 fresh', { exact: true })).toBeVisible()
    const first = page.locator('[data-probe-node="1"]')
    await expect(first).toContainText('142 ms')
    await expect(first).toContainText('Expired')
    await expect(first).toContainText('42 min ago')
    await expect(first).toContainText('N/A')
    await expect(page.locator('[data-probe-node="2"]')).toContainText('Last success 77 ms')
    const v4 = await first.locator('[data-family="ipv4"]').boundingBox()
    const v6 = await first.locator('[data-family="ipv6"]').boundingBox()
    expect(Math.abs(v4!.y - v6!.y) > 12).toBe(width < 640)
    await checkWidth(page)
    await page.evaluate(() => {
      window.latency.send(3, 3)
      window.latency.send(3, 11)
      window.latency.send(4, 12, 'completed', '9')
    })
    await expect(status).toContainText('Tested 3/14')
    await expect(page.locator('[data-probe-node="3"]')).toContainText('61 ms')
    await page.evaluate(() => window.latency.send(5, 5))
    await expect.poll(async () => (await read()).order.join(',')).toContain('get-5,rows,sse-5')
    await expect(status).toContainText('Tested 5/14')
    await page.evaluate(() => window.latency.disconnect())
    await expect.poll(async () => (await read()).order.filter((v) => v === 'sse-5').length).toBe(2)
    await page.reload()
    await expect(status).toContainText('Tested 5/14')
    await expect.poll(async () => (await read()).order.join(',')).toContain('get-5,rows,sse-5')
    await page.evaluate(() => window.latency.send(6, 6, 'failed'))
    await expect(status).toContainText('Unfinished 8')
    await expect.poll(async () => (await read()).live).toBe(false)
    await btn(width === 375 ? 'Retry failed (1)' : 'Test unfinished (8)').click()
    await expect.poll(async () => (await read()).posts.length).toBe(1)
    expect((await read()).posts[0]).toMatchObject({
      scope: 'selected',
      source_job_id: '10',
      ids: width === 375 ? [2] : [7, 8, 9, 10, 11, 12, 13, 14],
    })
    await page.reload()
    await expect(status).toContainText('Unfinished 8')
  })
}

test('scoped actions, fresh keys, conflict and exact cancellation', async ({ page }) => {
  await page.goto('/?latency#idle')
  const btn = (name: string) => page.getByRole('button', { name, exact: true })
  const read = () => page.evaluate(() => window.latency.read())
  await expect(page.locator('[data-probe-node] button')).toHaveCount(0)
  await page.locator('[data-probe-node="1"] input').check()
  await btn('Test selected (1)').click()
  await btn('Clear selection').click()
  await page.locator('[data-probe-node="2"] input').check()
  await page.locator('[data-probe-node="3"] input').check()
  await btn('Test selected (2)').click()
  await toggleOptions(page, 'Choose group', 'Local')
  await btn('Test filtered (7)').click()
  await toggleOptions(page, 'Choose group', 'Local')
  await toggleOptions(page, 'Choose subscription', 'Sample feed')
  await btn('Test filtered (7)').click()
  await btn('Clear filters').click()
  await expect.poll(async () => (await read()).posts.length).toBe(4)
  const { posts } = await read()
  expect(posts).toMatchObject([
    { scope: 'selected', ids: [1] },
    { scope: 'selected', ids: [2, 3] },
    { scope: 'group', group_id: 23 },
    { scope: 'subscription', subscription_id: 19 },
  ])
  expect(new Set(posts.map((p) => p.client_request_id)).size).toBe(4)
  await page.evaluate(() => window.latency.busy())
  await btn('Test all (14)').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(btn('View progress')).toBeVisible()
  await expect(btn('Back')).toBeVisible()
  expect((await read()).deletes).toEqual([])
  await btn('Stop current job').click()
  await expect.poll(async () => (await read()).deletes).toEqual(['40'])
  await expect(page.getByRole('status')).toContainText('Cancelled')
})

for (const width of [390, 1366]) {
  test(`subscription and group intersection, stable ranks and admission ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 })
    await page.goto('/?latency#idle-filters')
    const sub = page.getByLabel('Choose subscription')
    const group = page.getByLabel('Choose group')
    const btn = (name: string) => page.getByRole('button', { name, exact: true })
    const ids = () =>
      page.locator('[data-probe-node]').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-probe-node')))
    await expect(sub).toBeVisible()
    expect((await sub.boundingBox())!.x).toBeLessThan((await group.boundingBox())!.x)
    await toggleOptions(page, 'Choose subscription', 'Sample feed')
    await expect.poll(ids).toEqual(['12', '8', '4', '6', '2', '10', '14'])
    await page.locator('[data-probe-node="14"] input').check()
    await expect(btn('Test selected (1)')).toBeVisible()
    await toggleOptions(page, 'Choose group', 'Local')
    await expect.poll(ids).toEqual(['12', '8', '4', '6', '2', '10'])
    await expect(btn('Test filtered (6)')).toBeEnabled()
    await page.getByLabel('All statuses').selectOption('stale')
    await expect.poll(ids).toEqual(['10'])
    await page.getByLabel('All statuses').selectOption('ok')
    await expect.poll(ids).toEqual(['12', '8', '4', '6'])
    await page.getByLabel('All statuses').selectOption('')
    await page.getByLabel('Sort order').selectOption('desc')
    await expect.poll(ids).toEqual(['4', '6', '8', '12', '2', '10'])
    await btn('Test filtered (6)').click()
    await expect.poll(() => page.evaluate(() => window.latency.read().posts.length)).toBe(1)
    expect(await page.evaluate(() => window.latency.read().posts[0])).toMatchObject({
      scope: 'selected',
      ids: [4, 6, 8, 12, 2, 10],
    })
    await page.getByRole('searchbox').fill('Sample 1')
    await expect.poll(ids).toEqual(['12', '10'])
    await toggleOptions(page, 'Choose group', 'Local', 'Empty')
    await expect.poll(ids).toEqual([])
    await expect(btn('Test filtered (0)')).toBeDisabled()
    await expect(page.getByText('No matching nodes')).toBeVisible()
    await checkWidth(page)
    await btn('Clear filters').click()
    await expect(page.locator('[data-probe-node]')).toHaveCount(14)
    await checkWidth(page)
  })
}

for (const width of [375, 1366]) {
  test(`multi-select unions, intersection, deduplication and missing sources ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 810 })
    await page.goto('/?latency#idle')
    const btn = (name: string) => page.getByRole('button', { name, exact: true })
    const post = async (n: number, expected: number[]) => {
      await btn(`Test filtered (${expected.length})`).click()
      await expect.poll(() => page.evaluate(() => window.latency.read().posts.length)).toBe(n)
      const body = await page.evaluate(() => window.latency.read().posts.at(-1))
      expect(body).toMatchObject({ scope: 'selected', ids: expected })
    }
    await toggleOptions(page, 'Choose subscription', 'Sample feed', 'Second feed')
    await post(1, [3, 1, 2, 4, 5, 6, 8, 10, 12, 14])
    await toggleOptions(page, 'Choose group', 'Local', 'Second')
    await post(2, [3, 1, 2, 4, 6, 8, 10, 12, 14])
    await btn('Choose subscription').click()
    const menu = page.getByRole('dialog', { name: 'Choose subscription' })
    await expect(menu.getByRole('checkbox', { name: 'Second feed' })).toBeChecked()
    await menu.getByRole('button', { name: 'Clear selection' }).click()
    await page.keyboard.press('Escape')
    await post(3, [3, 1, 2, 4, 6, 7, 8, 10, 12, 14])
    await toggleOptions(page, 'Choose group', 'Missing')
    await expect(btn('Test filtered (0)')).toBeDisabled()
    await checkWidth(page)
    await btn('Clear filters').click()
    await expect(btn('Test all (14)')).toBeEnabled()
  })
}
