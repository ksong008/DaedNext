import type { ManualLatencyProbeProgress } from './manual_latency'
import type { NodeLatencyJob, NodeLatencyJobView, NodeLatencyProbeResponse, NodeLatencyProbeResult } from '~/apis'

import type { ProbeTarget } from '~/apis/resources/latency'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { toast } from 'sonner'
import {
  isNodeLatencyJobActive,
  useCancelNodeLatencyJobMutation,
  useNodeLatencyJobQuery,
  useTestNodeLatenciesMutation,
} from '~/apis'
import { APIResponseError } from '~/apis/client'
import { setCachedNodeLatencyJob } from '~/apis/node_latency_job'
import { adaptNodeLatencyJob } from '~/apis/node_latency_job_query'
import { webQueryKeys } from '~/apis/query_cache'
import { newLatencyRequestID } from '~/apis/resources/latency'
import { useLatencyEvents } from '~/apis/resources/useLatencyEvents'
import { useAPIClient } from '~/contexts'
import { manualLatencyProgressFromJob, ManualLatencyTerminalTracker } from './manual_latency'

const MANUAL_LATENCY_START_TIMEOUT_MS = 8_000
const MANUAL_LATENCY_JOB_REFETCH_INTERVAL_MS = 500

type ManualLatencyAdmissionState = 'idle' | 'starting' | 'running' | 'cancelling'

interface UseManualLatencyJobOptions {
  fallbackTotal: number
  onProbeResults: (results: NodeLatencyProbeResult[]) => void
  onTerminal: () => void
}

function admissionStateFromJob(job: NodeLatencyJob): ManualLatencyAdmissionState {
  return job.status === 'cancelling' ? 'cancelling' : 'running'
}

