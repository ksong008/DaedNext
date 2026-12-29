import type { QueryClient } from '@tanstack/react-query'
import type { ImportArgument, NodeCollection, NodeListView, NodeResource } from '../types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useAPIClient } from '~/contexts'
import { toID, toNumericID } from '../client'
import { resolveNodeTransport } from '../node_transport'
import { invalidateQueryKeys, webQueryKeys } from '../query_cache'
import { useAuthenticatedQueryEnabled } from './shared'

export interface NodeAPI {
  id: number
  link: string
  name: string
  address: string
  protocol: string
  transport?: string | null
  tag?: string | null
  subscriptionId?: number | null
}

export interface NodeListAPI {
  items: NodeAPI[]
  totalCount: number
  nextAfterId?: number | null
}

export function useNodesQuery(enabled = true) {
  const apiClient = useAPIClient()
  const queryEnabled = useAuthenticatedQueryEnabled(enabled)

  return useQuery({
    queryKey: webQueryKeys.node.list(),
    queryFn: async ({ signal }): Promise<NodeListView> => {
      const data = await apiClient.get<NodeListAPI>('/nodes', undefined, { signal })
      return {
        nodes: adaptNodesConnection(data),
      }
    },
    enabled: queryEnabled,
  })
}

export function adaptNodesConnection(data: NodeListAPI): NodeCollection {
  const items = data.items.map(adaptNode)
  return {
    totalCount: data.totalCount,
    items,
  }
}

export function adaptNode(node: NodeAPI): NodeResource {
  return {
    id: String(node.id),
    link: node.link,
    name: node.name,
    address: node.address,
    protocol: node.protocol,
    transport: resolveNodeTransport(node.link, node.protocol, node.transport),
    tag: node.tag ?? null,
    subscriptionID: node.subscriptionId ? String(node.subscriptionId) : null,
  }
}

export interface NodeImportListResponse {
  items: Array<{
    link: string
    error?: string | null
    node?: { id: number } | null
  }>
}

export function invalidateNodeResource(queryClient: QueryClient, { generalState = false } = {}) {
  return invalidateQueryKeys(queryClient, [
    webQueryKeys.node.list(),
    ...(generalState ? [webQueryKeys.general.state()] : []),
  ])
}

export type NodeCapability =
  | { admitted: false; reason: string }
  | { admitted: true; tcp: string; udp: string; udpReason: string | null; probe: string; carrier: string }

export function useNodeCapabilities() {
  const client = useAPIClient()
  const { t } = useTranslation()
  const describe = (item: NodeCapability) => {
    if (!item.admitted) {
      switch (item.reason) {
        case 'invalid-link':
          return t('nodeInvalidLink')
        case 'masque-unavailable':
          return t('nodeMasqueUnavailable')
        case 'chain-unavailable':
          return t('nodeChainUnavailable')
        case 'xdrive-local-storage':
          return t('nodeStorageRequired')
        default:
          return t('nodeUnsupportedTransport')
      }
    }

    return [
      `TCP ${item.tcp}`,
      `UDP ${item.udpReason ?? item.udp}`,
      `${t('nodeProbe')} ${item.probe}`,
      item.carrier,
    ].join(' · ')
  }

  const inspect = async (links: string[]) => {
    const { items } = await client.post<{ items: NodeCapability[] }>('/nodes/capabilities', { links })
    return items
  }

  const warn = async (links: string[]) => {
    // Diagnostics must not turn a successful mutation into a failed save.
    const reasons = new Set<string>()
    for (let i = 0; i < links.length; i += 128) {
      const items = await inspect(links.slice(i, i + 128)).catch(() => [])
      for (const item of items) {
        if (!item.admitted) reasons.add(describe(item))
      }
    }
    if (reasons.size) toast.warning([...reasons].join('\n'))
  }

  return { inspect, describe, warn }
}

export function useImportNodesMutation() {
  const capabilities = useNodeCapabilities()
  const apiClient = useAPIClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (data: ImportArgument[]) => {
      const result = await apiClient.post<NodeImportListResponse>('/nodes', {
        rollbackError: false,
        args: data,
      })
      void capabilities.warn(result.items.filter((item) => item.node).map((item) => item.link))
      return result.items.map((item) => ({
        link: item.link,
        error: item.error ?? null,
        node: item.node ? { id: toID(item.node.id) } : null,
      }))
    },
    onSuccess: () => {
      void invalidateNodeResource(queryClient, { generalState: true })
    },
  })
}

export function useRemoveNodesMutation() {
  const apiClient = useAPIClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (ids: string[]) => {
      const result = await apiClient.delete<{ removed: number }>('/nodes', { ids: ids.map(toNumericID) })
      return result.removed
    },
    onSuccess: () => {
      void invalidateQueryKeys(queryClient, [
        webQueryKeys.node.list(),
        webQueryKeys.group.summary(),
        webQueryKeys.group.expanded(),
        webQueryKeys.general.state(),
      ])
    },
  })
}

export function useUpdateNodeMutation() {
  const capabilities = useNodeCapabilities()
  const apiClient = useAPIClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      id,
      newLink,
      fixedConfirmation,
    }: {
      id: string
      newLink: string
      fixedConfirmation?: string
    }) => {
      const node = await apiClient.put<{ id: number; name: string; tag?: string | null; link: string }>(
        `/nodes/${id}`,
        {
          link: newLink,
          fixedConfirmation,
        },
      )
      void capabilities.warn([newLink])
      return {
        id: toID(node.id),
        name: node.name,
        tag: node.tag ?? null,
        link: node.link,
      }
    },
    onSuccess: () => {
      void invalidateQueryKeys(queryClient, [
        webQueryKeys.node.list(),
        webQueryKeys.node.subscriptionBackedList(),
        webQueryKeys.subscription.expanded(),
        webQueryKeys.group.previews(),
        webQueryKeys.group.summary(),
        webQueryKeys.group.expanded(),
        webQueryKeys.general.state(),
      ])
    },
  })
}

export function useTagNodeMutation() {
  const apiClient = useAPIClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, tag }: { id: string; tag: string }) => {
      await apiClient.put(`/nodes/${id}`, { tag })
    },
    onSuccess: () => {
      void invalidateQueryKeys(queryClient, [
        webQueryKeys.node.list(),
        webQueryKeys.group.summary(),
        webQueryKeys.group.expanded(),
      ])
    },
  })
}
