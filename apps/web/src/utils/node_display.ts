import type { TFunction } from 'i18next'
import type { NodeLatencyProbeResult } from '~/apis/types'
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
    return latencyValue(result.latencyMs, result.rankFamily)
  }
  if (result.expiredLatency) {
    const { ms, family } = result.expiredLatency
    return `${latencyValue(ms, family)} · ${t?.('latency.stale') ?? 'Expired'}`
  }
  if (result.needsRetest) return t?.('latency.retest') ?? unavailableLabel
  const status = failureStatus(result)
  if (status === 'timeout') return t?.('latency.timeout') ?? failLabel
  if (status === 'failed') return failLabel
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

function failureStatus(result: NodeLatencyCardResult) {
  const rows = result.familyResults?.filter((r) => r.probeType === 'tcp' && r.testedAt === result.testedAt)
  return rows?.find((r) => r.status === 'timeout')?.status ?? rows?.find((r) => r.status === 'failed')?.status
}
function latencyValue(ms: number, family?: string) {
  const label = family === 'ipv4' ? ' · IPv4' : family === 'ipv6' ? ' · IPv6' : ''
  return `${ms} ms${label}`
}
export function cardLatency(result: NodeLatencyCardResult | undefined, t: TFunction) {
  return formatNodeLatencyCardLabel(result, '—', t('latency.failed'), t)
}
