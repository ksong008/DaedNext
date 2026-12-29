import type { QueryClient } from '@tanstack/react-query'

import type { NodeLatencyJob, NodeLatencyJobView } from './types'

import { webQueryKeys } from './query_cache'

const decimalId = /^\d+$/
const ACTIVE_NODE_LATENCY_JOB_STATUSES = new Set(['queued', 'running', 'cancelling', 'finalizing'])

export function isNodeLatencyJobActive(job?: NodeLatencyJob | null) {
  return !!job && ACTIVE_NODE_LATENCY_JOB_STATUSES.has(job.status)
}

export function nodeLatencyJobRefetchInterval(job: NodeLatencyJob | null | undefined, intervalMs: number) {
  return isNodeLatencyJobActive(job) ? intervalMs : false
}

export function setCachedNodeLatencyJob(queryClient: QueryClient, job: NodeLatencyJob | null) {
  queryClient.setQueryData<NodeLatencyJobView>(webQueryKeys.node.latencyJob(), (previous) =>
    latestLatencyView(previous, { job }),
  )
}

export function latestLatencyView(previous: NodeLatencyJobView | undefined, incoming: NodeLatencyJobView) {
  const old = previous?.job
  const next = incoming.job
  if (old && next && previous) {
    if (old.id === next.id) {
      if (!isNodeLatencyJobActive(old) && (old.snapshotSeq || isNodeLatencyJobActive(next))) return previous
      // On daemon restart the last durable running snapshot can predate live events.
      if (next.recovered && next.status === 'failed') return incoming
      if ((old.snapshotSeq ?? 0) > (next.snapshotSeq ?? 0) || (old.revision ?? 0) > (next.revision ?? 0))
        return previous
    } else if (decimalId.test(old.id) && decimalId.test(next.id) && BigInt(old.id) > BigInt(next.id)) return previous
  }
  if (old?.snapshotSeq && !next && previous) return previous
  return incoming
}
