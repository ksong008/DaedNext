import { describe, expect, it } from 'vitest'
import { retainedSections, ttlIssue, validSeconds } from './domainTTL'
import { modeIssue } from './ecs'
import { generateDNSConfig, parseDNSConfig } from './parser'
describe('dNS per-domain preferences', () => {
  it.each(['0', '4', '6'])('round trips family %s without swallowing nested or commented keys', (family) => {
    const parsed = parseDNSConfig(
      `ipversion_prefer: "${family}"\n# ipversion_prefer: 6\nexample { ipversion_prefer: 0 }`,
    )
    expect(parsed.ipPreference).toBe(family)
    const result = generateDNSConfig(parsed)
    expect(result).toContain('# ipversion_prefer: 6')
    expect(result).toContain('example { ipversion_prefer: 0 }')
    expect(parseDNSConfig(result).ipPreference).toBe(family)
  })
  it('preserves absence, comments, CRLF, exact seconds and zero', () => {
    const cfg = parseDNSConfig(
      "dns {\r\n# old\r\nfixed_domain_ttl {\r\n test.org: 0 # keep\r\n dns.google: '604800'\r\n}\r\n}",
    )
    expect(cfg.domainTTLs?.map((r) => r.seconds)).toEqual(['0', '604800'])
    expect(retainedSections(cfg)).toHaveLength(0)
    const txt = generateDNSConfig(cfg)
    expect(txt).not.toContain('ipversion_prefer')
    expect(txt).toContain('# keep')
    expect(txt).toContain('# old')
    expect(txt).toContain('dns.google: 604800')
    expect(txt).toContain('test.org: 0')
  })
  it('leaves unsupported and repeated blocks intact', () => {
    for (const raw of [
      'fixed_domain_ttl { extra: future(x) }',
      'fixed_domain_ttl { a: 5 } fixed_domain_ttl { b: 7 }',
    ]) {
      const cfg = parseDNSConfig(raw)
      expect(cfg.rawDomainTTLs).toBe(true)
      expect(retainedSections(cfg)).toHaveLength(1)
      expect(generateDNSConfig(cfg)).toBe(raw)
    }
  })
  it('shows advanced directives and hides comment-only sections', () => {
    expect(retainedSections(parseDNSConfig('# hi\nupstream { # hi\n}\nrouting {request { # hi\n}}'))).toEqual([])
    expect(retainedSections(parseDNSConfig('prefetch: true\nresolver { alias: main }')).map(([key]) => key)).toEqual([
      'dns',
      'resolver',
    ])
  })
  it('distinguishes missing and stale references', () => {
    const v = { mode: 'proxy_group' as const, prefixes: 'removed' }
    expect(modeIssue(v, true, null)).toBe('ecsPendingTargets')
    expect(modeIssue(v, true, { groups: new Set(), nodes: new Set() })).toBe('ecsMissingTarget')
    expect(v.prefixes).toBe('removed')
  })
  it('matches TTL keys and preserves accepted base-zero legacy numbers', () => {
    const rows = parseDNSConfig('fixed_domain_ttl { dns.google: 0 DNS.google.: 600 }').domainTTLs!
    expect(ttlIssue(rows, rows[0])).toBe('ttlDuplicate')
    for (const v of ['0', '120', '010', '0x120', '-1', '9223372036854775807']) expect(validSeconds(v)).toBe(true)
    for (const v of ['', '1.5', '2s', '9223372036854775808', '08']) expect(validSeconds(v)).toBe(false)
  })
})
