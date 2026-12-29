import type { NodeLatencyProbeResult } from '../types'

export interface LatencyClock {
  server_now?: number
  ttl_sec?: number
}
export interface NodeLatencyAPI {
  familyResults?: NodeLatencyProbeResult['familyResults']
  needsRetest?: boolean
  id: number
  latencyMs?: number | null
  alive: boolean
  testedAt: string
  message?: string | null
}

export function adaptNodeLatencyProbeResults(
  items: NodeLatencyAPI[],
  clock: LatencyClock = {},
): NodeLatencyProbeResult[] {
  const sampledAt = performance.now()
  const serverOffset = clock.server_now === undefined ? undefined : clock.server_now * 1000 - sampledAt
  return items.map((item) => ({
    id: String(item.id),
    familyResults: item.familyResults,
    needsRetest: item.needsRetest,
    ttlSec: clock.ttl_sec,
    serverOffset,
    sampledAt,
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

export function observationAge(item: NodeLatencyProbeResult, at: string, now: number) {
  return Math.floor(((item.serverOffset ?? Number.NaN) + Math.max(now, item.sampledAt ?? 0) - Date.parse(at)) / 1000)
}
export function isFresh(item: NodeLatencyProbeResult, at: string, now: number) {
  const age = observationAge(item, at, now)
  return age >= 0 && age < (item.ttlSec ?? 0)
}
// Legacy summaries cannot stand in for a measured address family.
// Use stable preference across families, even if IPv6 is faster.
export function rankedLatency(item: NodeLatencyProbeResult, now: number): NodeLatencyProbeResult {
  const families = item.familyResults ?? []
  const successful =
    !item.needsRetest && item.alive
      ? (['ipv4', 'ipv6'] as const)
          .map((family) =>
            families.find(
              (row) =>
                row.family === family &&
                row.probeType === 'tcp' &&
                row.testedAt === item.testedAt &&
                row.status === 'ok' &&
                row.alive &&
                typeof row.latencyMs === 'number' &&
                Number.isFinite(row.latencyMs) &&
                row.latencyMs >= 0,
            ),
          )
          .find((row) => row !== undefined)
      : undefined
  const chosen = successful && isFresh(item, successful.testedAt, now) ? successful : undefined
  const expiredLatency =
    successful && !chosen && item.ttlSec && observationAge(item, successful.testedAt, now) >= item.ttlSec
      ? { ms: successful.latencyMs!, family: successful.family }
      : undefined
  return { ...item, alive: !!chosen, latencyMs: chosen?.latencyMs ?? null, rankFamily: chosen?.family, expiredLatency }
}
