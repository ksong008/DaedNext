import type { NodeLatencyJobAPI } from '../node_latency_job_query'
import type { NodeLatencyJobView, NodeLatencyProbeResult } from '../types'
import type { LatencyClock, NodeLatencyAPI } from './latency_result'
import { useStore } from '@nanostores/react'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useAPIClient } from '~/contexts'
import { usePageVisible } from '~/hooks/usePageVisible'
import { isMockMode } from '~/mocks'
import { endpointURLAtom, tokenAtom } from '~/store'
import { buildEventStreamURL, subscribeEventStream } from '../event_stream'
import { isNodeLatencyJobActive, setCachedNodeLatencyJob } from '../node_latency_job'
import { adaptNodeLatencyJob } from '../node_latency_job_query'
import { webQueryKeys } from '../query_cache'
import { adaptNodeLatencyProbeResults } from './latency_result'

interface Frame extends LatencyClock {
  job_id: string
  event_seq: number
  progress: NodeLatencyJobAPI
  delta_results: NodeLatencyAPI[]
}

export function useLatencyEvents(id?: string) {
  const client = useQueryClient()
  const api = useAPIClient()
  const visible = usePageVisible()
  const endpoint = useStore(endpointURLAtom)
  const token = useStore(tokenAtom)
  useEffect(() => {
    if (!id || !visible || !token || isMockMode()) return
    const current = () => client.getQueryData<NodeLatencyJobView>(webQueryKeys.node.latencyJob())?.job
    const queryKey = webQueryKeys.node.latency()
    let seq = 0
    const close = subscribeEventStream({
      token,
      completeFramesOnly: true,
      retryDelayMs: 500,
      url: () => buildEventStreamURL(endpoint, '/events/latency', { job_id: id, after_seq: seq }),
      async beforeConnect(signal) {
        const snapshot = await api.get<{ job?: NodeLatencyJobAPI }>('/nodes/latencies/job', undefined, {
          signal,
          suppressErrorToast: true,
        })
        if (signal.aborted || current()?.id !== id) return false
        const job = adaptNodeLatencyJob(snapshot.job)
        setCachedNodeLatencyJob(client, job)
        if (!job || job.id !== id || !isNodeLatencyJobActive(job)) return false
        seq = job.snapshotSeq ?? 0
        if (!seq) throw new Error('Missing snapshot sequence')
        // Fetch rows after the cursor so writes in between are replayed, never skipped.
        await client.cancelQueries({ queryKey, exact: true })
        const rows = await api.get<LatencyClock & { items: NodeLatencyAPI[] }>('/nodes/latencies', undefined, {
          signal,
          suppressErrorToast: true,
        })
        if (signal.aborted || current()?.id !== id || !isNodeLatencyJobActive(current())) return false
        client.setQueryData(queryKey, adaptNodeLatencyProbeResults(rows.items, rows))
        return true
      },
      onMessage({ event, data }) {
        const job = current()
        if (!job || job.id !== id || !isNodeLatencyJobActive(job)) {
          close()
          return
        }
        if (event === 'latency.reset') {
          close.restart()
          return
        }
        if (event !== 'latency.progress') return
        const frame: Frame = JSON.parse(data)
        if (frame.job_id !== id || frame.event_seq <= seq) return
        const next = adaptNodeLatencyJob(frame.progress)
        if (
          frame.event_seq !== seq + 1 ||
          !next ||
          next.id !== id ||
          next.snapshotSeq !== frame.event_seq ||
          !Array.isArray(frame.delta_results)
        ) {
          close.restart()
          return
        }
        seq = frame.event_seq
        // A concurrent cancel or focus refetch may already have advanced the
        // job cache. Keep replaying its missing committed rows in cursor order.
        const delta = adaptNodeLatencyProbeResults(frame.delta_results, frame)
        const seen = new Set(delta.map((row) => row.id))
        next.unfinishedIds ??= job.unfinishedIds?.filter((member) => !seen.has(member))
        next.failedIds ??= job.failedIds
        if (delta.length) {
          void client.cancelQueries({ queryKey, exact: true }, { revert: false })
          client.setQueryData<NodeLatencyProbeResult[]>(queryKey, (old = []) => {
            const rows = new Map(old.map((row) => [row.id, row]))
            for (const row of delta) rows.set(row.id, row)
            return [...rows.values()]
          })
        }
        setCachedNodeLatencyJob(client, next)
        if (!isNodeLatencyJobActive(next)) close()
      },
    })
    return close
  }, [api, client, endpoint, id, token, visible])
}