export function useManualLatencyJob({ fallbackTotal, onProbeResults, onTerminal }: UseManualLatencyJobOptions) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const apiClient = useAPIClient()
  const requestKeyRef = useRef<string | null>(null)
  const recover = useCallback(
    async (key: string) => {
      const data = await apiClient.get<{ job?: Parameters<typeof adaptNodeLatencyJob>[0] }>(
        '/nodes/latencies/job',
        { client_request_id: key },
        { suppressErrorToast: true },
      )
      return adaptNodeLatencyJob(data.job)
    },
    [apiClient],
  )
  const startMutation = useTestNodeLatenciesMutation()
  const cancelMutation = useCancelNodeLatencyJobMutation()
  const { data: jobData, refetch: refetchJob } = useNodeLatencyJobQuery(MANUAL_LATENCY_JOB_REFETCH_INTERVAL_MS, true)
  const [pendingProgress, setPendingProgress] = useState<ManualLatencyProbeProgress | null>(null)
  const admissionStateRef = useRef<ManualLatencyAdmissionState>('idle')
  const startAbortRef = useRef<AbortController | null>(null)
  const startRequestRef = useRef<Promise<NodeLatencyProbeResponse> | null>(null)
  const cancellationRequestedRef = useRef(false)
  const terminalTrackerRef = useRef(new ManualLatencyTerminalTracker())

  useEffect(() => {
    return () => {
      startAbortRef.current?.abort(new Error('manual latency page owner retired'))
      startAbortRef.current = null
      startRequestRef.current = null
      terminalTrackerRef.current = new ManualLatencyTerminalTracker()
    }
  }, [])

  const getCachedJob = useCallback(
    () => queryClient.getQueryData<NodeLatencyJobView>(webQueryKeys.node.latencyJob())?.job ?? null,
    [queryClient],
  )

  const refetchCanonicalJob = useCallback(async () => {
    const result = await refetchJob({ throwOnError: true })
    return result.data?.job ?? null
  }, [refetchJob])

  const canonicalJob = jobData?.job ?? null
  useLatencyEvents(isNodeLatencyJobActive(canonicalJob) ? canonicalJob?.id : undefined)
  const [conflict, setConflict] = useState<NodeLatencyJob | null>(null)
  const canonicalProgress = useMemo(
    () => (isNodeLatencyJobActive(canonicalJob) ? manualLatencyProgressFromJob(canonicalJob, fallbackTotal) : null),
    [canonicalJob, fallbackTotal],
  )
  const progress = useMemo(() => {
    if (!canonicalProgress) return pendingProgress
    if (
      pendingProgress?.state === 'cancelling' &&
      (!pendingProgress.jobId || pendingProgress.jobId === canonicalProgress.jobId)
    ) {
      return { ...canonicalProgress, state: 'cancelling' as const }
    }
    return canonicalProgress
  }, [canonicalProgress, pendingProgress])

  useEffect(() => {
    if (jobData === undefined) return

    const job = jobData.job
    const shouldRefreshDependentViews = terminalTrackerRef.current.shouldRefresh(job)
    if (job && isNodeLatencyJobActive(job)) {
      admissionStateRef.current = admissionStateFromJob(job)
      return
    }

    admissionStateRef.current = 'idle'
    if (shouldRefreshDependentViews) onTerminal()
  }, [jobData, onTerminal])

  const start = useCallback(
    async (target?: ProbeTarget) => {
      const cachedJob = getCachedJob()
      if (
        startRequestRef.current ||
        cancellationRequestedRef.current ||
        admissionStateRef.current !== 'idle' ||
        isNodeLatencyJobActive(cachedJob) ||
        fallbackTotal <= 0
      ) {
        return
      }

      const key = newLatencyRequestID()
      requestKeyRef.current = key
      const startAbort = new AbortController()
      admissionStateRef.current = 'starting'
      cancellationRequestedRef.current = false
      startAbortRef.current = startAbort
      setPendingProgress({
        state: 'starting',
        completed: 0,
        total: fallbackTotal,
        jobId: null,
      })

      try {
        const request = startMutation.mutateAsync({
          clientRequestId: key,
          target,
          signal: startAbort.signal,
          timeoutMs: MANUAL_LATENCY_START_TIMEOUT_MS,
        })
        startRequestRef.current = request
        const response = await request
        if (response.items.length > 0) {
          onProbeResults(response.items)
        }

        try {
          await refetchCanonicalJob()
        } catch (error) {
          console.error('Failed to confirm admitted node latency job', error)
        }
      } catch (error) {
        if (cancellationRequestedRef.current) return

        if (error instanceof APIResponseError && error.status === 409) {
          const other = adaptNodeLatencyJob(error.latencyJob)
          if (other && error.errorCode === 'job_busy') {
            setCachedNodeLatencyJob(queryClient, other)
            setConflict(other)
          } else toast.error(error.message)
          await refetchCanonicalJob().catch(() => undefined)
          return
        }
        const admitted = await recover(key).catch(() => null)
        await refetchCanonicalJob().catch(() => undefined)
        if (admitted) return
        toast.error(error instanceof Error ? error.message : t('error'))
      } finally {
        if (startAbortRef.current === startAbort) {
          startAbortRef.current = null
        }
        startRequestRef.current = null
        setPendingProgress((current) => (current?.state === 'starting' ? null : current))
        if (!cancellationRequestedRef.current && admissionStateRef.current === 'starting') {
          const currentJob = getCachedJob()
          admissionStateRef.current =
            currentJob && isNodeLatencyJobActive(currentJob) ? admissionStateFromJob(currentJob) : 'idle'
        }
      }
    },
    [fallbackTotal, queryClient, getCachedJob, onProbeResults, recover, refetchCanonicalJob, startMutation, t],
  )

  const cancel = useCallback(async () => {
    const cachedJob = getCachedJob()
    if (admissionStateRef.current === 'idle' && !isNodeLatencyJobActive(cachedJob) && !startRequestRef.current) {
      return
    }

    cancellationRequestedRef.current = true
    admissionStateRef.current = 'cancelling'
    setPendingProgress({
      state: 'cancelling',
      completed: progress?.completed ?? 0,
      total: progress?.total ?? fallbackTotal,
      jobId: progress?.jobId ?? cachedJob?.id ?? null,
    })
    // Freeze the intended job before waiting. A conflict or timeout must never
    // redirect this click to whichever job happens to be active afterwards.
    const starting = startRequestRef.current
    const key = requestKeyRef.current
    try {
      const job = starting
        ? await starting.then(
            (response) => response.job,
            () => (key ? recover(key) : null),
          )
        : cachedJob?.id === progress?.jobId
          ? cachedJob
          : null
      if (!job || !isNodeLatencyJobActive(job)) return

      await cancelMutation.mutateAsync(job.id)
      try {
        await refetchCanonicalJob()
      } catch (error) {
        console.error('Failed to confirm cancelled node latency job', error)
      }
    } catch (error) {
      let recoveredJob = getCachedJob()
      try {
        recoveredJob = await refetchCanonicalJob()
      } catch (recoveryError) {
        console.error('Failed to recover node latency job after cancellation', recoveryError)
      }
      if (isNodeLatencyJobActive(recoveredJob)) {
        toast.error(error instanceof Error ? error.message : t('error'))
      }
    } finally {
      cancellationRequestedRef.current = false
      setPendingProgress(null)
      const currentJob = getCachedJob()
      admissionStateRef.current =
        currentJob && isNodeLatencyJobActive(currentJob) ? admissionStateFromJob(currentJob) : 'idle'
    }
  }, [cancelMutation, fallbackTotal, getCachedJob, progress, recover, refetchCanonicalJob, t])

  return {
    job: canonicalJob,
    conflict,
    setConflict,
    stopConflict: async () => {
      if (conflict && canonicalJob?.id === conflict.id && progress?.jobId === conflict.id) await cancel()
      setConflict(null)
    },
    cancel,
    cancelling: cancelMutation.isPending || pendingProgress?.state === 'cancelling',
    progress,
    start,
  }
}
