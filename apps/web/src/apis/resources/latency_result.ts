import type { NodeLatencyProbeResult } from '../types'

export interface NodeLatencyAPI {
  id: number
  latencyMs?: number | null
  alive: boolean
  testedAt: string
  message?: string | null
}

export function adaptNodeLatencyProbeResults(items: NodeLatencyAPI[]): NodeLatencyProbeResult[] {
  return items.map((item) => ({
    id: String(item.id),
    latencyMs: item.latencyMs ?? null,
    alive: item.alive,
    testedAt: item.testedAt,
    message: item.message ?? null,
  }))
}

// A poll can finish after a manual probe. Keep the newer observation for
// overlapping IDs, but let the server remove nodes absent from its snapshot.
export function mergeLatencySnapshot(
  previous: NodeLatencyProbeResult[] | undefined,
  incoming: NodeLatencyProbeResult[],
): NodeLatencyProbeResult[] {
  if (!previous?.length) return incoming
  const byId = new Map(previous.map((item) => [item.id, item]))
  return incoming.map((item) => {
    const cached = byId.get(item.id)
    return cached && Date.parse(cached.testedAt) > Date.parse(item.testedAt) ? cached : item
  })
}
