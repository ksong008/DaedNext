import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { APIClient } from '~/apis/client'
import { webQueryKeys } from '~/apis/query_cache'
import { useNodeLatenciesQuery } from '~/apis/resources/latency'
import { APIClientProvider } from '~/contexts'
import { i18n, i18nInit } from '~/i18n'
import { LatencyConflict, LatencyPanel, useRankedLatencies } from '~/pages/Orchestrate/LatencyPanel'
import { useManualLatencyJob } from '~/pages/Orchestrate/useManualLatencyJob'

const query = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })
const api = new APIClient(`${location.origin}/api`, 'fixture')
const nodes = Array.from({ length: 14 }, (_, i) => ({
  id: String(i + 1),
  name: `Sample ${i + 1}`,
  subscriptionID: i % 2 ? '19' : i < 6 ? '20' : null,
}))
function Diagnostics() {
  const { data } = useNodeLatenciesQuery(60000)
  const { rows, now } = useRankedLatencies(data)
  const probe = useManualLatencyJob({
    fallbackTotal: nodes.length,
    onTerminal: () => query.invalidateQueries({ queryKey: webQueryKeys.node.latency() }),
    onProbeResults: () => {},
  })
  return (
    <>
      <LatencyConflict probe={probe} onView={() => {}} />
      <LatencyPanel
        nodes={nodes}
        results={rows}
        now={now}
        probe={probe}
        groups={[
          { id: '23', name: 'Local' },
          { id: '24', name: 'Empty' },
          { id: '25', name: 'Second' },
          { id: '26', name: 'Missing' },
        ]}
        subscriptions={[
          { id: '19', tag: 'Sample feed' },
          { id: '20', tag: 'Second feed' },
        ]}
      />
    </>
  )
}
export async function mountLatency() {
  await i18nInit()
  await i18n.changeLanguage('en')
  createRoot(document.getElementById('root')).render(
    <QueryClientProvider client={query}>
      <APIClientProvider client={api}>
        <Diagnostics />
      </APIClientProvider>
    </QueryClientProvider>,
  )
}
