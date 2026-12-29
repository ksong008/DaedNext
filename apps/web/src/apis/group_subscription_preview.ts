import type { APIClientInterface } from './client'
import type { DAEBundleGroupSubscription, PoolFields } from './types'
import { useStore } from '@nanostores/react'
import { useQuery } from '@tanstack/react-query'
import { useAPIClient } from '~/contexts'
import { isMockMode } from '~/mocks'
import { tokenAtom } from '~/store'
import { toID } from './client'
import { resolveNodeTransport } from './node_transport'
import { webQueryKeys } from './query_cache'

const GROUP_SUBSCRIPTION_FILTER_PREVIEW_PATH = '/groups/subscription-preview'
const GROUP_SUBSCRIPTION_FILTER_PREVIEW_DEBOUNCE_MS = 300
const GROUP_SUBSCRIPTION_FILTER_PREVIEW_CACHE_TIME_MS = 30_000

interface GroupSubscriptionFilterPreviewNodeAPI {
  id: number
  link?: string
  name: string
  protocol: string
  transport?: string | null
}

interface FilterCounts {
  totalCount?: number
  excludedCount?: number
  protocols?: string[]
  sampleExcludedNodes?: Array<{ name: string; protocol: string }>
}
interface FilterResult {
  poolVersion?: number
  filterVersion?: number
  finalCount?: number
  inputVersion?: number
  validationError?: string | null
  warning?: { group: string; message: string } | null
}
interface GroupSubscriptionFilterPreviewAPI extends FilterResult {
  matchedCount: number
  items: Array<
    FilterCounts & {
      subscriptionId: number
      matchedCount: number
      sampleMatchedNodes: GroupSubscriptionFilterPreviewNodeAPI[]
      sampleTruncated: boolean
    }
  >
}

export interface GroupSubscriptionFilterPreview extends FilterResult {
  matchedCount: number
  items: Array<
    FilterCounts & {
      subscriptionID: string
      matchedCount: number
      sampleMatchedNodes: Array<{
        id: string
        title: string
        protocol: string
        transport?: string
      }>
      sampleTruncated: boolean
    }
  >
}

export async function requestGroupSubscriptionFilterPreview(
  apiClient: APIClientInterface,
  subscriptionIDs: string[],
  nameFilterRegex: string,
  signal: AbortSignal,
  proposal?: FilterProposal,
): Promise<GroupSubscriptionFilterPreview> {
  const data = await apiClient.post<GroupSubscriptionFilterPreviewAPI>(
    GROUP_SUBSCRIPTION_FILTER_PREVIEW_PATH,
    proposal
      ? { filterVersion: proposal.subscriptionScope ? 3 : 2, ...proposal }
      : {
          subscriptionIds: subscriptionIDs,
          nameFilterRegex: nameFilterRegex || null,
        },
    undefined,
    { signal },
  )
  return {
    filterVersion: data.filterVersion,
    poolVersion: data.poolVersion,
    finalCount: data.finalCount,
    warning: data.warning,
    validationError: data.validationError,
    inputVersion: data.inputVersion,
    matchedCount: data.matchedCount,
    items: data.items.map((item) => ({
      subscriptionID: toID(item.subscriptionId),
      protocols: item.protocols,
      excludedCount: item.excludedCount,
      totalCount: item.totalCount,
      sampleExcludedNodes: item.sampleExcludedNodes,
      matchedCount: item.matchedCount,
      sampleMatchedNodes: item.sampleMatchedNodes.map((node) => ({
        id: toID(node.id),
        title: node.name,
        protocol: node.protocol,
        transport: resolveNodeTransport(node.link ?? '', node.protocol, node.transport) ?? undefined,
      })),
      sampleTruncated: item.sampleTruncated,
    })),
  }
}

export function waitForGroupSubscriptionFilterPreviewDebounce(signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(abortReason(signal))

  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>
    const abort = () => {
      clearTimeout(timer)
      reject(abortReason(signal))
    }
    const finish = () => {
      signal.removeEventListener('abort', abort)
      resolve()
    }
    timer = setTimeout(finish, GROUP_SUBSCRIPTION_FILTER_PREVIEW_DEBOUNCE_MS)
    signal.addEventListener('abort', abort, { once: true })
  })
}

function abortReason(signal: AbortSignal) {
  return signal.reason ?? new Error('group subscription preview aborted')
}

export interface FilterProposal extends PoolFields {
  groupId: string
  expectedVersion: number
  bindings: DAEBundleGroupSubscription[]
}
export function useGroupSubscriptionFilterPreviewQuery(
  subscriptionIDs: string[],
  nameFilterRegex: string,
  enabled = true,
  proposal?: FilterProposal,
) {
  const apiClient = useAPIClient()
  const token = useStore(tokenAtom)
  const queryEnabled = enabled && (proposal || subscriptionIDs.length > 0) && (isMockMode() || !!token)

  return useQuery({
    queryKey: webQueryKeys.group.subscriptionPreview(
      subscriptionIDs,
      proposal ? JSON.stringify(proposal) : nameFilterRegex,
    ),
    queryFn: async ({ signal }) => {
      await waitForGroupSubscriptionFilterPreviewDebounce(signal)
      return requestGroupSubscriptionFilterPreview(apiClient, subscriptionIDs, nameFilterRegex, signal, proposal)
    },
    enabled: queryEnabled,
    retry: false,
    gcTime: GROUP_SUBSCRIPTION_FILTER_PREVIEW_CACHE_TIME_MS,
  })
}
