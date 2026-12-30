import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { Toaster } from 'sonner'
import { useTrafficOverviewQuery } from '~/apis/resources/runtime'
import { TooltipProvider } from '~/components/ui/tooltip'
import { APIClientProvider } from '~/contexts'
import { i18n, i18nInit } from '~/i18n'
import { LogResource } from '~/pages/Orchestrate/Logs'
import { TrafficOverviewIsland } from '~/pages/Orchestrate/TrafficOverviewIsland'
import { endpointURLAtom, tokenAtom } from '~/store'
import '~/index.css'
import '~/console.css'

const streams = new Map()
const requests = []
let generation = 1
const entry = (id, message = `sample-${id}`) => ({
  id,
  ts: new Date().toISOString(),
  message,
  level: 'info',
  fields: { event: message.replaceAll('-', '') },
})
const runtime = (n) => ({
  sequence: n,
  activeConnections: n,
  dnsCache: {
    entries: n,
    entryLimit: 262144,
    firstHits: n,
    firstMisses: 0,
    capacityEvictions: 0,
    upstreamExchanges: n,
  },
  updatedAt: new Date().toISOString(),
  uploadRate: '0',
  downloadRate: '0',
  uploadTotal: '0',
  downloadTotal: '0',
  samples: [],
})
let items = [entry(20)]
if (location.search === '?share') {
  items[0].fields = {
    category: 'tcp',
    event: 'tcp_connection_finished',
    outcome: 'ok',
    stage: 'close',
    elapsed_ms: '561',
    peer: '192.0.2.33:59638',
    ip: '198.51.100.7:443',
    mac: '00:11:22:33:44:55',
    dialer: '__daed_node_725',
    sniffed: 'www.example.com',
    outbound: 'ai',
    detail: 'PRIVATE',
  }
}
let reads = 0
let max = 0
const client = {
  async get(path, args = {}) {
    if (path === '/runtime/log-level') return { level: 'info' }
    if (path === '/logs/settings') return { maxEntries: 500, maxBytes: 4194304 }
    if (path === '/runtime/overview') {
      reads++
      return runtime(900 + reads)
    }
    if (path === '/logs') {
      requests.push({ ...args })
      const rows = args.before_id ? [entry(19)] : items.filter((e) => e.message.includes(args.q || ''))
      return {
        items: rows,
        droppedCount: 0,
        visibleCount: rows.length,
        latestId: items.at(-1)?.id ?? 0,
        earliestId: 1,
        generation: String(generation),
        nextBeforeId: rows.length ? rows[0].id : null,
      }
    }
    throw new Error('unexpected API method')
  },
  async delete(path) {
    if (path !== '/logs') throw new Error('unexpected delete')
    items = []
    generation++
    return { cleared: true }
  },
}
// Exercise the real stream decoder with in-memory SSE frames.
const original = window.fetch
window.fetch = async (url, init) => {
  const { pathname } = new URL(url, location.href)
  if (!['/api/events/runtime', '/api/events/logs'].includes(pathname)) return original(url, init)
  const key = pathname.split('/').at(-1)
  const body = new ReadableStream({
    start(ctrl) {
      const active = streams.get(key) || new Set()
      active.add(ctrl)
      streams.set(key, active)
      max = Math.max(max, active.size)
      init.signal.addEventListener(
        'abort',
        () => {
          active.delete(ctrl)
        },
        { once: true },
      )
    },
  })
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
}
const send = (key, event, val) => {
  for (const stream of streams.get(key) ?? [])
    stream.enqueue(new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(val)}\n\n`))
}
const query = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })
window.testFeed = {
  log(id) {
    const value = entry(id)
    items.push(value)
    // Replay the same event as a reconnect could do.
    send('logs', 'log.entry', value)
    send('logs', 'log.entry', value)
  },
  reset() {
    generation++
    items = [entry(1, 'regenerated')]
    send('logs', 'log.reset', {})
  },
  runtime(n) {
    send('runtime', 'runtime.overview', runtime(n))
  },
  delta(n, available = true) {
    const frame = runtime(n)
    if (!available) frame.dnsCache = null
    send('runtime', 'runtime.overview.delta', frame)
  },
  fallback() {
    send('runtime', 'runtime.error', {})
  },
  read() {
    return { requests, max, reads, logs: streams.get('logs')?.size || 0, runtime: streams.get('runtime')?.size || 0 }
  },
}
function Traffic() {
  const result = useTrafficOverviewQuery(60, 60)
  return <output id="traffic">{result.data?.activeConnections}</output>
}
endpointURLAtom.set(`${location.origin}/api`)
tokenAtom.set('fixture')
async function mount() {
  await i18nInit()
  await i18n.changeLanguage('en')
  createRoot(document.getElementById('root')).render(
    <QueryClientProvider client={query}>
      <APIClientProvider client={client}>
        <TooltipProvider>
          {location.search === '?overview' ? (
            <TrafficOverviewIsland configStatus="aligned" />
          ) : (
            <>
              <Traffic />
              <div style={{ height: 700 }}>
                <Toaster />
                <LogResource nodes={[{ id: '725', name: 'US node' }]} subscriptionNodes={[]} subscriptions={[]} />
              </div>
            </>
          )}
        </TooltipProvider>
      </APIClientProvider>
    </QueryClientProvider>,
  )
}
if (location.search === '?latency') void import('./latency.jsx').then((m) => m.mountLatency())
else void mount()
