import type { DNSConfig } from './types'

export interface DomainTTL {
  id: string
  domain: string
  seconds: string
}

const domainPattern = /^(?:[\w-]{1,63}\.)*[\w-]{1,63}\.?$/
const endDot = /\.$/
const numberPattern = /^-?(?:0x[a-f0-9]+|0[0-7]*|[1-9]\d*)$/i
export function validDomain(domain: string) {
  return domain.replace(endDot, '').length <= 253 && domainPattern.test(domain)
}

// Match the native fixed_domain_ttl parser, including existing octal and hex values.
export function validSeconds(raw: string) {
  if (!numberPattern.test(raw)) return false
  const digits = raw.startsWith('-') ? raw.slice(1) : raw
  const octal = digits.length > 1 && digits[0] === '0' && digits[1].toLowerCase() !== 'x'
  return BigInt(octal ? `0o${digits}` : digits) <= 9223372036854775807n
}
export function ttlIssue(rows: DomainTTL[], row: DomainTTL) {
  if (!validDomain(row.domain)) return 'ttlBadDomain'
  const key = (name: string) => name.toLowerCase().replace(endDot, '')
  if (rows.some((other) => other.id !== row.id && key(other.domain) === key(row.domain))) return 'ttlDuplicate'
  if (!validSeconds(row.seconds)) return 'ttlBadSeconds'
}

export function retainedSections(config: DNSConfig) {
  const sections: [string, string[]][] = [
    ['dns', config.others.split('\n')],
    ...(Object.entries(config.preserved) as [string, string[]][]),
  ]
  return sections.filter(([, lines]) => lines.some((line) => line.trim() && !line.trimStart().startsWith('#')))
}
