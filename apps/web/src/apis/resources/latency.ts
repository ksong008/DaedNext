import type { NodeLatencyProbeResponse, NodeLatencyProbeResult } from '../types'
import type { LatencyClock, NodeLatencyAPI } from './latency_result'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAPIClient } from '~/contexts'

import { setCachedNodeLatencyJob } from '../node_latency_job'
import { adaptNodeLatencyJob, nodeLatencyJobQueryOptions } from '../node_latency_job_query'
import { webQueryKeys } from '../query_cache'
import { adaptNodeLatencyProbeResults, mergeLatencySnapshot } from './latency_result'
import { useAuthenticatedQueryEnabled } from './shared'

export function useNodeLatenciesQuery(refetchIntervalMs: number, enabled = true) {
  const apiClient = useAPIClient()
  const queryEnabled = useAuthenticatedQueryEnabled(enabled)
  const queryClient = useQueryClient()

  return useQuery({
    queryKey: webQueryKeys.node.latency(),
    queryFn: async ({ signal }): Promise<NodeLatencyProbeResult[]> => {
      const data = await apiClient.get<LatencyClock & { items: NodeLatencyAPI[] }>('/nodes/latencies', undefined, {
        signal,
      })
      return mergeLatencySnapshot(
        queryClient.getQueryData<NodeLatencyProbeResult[]>(webQueryKeys.node.latency()),
        adaptNodeLatencyProbeResults(data.items, data),
      )
    },
    enabled: queryEnabled,
    placeholderData: (previousData) => previousData,
    refetchInterval: () => refetchIntervalMs,
    refetchIntervalInBackground: false,
  })
}

export function useNodeLatencyJobQuery(refetchIntervalMs: number, enabled = true) {
  const apiClient = useAPIClient()
  const queryEnabled = useAuthenticatedQueryEnabled(enabled)

  return useQuery({
    ...nodeLatencyJobQueryOptions(apiClient, refetchIntervalMs),
    refetchInterval: false,
    enabled: queryEnabled,
  })
}

const positiveID = /^[1-9]\d*$/

export function newLatencyRequestID() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) => v.toString(16).padStart(2, '0')).join('')
}

export type ProbeTarget =
  | { scope: 'selected'; ids: string[]; sourceJobId?: string }
  | { scope: 'group' | 'subscription'; id: string }
export function latencyRequest(clientRequestId: string, ids?: string[], target?: ProbeTarget) {
  if (target && target.scope !== 'selected') {
    const value = Number(target.id)
    if (!positiveID.test(target.id) || !Number.isSafeInteger(value)) throw new Error('invalid latency target')
    return { scope: target.scope, [`${target.scope}_id`]: value, client_request_id: clientRequestId }
  }
  if (target) ids = target.ids
  if (ids === undefined) return { scope: 'all', client_request_id: clientRequestId }
  const selected = ids.map((id) => (positiveID.test(id) ? Number(id) : Number.NaN))
  if (!selected.length || selected.some((id) => !Number.isSafeInteger(id) || id <= 0))
    throw new Error('invalid node selection')
  return {
    scope: 'selected',
    ids: selected,
    client_request_id: clientRequestId,
    ...(target?.sourceJobId ? { source_job_id: target.sourceJobId } : {}),
  }
}

export function useTestNodeLatenciesMutation() {
  const apiClient = useAPIClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      ids,
      target,
      clientRequestId,
      signal,
      timeoutMs,
    }: {
      clientRequestId: string
      ids?: string[]
      target?: ProbeTarget
      signal?: AbortSignal
      timeoutMs?: number
    }) => {
      const data = await apiClient.post<
        LatencyClock & {
          items: Parameters<typeof adaptNodeLatencyProbeResults>[0]
          admission: NodeLatencyProbeResponse['admission']
          job?: Parameters<typeof adaptNodeLatencyJob>[0]
        }
      >('/nodes/latencies', latencyRequest(clientRequestId, ids, target), undefined, {
        signal,
        timeoutMs,
        suppressErrorToast: true,
      })

      if (data.admission !== 'started' && data.admission !== 'existing') {
        throw new Error('invalid manual latency admission response')
      }

      const job = adaptNodeLatencyJob(data.job)
      if (!job) {
        throw new Error('manual latency admission did not return a job')
      }

      return {
        items: adaptNodeLatencyProbeResults(data.items, data),
        admission: data.admission,
        job,
      } satisfies NodeLatencyProbeResponse
    },
    onSuccess: (response) => {
      setCachedNodeLatencyJob(queryClient, response.job)
    },
  })
}

export function useCancelNodeLatencyJobMutation() {
  const apiClient = useAPIClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (jobId: string) => {
      const data = await apiClient.delete<{
        job?: Parameters<typeof adaptNodeLatencyJob>[0]
      }>('/nodes/latencies/job', { job_id: jobId })
      return adaptNodeLatencyJob(data.job)
    },
    onSuccess: (job) => {
      setCachedNodeLatencyJob(queryClient, job)
    },
  })
}
