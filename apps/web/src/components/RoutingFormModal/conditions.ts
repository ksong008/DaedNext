import { z } from 'zod'

// Alternatives must belong to the same routing function.
export const kinds = {
  geosite: ['domain', 'geosite', 'youtube, boc@!cn, category-ai-!cn'],
  domain: ['domain', '', 'example.org'],
  suffix: ['domain', 'suffix', 'example.org'],
  full: ['domain', 'full', 'www.example.org'],
  keyword: ['domain', 'keyword', 'video'],
  geoip: ['dip', 'geoip', 'cn, private'],
  sourceGeoip: ['sip', 'geoip', 'cn'],
  dip: ['dip', '', '192.0.2.0/24'],
  sip: ['sip', '', '192.0.2.1'],
  mac: ['mac', '', '02:00:00:00:00:01'],
  dport: ['dport', '', '80, 443, 8000-9000'],
  sport: ['sport', '', '1024-65535'],
  l4proto: ['l4proto', '', 'tcp, udp'],
  ipversion: ['ipversion', '', '4, 6'],
  pname: ['pname', '', 'dnsmasq'],
} as const

export type Kind = keyof typeof kinds
export const kindNames = Object.keys(kinds) as Kind[]
export interface Match {
  kind: Kind
  value: string
}
export interface Condition extends Match {
  not: boolean
  alternatives?: Match[]
}

export function matchesOf({ kind, value, alternatives }: Condition): Match[] {
  return [{ kind, value }, ...(alternatives ?? [])]
}

export function conditionOf(matches: Match[], not: boolean): Condition {
  const [first, ...alternatives] = matches
  return alternatives.length ? { ...first, not, alternatives } : { ...first, not }
}

export function compatibleKinds(kind: Kind) {
  return kindNames.filter((other) => kinds[other][0] === kinds[kind][0])
}

export interface Rule {
  conditions: Condition[]
  target: string
}

const ip = z.union([z.ipv4(), z.ipv6(), z.cidrv4(), z.cidrv6()])
const macPattern = /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i
const portPattern = /^(\d{1,5})(?:-(\d{1,5}))?$/
const atomPattern = /^[\p{L}\p{N}_.@/-]+$/u
// A bang in a category or an attribute (e.g. boc@!cn) belongs to the key.
const geoSitePattern = /^[\p{L}\p{N}_./-]+(?:-![\p{L}\p{N}_./-]+)*(?:@!?[\p{L}\p{N}_./-]+)?$/u
const scalarPattern = /^(?:'([^']*)'|"([^"\\]*)"|([^\s,'":#()[\]{}!&<>]+))$/u

export function scalar(input: string) {
  const m = scalarPattern.exec(input)
  return m && (m[1] ?? m[2] ?? m[3])
}

export function literal(value: string) {
  return atomPattern.test(value) ? value : JSON.stringify(value)
}
export function list(value: string) {
  return value.split(',').map((item) => item.trim())
}

export function validMatch({ kind, value }: Match) {
  return list(value).every((item) => {
    switch (kind) {
      case 'geosite':
        return geoSitePattern.test(item)
      case 'mac':
        return macPattern.test(item)
      case 'sip':
      case 'dip':
        return ip.safeParse(item).success
      case 'dport':
      case 'sport': {
        const range = portPattern.exec(item)
        if (!range) return false
        const end = Number(range[2] ?? range[1])
        return Number(range[1]) <= end && end <= 65535
      }
      case 'ipversion':
        return item === '4' || item === '6'
      case 'l4proto':
        return item === 'tcp' || item === 'udp'
      default:
        return atomPattern.test(item)
    }
  })
}

export function validCondition(condition: Condition) {
  const fn = kinds[condition.kind][0]
  return matchesOf(condition).every((m) => kinds[m.kind][0] === fn && validMatch(m))
}

const callPattern = /^(!\s*)?([a-z0-9]+)\s*\(([^()]*)\)$/
const keyPattern = /^([a-z]+)\s*:\s*/
export function parseCondition(input: string): Condition | undefined {
  const call = callPattern.exec(input.trim())
  if (!call) return
  const matches: Match[] = []
  for (const arg of list(call[3])) {
    const key = keyPattern.exec(arg)
    const prefix = key?.[1] === 'domain' && call[2] === 'domain' ? '' : (key?.[1] ?? '')
    const kind = kindNames.find((k) => kinds[k][0] === call[2] && kinds[k][1] === prefix)
    if (!kind) return
    const raw = arg.slice(key?.[0].length ?? 0)
    const value = kind === 'geosite' && geoSitePattern.test(raw) ? raw : scalar(raw)
    if (!value || value.trim() !== value || !validMatch({ kind, value })) return
    const last = matches.at(-1)
    if (last?.kind === kind) last.value += `, ${value}`
    else matches.push({ kind, value })
  }
  const condition = conditionOf(matches, !!call[1])
  return validCondition(condition) ? condition : undefined
}

function renderMatch({ kind, value }: Match) {
  const key = kinds[kind][1]
  return list(value).map((v) => {
    if (kind === 'geosite' && geoSitePattern.test(v)) return `geosite:${v}`
    const item = kind === 'mac' || v.includes(':') ? `'${v}'` : literal(v)
    return (key ? `${key}:` : '') + item
  })
}

export function renderCondition(condition: Condition) {
  const fn = kinds[condition.kind][0]
  const args = matchesOf(condition).flatMap(renderMatch)
  return `${(condition.not ? '!' : '') + fn}(${args.join(', ')})`
}
