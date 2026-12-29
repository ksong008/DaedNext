import type { APIClientInterface } from '../client'
import type { LogRange, LogSnapshot } from '../types'
import { queryOptions } from '@tanstack/react-query'
import { APIResponseError } from '../client'
import { webQueryKeys } from '../query_cache'

export function isLogSnapshotUnstable(error: unknown) {
  return (
    error instanceof APIResponseError &&
    error.status === 503 &&
    error.errorCode === 'log_snapshot_unstable' &&
    error.retryable
  )
}

export function logQueryOptions(
  apiClient: APIClientInterface,
  { level, query, limit = 500, ...range }: { level: string; query: string; limit?: number } & LogRange,
) {
  return queryOptions({
    queryKey: [...webQueryKeys.log.items(), level, query, limit, range],
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
    queryFn: ({ signal }): Promise<LogSnapshot> => {
      return apiClient.get<LogSnapshot>(
        '/logs',
        { level, q: query, limit, ...range },
        { signal, suppressErrorToast: true },
      )
    },
    retry: (failureCount, error) => isLogSnapshotUnstable(error) && failureCount < 3,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 4000),
  })
}
