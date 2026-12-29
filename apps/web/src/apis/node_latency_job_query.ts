import type { APIClientInterface } from './client'
import type { NodeLatencyJob, NodeLatencyJobView } from './types'

import { queryOptions } from '@tanstack/react-query'

import { latestLatencyView, nodeLatencyJobRefetchInterval } from './node_latency_job'
import { webQueryKeys } from './query_cache'

export interface NodeLatencyJobAPI {
  snapshot_seq?: number
  recovered?: boolean
  failed_ids?: number[]
  unfinished_ids?: number[]
  partial?: number
  timeouts?: number
  id?: number
  job_id?: string
  revision?: number
  unfinished?: number
  saved?: number
  status: string
  total: number
  completed: number
  succeeded: number
  failed: number
  queuedAt: string
  startedAt?: string | null
  finishedAt?: string | null
  message?: string | null
}

export function adaptNodeLatencyJob(job?: NodeLatencyJobAPI | null): NodeLatencyJob | null {
  if (!job || (!job.job_id && job.id === undefined)) return null
  return {
    id: job.job_id ?? String(job.id),
    revision: job.revision,
    snapshotSeq: job.snapshot_seq,
    recovered: job.recovered,
    failedIds: job.failed_ids?.map(String),
    unfinishedIds: job.unfinished_ids?.map(String),
    partial: job.partial,
    timeouts: job.timeouts,
    unfinished: job.unfinished,
    saved: job.saved,
    status: job.status,
    total: job.total,
    completed: job.completed,
    succeeded: job.succeeded,
    failed: job.failed,
    queuedAt: job.queuedAt,
    startedAt: job.startedAt ?? null,
    finishedAt: job.finishedAt ?? null,
    message: job.message ?? null,
  }
}

export function nodeLatencyJobQueryOptions(apiClient: APIClientInterface, refetchIntervalMs: number) {
  return queryOptions({
    queryKey: webQueryKeys.node.latencyJob(),
    queryFn: async ({ signal }): Promise<NodeLatencyJobView> => {
      const data = await apiClient.get<{ job?: NodeLatencyJobAPI | null }>('/nodes/latencies/job', undefined, {
        signal,
      })
      return { job: adaptNodeLatencyJob(data.job) }
    },
    structuralSharing: (oldData, next) =>
      latestLatencyView(oldData as NodeLatencyJobView | undefined, next as NodeLatencyJobView),
    placeholderData: (previousData) => previousData,
    refetchInterval: (query) => nodeLatencyJobRefetchInterval(query.state.data?.job, refetchIntervalMs),
    refetchIntervalInBackground: false,
    refetchOnMount: 'always',
    refetchOnReconnect: 'always',
  })
}
