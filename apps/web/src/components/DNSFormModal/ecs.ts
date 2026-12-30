import type { DNSConfig, Upstream } from './types'
import { z } from 'zod'
import { aliasNames } from './resolvers'

const WHITESPACE = /\s+/
const NUMBER = /^\d+$/
const UNSAFE_URL = /[@#?\\'"]/
const IP_BRACKETS = /^\[|\]$/g
const HOST_LABEL = /^[\da-z](?:[\da-z-]{0,61}[\da-z])?$/i
const TAG = /^[\w.-]+$/

export interface ECSMode {
  mode: 'inherit' | 'off' | 'auto' | 'manual' | 'proxy_group' | 'node' | 'direct'
  prefixes: string
}
export interface ECSSettings {
  enabled: boolean
  client: 'keep' | 'strip'
  default: ECSMode
  ipv4: string
  ipv6: string
  refresh: string
  direct_probe: string
  proxy_probe: string
  comments: string[]
}

export function defaultECS(): ECSSettings {
  return {
    enabled: false,
    client: 'keep',
    default: { mode: 'off', prefixes: '' },
    ipv4: '24',
    ipv6: '56',
    refresh: '600',
    direct_probe: '',
    proxy_probe: '',
    comments: [],
  }
}

// Only an explicit selection in the simple editor may add a third-party endpoint.
export function withProxyProbe(config: DNSConfig, selection?: ECSMode): DNSConfig {
  const { ecs } = config
  if (!ecs?.enabled || ecs.proxy_probe.trim() || (selection?.mode !== 'proxy_group' && selection?.mode !== 'node'))
    return config
  return { ...config, ecs: { ...ecs, proxy_probe: 'https://icanhazip.com/' } }
}

const ROUTE = /^route\(\s*([\w.-]+)\s*,\s*ecs\s*:\s*(['"])([^'"]+)\2\s*\)$/
const REFERENCE = /^(proxy_group|node):(.+)$/
const BAD_NAME = /[@#'\\"(),/]/u

export function parseRoute(target: string) {
  if (!target.startsWith('route(')) return { target }
  const match = ROUTE.exec(target)
  if (!match) throw new Error('Unsupported DNS route')
  return { target: match[1], ecs: parseMode(match[3]) }
}
export function requestTarget({ target, ecs }: { target: string; ecs?: ECSMode }) {
  if (!ecs || ecs.mode === 'inherit') return target
  return `route(${target}, ecs:'${modeText(ecs)}')`
}
function parseMode(raw: string): ECSMode {
  if (raw === 'upstream_egress') return { mode: 'auto', prefixes: '' }
  if (raw === 'inherit' || raw === 'direct') return { mode: raw, prefixes: '' }
  const ref = REFERENCE.exec(raw)
  if (ref) return { mode: ref[1] === 'node' ? 'node' : 'proxy_group', prefixes: ref[2] }
  if (raw.startsWith('manual:')) return { mode: 'manual', prefixes: raw.slice(7).replaceAll(',', ' ').trim() }

  const [mode, ...rest] = raw.trim().split(WHITESPACE)
  if ((mode === 'auto' || mode === 'off') && !rest.length) return { mode, prefixes: '' }
  if (mode === 'manual') return { mode, prefixes: rest.join(' ') }
  throw new Error('Invalid ECS mode')
}
export function parseECS(entries: Map<string, string>, comments: string[], upstreams: Upstream[]): ECSSettings {
  if (comments.some((line) => !line.startsWith('#'))) throw new Error('Unsupported ECS syntax')
  const ecs = defaultECS()
  ecs.comments = comments
  entries.forEach((value, key) => {
    if (key === 'enabled' && (value === 'true' || value === 'false')) ecs.enabled = value === 'true'
    else if (key === 'client' && (value === 'keep' || value === 'strip')) ecs.client = value
    else if (key === 'default') ecs.default = parseMode(value)
    else if (key === 'direct_probe' || key === 'proxy_probe' || key === 'ipv4' || key === 'ipv6' || key === 'refresh')
      ecs[key] = value
    else {
      const matches = upstreams.filter((u) => key === `upstream.${u.name}`)
      if (matches.length !== 1) throw new Error('Invalid ECS setting or unknown upstream')
      matches[0].ecs = parseMode(value)
    }
  })
  return ecs
}
function modeText(m: ECSMode) {
  if (m.mode === 'proxy_group' || m.mode === 'node') return `${m.mode}:${m.prefixes.trim()}`
  return m.mode === 'manual' ? `manual ${m.prefixes.trim()}` : m.mode
}
export function ecsBlock({ ecs, upstreams }: DNSConfig) {
  if (!ecs) return ''
  const lines = [...ecs.comments]
  const add = (key: string, value: string) => lines.push(`${key}: '${value}'`)
  add('enabled', String(ecs.enabled))
  add('client', ecs.client)
  add('default', modeText(ecs.default))
  for (const key of ['ipv4', 'ipv6', 'refresh', 'direct_probe', 'proxy_probe'] as const)
    if (ecs[key]) add(key, ecs[key])
  for (const u of upstreams) if (u.ecs && u.ecs.mode !== 'inherit') add(`upstream.${u.name}`, modeText(u.ecs))
  return `ecs {\n  ${lines.join('\n  ')}\n}\n\n`
}

const v4 = z.ipv4()
const v6 = z.ipv6()
export function inRange(raw: string, min: number, max: number) {
  return NUMBER.test(raw) && Number(raw) >= min && Number(raw) <= max
}
function publicIP(ip: string) {
  if (v4.safeParse(ip).success) {
    const [a, b, c] = ip.split('.').map(Number)
    return (
      a > 0 &&
      a < 224 &&
      a !== 10 &&
      a !== 127 &&
      !(a === 100 && b >= 64 && b < 128) &&
      !(a === 169 && b === 254) &&
      !(a === 172 && b >= 16 && b <= 31) &&
      !(a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) &&
      !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) &&
      !(a === 203 && b === 0 && c === 113)
    )
  }
  if (!v6.safeParse(ip).success || ip.includes('%')) return false
  const [a, b] = ip.split(':').map((part) => Number.parseInt(part || '0', 16))
  return (
    a >= 0x2000 &&
    a <= 0x3FFF &&
    a !== 0x2002 &&
    !(a === 0x2001 && (b <= 0x1FF || b === 0xDB8)) &&
    !(a === 0x3FFF && b <= 0xFFF)
  )
}
export function validPrefixes(value: string) {
  const families = new Set<boolean>()
  return value
    .trim()
    .split(WHITESPACE)
    .every((raw) => {
      const [ip, bits, ...extra] = raw.split('/')
      const ipv6 = ip.includes(':')
      if (extra.length || !publicIP(ip) || families.has(ipv6)) return false
      families.add(ipv6)
      return bits === undefined || inRange(bits, 1, ipv6 ? 56 : 24)
    })
}
export function endpoint(raw: string) {
  if (
    !raw.startsWith('https://') ||
    raw.length > 1032 ||
    Array.from(raw).some((c) => c.charCodeAt(0) < 33 || c.charCodeAt(0) > 126) ||
    UNSAFE_URL.test(raw)
  )
    return
  try {
    const url = new URL(raw)
    if (url.port === '0' || raw[8] === '/' || raw.split('/')[2].endsWith(':') || raw.split('/')[2].includes('%')) return
    const host = url.hostname.replace(IP_BRACKETS, '')
    if (v4.safeParse(host).success || v6.safeParse(host).success) return publicIP(host) ? 'literal' : undefined
    if (host.length <= 253 && host.split('.').every((label) => HOST_LABEL.test(label))) return 'name'
  } catch {
    return undefined
  }
}
export function ecsNeedsBootstrap(ecs?: ECSSettings) {
  return !!ecs && [ecs.direct_probe, ecs.proxy_probe].some((url) => url && endpoint(url) === 'name')
}
export interface ECSReferences {
  groups: ReadonlySet<string>
  nodes: ReadonlySet<string>
  nodeNames?: ReadonlyMap<string, string>
}
export function modeIssue(m: ECSMode, enabled: boolean, references?: ECSReferences | null) {
  if (m.mode === 'manual' && !validPrefixes(m.prefixes)) return 'ecsInvalidPrefix'
  if (m.mode !== 'proxy_group' && m.mode !== 'node') return
  const name = m.prefixes.trim()
  if (
    !name ||
    new TextEncoder().encode(name).length > 255 ||
    BAD_NAME.test(name) ||
    Array.from(name).some((c) => c.charCodeAt(0) < 32)
  )
    return 'ecsInvalidTarget'
  if (enabled && references === null) return 'ecsPendingTargets'
  if (enabled && references && !(m.mode === 'proxy_group' ? references.groups : references.nodes).has(name))
    return 'ecsMissingTarget'
}
export function ecsIssue(config: DNSConfig, references?: ECSReferences | null) {
  const { ecs, upstreams, requestRules } = config
  const overrides = requestRules.filter((r) => r.ecs && r.ecs.mode !== 'inherit')
  const names = new Set([...upstreams, ...config.resolvers].map((u) => u.name).concat(aliasNames(config)))
  if (
    overrides.some((r) => !names.has(r.target) || !TAG.test(r.target) || r.target === 'asis' || r.target === 'reject')
  )
    return 'ecsInvalidTarget'
  if (!ecs) return overrides.length ? 'ecsMissingBlock' : undefined
  if (ecs.default.mode === 'inherit') return 'ecsInvalidTarget'
  const modes = [ecs.default, ...[...upstreams, ...overrides].flatMap((u) => (u.ecs ? [u.ecs] : []))]
  for (const m of modes) {
    const problem = modeIssue(m, ecs.enabled, references)
    if (problem) return problem
    if (m.mode === 'proxy_group' || m.mode === 'node') {
      if (ecs.enabled && !ecs.proxy_probe) return 'ecsNeedProxy'
    }
    if (ecs.enabled && m.mode === 'direct' && !ecs.direct_probe) return 'ecsNeedDirect'
  }
  if (!inRange(ecs.ipv4, 1, 24) || !inRange(ecs.ipv6, 1, 56) || !inRange(ecs.refresh, 60, 3600))
    return 'ecsInvalidRange'
  if ([ecs.direct_probe, ecs.proxy_probe].some((url) => url && !endpoint(url))) return 'ecsInvalidSource'
  if (ecs.enabled && modes.some((m) => m.mode === 'auto') && !ecs.direct_probe && !ecs.proxy_probe)
    return 'ecsMissingSource'
  if (upstreams.some((u) => u.ecs && u.ecs.mode !== 'inherit' && !TAG.test(u.name))) return 'ecsInvalidTag'
}
