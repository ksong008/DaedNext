import type { TFunction } from 'i18next'
import type { LatencyFamily, NodeLatencyJob, NodeLatencyProbeResult } from '~/apis/types'
export interface NodeProtocolParts {
  protocol?: string
  transport?: string
}

export interface NodeLatencyCardResult extends Partial<
  Pick<NodeLatencyProbeResult, 'rankFamily' | 'expiredLatency' | 'needsRetest' | 'familyResults' | 'testedAt'>
> {
  latencyMs?: number | null
  alive?: boolean
  message?: string | null
}

export type NodeLatencyCardTone = 'success' | 'failure' | 'unavailable'

export function formatNodeProtocolParts(protocol?: string | null, transport?: string | null): NodeProtocolParts | null {
  const normalizedProtocol = protocol?.trim()
  const normalizedTransport = transport?.trim()

  if (!normalizedProtocol && !normalizedTransport) {
    return null
  }

  if (!normalizedProtocol) {
    return { transport: normalizedTransport }
  }

  if (!normalizedTransport || normalizedTransport.toLowerCase() === normalizedProtocol.toLowerCase()) {
    return { protocol: normalizedProtocol }
  }

  return {
    protocol: normalizedProtocol,
    transport: normalizedTransport,
  }
}

export function formatNodeProtocolLabel(protocol?: string | null, transport?: string | null): string | null {
  const parts = formatNodeProtocolParts(protocol, transport)
  if (!parts) return null
  return [parts.protocol, parts.transport].filter(Boolean).join(' ')
}

export function formatNodeLatencyCardLabel(
  result: NodeLatencyCardResult | undefined,
  unavailableLabel: string,
  failLabel = 'fail',
  t?: TFunction,
): string {
  if (!result) {
    return unavailableLabel
  }
  if (result.alive !== false && typeof result.latencyMs === 'number' && Number.isFinite(result.latencyMs)) {
    const row = currentFamilies(result).find(
      (r) => r.status === 'ok' && r.alive && (!result.rankFamily || r.family === result.rankFamily),
    )
    return latencyValue(result.latencyMs, result.rankFamily) + httpSuffix(row)
  }
  if (result.expiredLatency) {
    const { ms, family } = result.expiredLatency
    return `${latencyValue(ms, family)} · ${t?.('latency.stale') ?? 'Expired'}`
  }
  if (result.needsRetest) return t?.('latency.retest') ?? unavailableLabel
  const failed = preferredFailure(result)
  if (failed) return t ? familyReason(failed, t) : failLabel
  if (result.message && result.message !== 'no latency result') {
    return failLabel
  }
  return unavailableLabel
}

export function getNodeLatencyCardTone(result: NodeLatencyCardResult | undefined): NodeLatencyCardTone {
  if (!result) {
    return 'unavailable'
  }
  if (result.alive !== false && typeof result.latencyMs === 'number' && Number.isFinite(result.latencyMs)) {
    return 'success'
  }
  if (result.expiredLatency || result.needsRetest || result.testedAt === '') return 'unavailable'
  return 'failure'
}

export function currentFamilies(result: NodeLatencyCardResult) {
  return result.needsRetest
    ? []
    : (result.familyResults?.filter((r) => r.probeType === 'tcp' && r.testedAt === result.testedAt) ?? [])
}

// Use the same family preference as the probe. A missing address is not a failed attempt.
function preferredFailure(result: NodeLatencyCardResult) {
  const rows = currentFamilies(result).filter((r) => r.status === 'failed' || r.status === 'timeout')
  return rows.find((r) => r.family === 'ipv4') ?? rows[0]
}

function httpSuffix(row?: LatencyFamily) {
  const code = row?.diagnostic?.httpStatus
  return code && (code < 200 || code >= 300) ? ` · HTTP ${code}` : ''
}

export function familyReason(row: LatencyFamily, t: TFunction) {
  const reason = row.diagnostic?.reason ?? row.error_kind ?? (row.status === 'timeout' ? 'timeout' : 'unknown')
  const code = row.diagnostic?.httpStatus
  const label = t(`latency.probe.${reason}`, { defaultValue: t('latency.probe.unknown') })
  if (reason === 'status' && code) return code >= 500 ? `HTTP ${code}` : `${label} · ${code}`
  return reason === 'ws' && code ? `${label} · ${code}` : label
}

export function familyLabel(row: LatencyFamily, t: TFunction) {
  return row.alive && row.status === 'ok' && row.latencyMs != null
    ? `${row.latencyMs} ms${httpSuffix(row)}`
    : row.status === 'not_applicable'
      ? t('latency.not_applicable')
      : familyReason(row, t)
}

export function failureCounts(job: NodeLatencyJob, results: Record<string, NodeLatencyProbeResult>, t: TFunction) {
  const counts = new Map<string, number>()
  const add = (reason: string, n = 1) => counts.set(reason, (counts.get(reason) ?? 0) + n)
  const failed = new Set(job.failedIds)
  for (const id of failed) {
    const result = results[id]
    const family = result && !result.alive && !result.expiredLatency ? preferredFailure(result) : undefined
    add(family ? familyReason(family, t) : t('latency.probe.unknown'))
  }
  if (job.failed > failed.size) add(t('latency.probe.unknown'), job.failed - failed.size)
  return [...counts].sort((a, b) => b[1] - a[1])
}
function latencyValue(ms: number, family?: string) {
  const label = family === 'ipv4' ? ' · IPv4' : family === 'ipv6' ? ' · IPv6' : ''
  return `${ms} ms${label}`
}
export function cardLatency(result: NodeLatencyCardResult | undefined, t: TFunction) {
  return formatNodeLatencyCardLabel(result, '—', t('latency.failed'), t)
}
