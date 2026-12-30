import { z } from 'zod'

// Only scalar lists with a single key have a lossless visual representation.
// Mixed keys, regexes and expressions with their own syntax stay in the DSL editor.
export const kinds = {
  geosite: ['domain', 'geosite', 'youtube, google'],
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
export interface Condition {
  kind: Kind
  value: string
  not: boolean
}
export interface Rule {
  conditions: Condition[]
  target: string
}

const ip = z.union([z.ipv4(), z.ipv6(), z.cidrv4(), z.cidrv6()])
const macPattern = /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i
const portPattern = /^(\d{1,5})(?:-(\d{1,5}))?$/
const atomPattern = /^[\p{L}\p{N}_.@/-]+$/u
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

export function validCondition({ kind, value }: Condition) {
  return list(value).every((item) => {
    switch (kind) {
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

const callPattern = /^(!\s*)?([a-z0-9]+)\s*\(([^()]*)\)$/
const keyPattern = /^([a-z]+)\s*:\s*/
export function parseCondition(input: string): Condition | undefined {
  const call = callPattern.exec(input.trim())
  if (!call) return
  const args = list(call[3])
  const prefix = keyPattern.exec(args[0])?.[1] ?? ''
  const kind = kindNames.find((k) => kinds[k][0] === call[2] && kinds[k][1] === prefix)
  if (!kind) return
  const values: string[] = []
  for (const arg of args) {
    const key = keyPattern.exec(arg)
    if ((key?.[1] ?? '') !== prefix) return
    const value = scalar(arg.slice(key?.[0].length ?? 0))
    if (!value || value.trim() !== value) return
    values.push(value)
  }
  const condition = { kind, value: values.join(', '), not: !!call[1] }
  return validCondition(condition) ? condition : undefined
}

export function renderCondition(condition: Condition) {
  const [fn, key] = kinds[condition.kind]
  const args = list(condition.value).map(
    (v) => (key ? `${key}:` : '') + (condition.kind === 'mac' || v.includes(':') ? `'${v}'` : literal(v)),
  )
  return `${(condition.not ? '!' : '') + fn}(${args.join(', ')})`
}
