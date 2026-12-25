import type { Upstream } from './types'
import { dnsEndpointIP, fallbackEndpoint, saveFallback } from '~/utils/dnsAddress'

import { directiveTokens } from './parser'

const VALUE_END = /[\s#}]/
const UPSTREAM = /^[\w+]+:\/\/([^/?#]+)/

export function rawFallback(text: string): string {
  const tokens = directiveTokens(text)
  const index = tokens.findIndex(([token]) => token === 'fallback_resolver')
  const value = tokens[index + 2]
  if (index < 0 || tokens[index + 1]?.[0] !== ':' || !value) return ''
  const token = value[0]
  if (token.startsWith('"') || token.startsWith("'")) return token.slice(1, -1)
  return text.slice(value.index).split(VALUE_END, 1)[0]
}

function canonicalIP(authority: string) {
  const host = authority.startsWith('[')
    ? authority.split(']', 1)[0].slice(1)
    : authority.indexOf(':') === authority.lastIndexOf(':')
      ? authority.split(':', 1)[0]
      : authority
  if (!host) return
  const address = host.includes(':') ? `[${host}]` : host
  return dnsEndpointIP(`${address}:53`)
}

export function fallbackConflict(value: string | undefined, upstreams: Pick<Upstream, 'name' | 'link'>[]) {
  // Plain IP:port entries keep the legacy health/Bootstrap behavior.
  if (!value?.startsWith('tcp+udp://')) return
  const ip = dnsEndpointIP(fallbackEndpoint(saveFallback(value)))
  if (!ip) return

  const names = new Set<string>()
  for (const { name, link } of upstreams) {
    const authority = UPSTREAM.exec(link.trim())?.[1]
    if (authority && canonicalIP(authority) === ip) names.add(name.trim() || authority)
  }
  if (names.size) return { ip, upstreams: [...names].join(', ') }
}
