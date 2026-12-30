import type { GroupResource, NodeLatencyProbeResult, NodeResource } from '~/apis/types'

export const diagnosticStates = ['ok', 'timeout', 'failed', 'stale', 'untested', 'retest', 'not_applicable'] as const
export function diagnosticState(result?: NodeLatencyProbeResult) {
  if (result?.needsRetest) return 'retest'
  if (result?.alive && result.rankFamily) return 'ok'
  if (result?.expiredLatency) return 'stale'
  if (!result?.testedAt) return 'untested'
  const rows = result.familyResults?.filter((r) => r.testedAt === result.testedAt && r.probeType === 'tcp')
  if (rows?.some((r) => r.status === 'timeout')) return 'timeout'
  if (rows?.length && rows.every((r) => r.status === 'not_applicable')) return 'not_applicable'
  return 'failed'
}

export function groupMemberIds(groups: GroupResource[]) {
  const ids = new Set<string>()
  for (const group of groups) {
    for (const node of group.nodes) ids.add(node.id)
    for (const binding of group.subscriptions) {
      for (const node of binding.matchedNodes) ids.add(node.id)
    }
  }
  return ids
}

// Results have already passed the shared freshness and address family checks.
// An empty union matches nothing. Only a null member filter allows all groups.
export function diagnosticRows(
  nodes: NodeResource[],
  results: Record<string, NodeLatencyProbeResult>,
  subscriptions: ReadonlySet<string>,
  members: Set<string> | null,
  text: string,
  descending: boolean,
  status = '',
) {
  const search = text.trim().toLocaleLowerCase()
  const filtered = nodes.filter(
    (node) =>
      (!status || diagnosticState(results[node.id]) === status) &&
      (!subscriptions.size || (node.subscriptionID != null && subscriptions.has(node.subscriptionID))) &&
      (!members || members.has(node.id)) &&
      (!search || [node.name, node.tag, node.address].some((s) => s?.toLocaleLowerCase().includes(search))),
  )
  const rank = (id: string) => {
    const result = results[id]
    const ms = result?.latencyMs
    if (!result?.alive || !result.rankFamily || typeof ms !== 'number' || !Number.isFinite(ms)) return Infinity
    return descending ? -ms : ms
  }
  return filtered.sort((a, b) => rank(a.id) - rank(b.id) || Number(a.id) - Number(b.id))
}
