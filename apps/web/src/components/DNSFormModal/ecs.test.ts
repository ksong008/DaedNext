import { describe, expect, it } from 'vitest'
import { createDNSFormDocument } from './document'
import { withProxyProbe } from './ecs'
import { generateDNSConfig, parseDNSConfig } from './parser'
import { changeDnsNames } from './resolvers'
import { validateDNSFormValues } from './validation'

const base = "upstream {\n main: 'https://8.8.8.8:8443/dns-query'\n}\n"
const input = (options: string) => `${base}ecs {\n${options}\n}\n`
const check = (options: string) => validateDNSFormValues({ name: 'dns', text: input(options) }).text
describe('eCS', () => {
  it('keeps legacy configs free of new directives', () => {
    expect(generateDNSConfig(parseDNSConfig(base))).not.toContain('ecs')
  })
  it('preserves comments and follows upstream renames and deletion', () => {
    const original = parseDNSConfig(
      input("enabled: 'true' # note\nclient: 'strip'\nupstream.main: 'manual 8.8.8.0/24 2606:4700::/56'"),
    )
    const renamed = changeDnsNames(original, { upstreams: [{ ...original.upstreams[0], name: 'remote' }] })
    const text = generateDNSConfig(renamed)
    expect(text).toContain('# note')
    expect(text).toContain("upstream.remote: 'manual 8.8.8.0/24 2606:4700::/56'")
    expect(parseDNSConfig(text).ecs).toEqual(original.ecs)
    expect(generateDNSConfig(changeDnsNames(renamed, { upstreams: [] }))).not.toContain('upstream.remote')
  })
  it('requires trusted endpoints and bootstrap only for names', () => {
    const auto = "enabled: 'true'\ndefault: 'auto'\n"
    expect(check(auto)).toBe('ecsMissingSource')
    expect(check(`${auto}proxy_probe: 'https://echo.example/ip'`)).toBe('bootstrapRequired')
    expect(check(`${auto}proxy_probe: 'https://8.8.8.8:8443/ip'`)).toBeUndefined()
    for (const src of [
      'https://127.0.0.1',
      'https://[::1]',
      'http://example.org',
      'https://a:b@example.org',
      'https://8.8.8.8/#x',
    ]) {
      expect(check(`${auto}direct_probe: '${src}'`)).toBe('ecsInvalidSource')
    }
  })
  it('validates public prefixes, families and masks', () => {
    for (const prefix of ['10.1.2.0', '1.1.1.1/25', 'fd01::', '2606:4700::/64', '8.8.8.8 1.1.1.1']) {
      expect(check(`default: 'manual ${prefix}'`)).toBe('ecsInvalidPrefix')
    }
    expect(check("upstream.main: 'manual 8.8.8.0/23 2606:4700::/56'")).toBeUndefined()
    expect(check("refresh: '59'")).toBe('ecsInvalidRange')
  })
  it('preserves unknown syntax as code without silently rewriting', () => {
    for (const setting of [
      "future: 'yes'",
      "enabled: 'true'\nenabled: 'false'",
      "upstream.unknown: 'auto'",
      "client: 'invalid'",
    ]) {
      const text = input(setting)
      const doc = createDNSFormDocument(text)
      expect(doc.mode).toBe('code')
      expect(doc.document.text).toBe(text)
    }
  })
})

describe('proxy probe suggestions', () => {
  const enabled = input("enabled: 'true'")
  const selected = { mode: 'proxy_group', prefixes: 'media' } as const

  it.each(['proxy_group', 'node'] as const)('fills an empty URL for %s and serializes it once', (mode) => {
    const original = parseDNSConfig(enabled)
    const result = withProxyProbe(original, { mode, prefixes: '' })
    expect(original.ecs?.proxy_probe).toBe('')
    expect(result.ecs?.direct_probe).toBe('')
    expect(withProxyProbe(result, selected)).toBe(result)
    const text = generateDNSConfig(result)
    expect(text.match(/proxy_probe:/g)).toHaveLength(1)
    expect(parseDNSConfig(text).ecs?.proxy_probe).toBe('https://icanhazip.com/')
    expect(validateDNSFormValues({ name: 'dns', text }).text).toBe('bootstrapRequired')
  })

  it('retains existing URLs and leaves disabled or missing ECS alone', () => {
    for (const text of [
      base,
      input("enabled: 'false'"),
      input("enabled: 'true'\nproxy_probe: 'https://echo.example/ip'"),
    ]) {
      const config = parseDNSConfig(text)
      expect(withProxyProbe(config, selected)).toBe(config)
    }
  })

  it('does not repair imported or cleared URLs on unrelated edits', () => {
    const config = parseDNSConfig(input("enabled: 'true'\ndefault: 'proxy_group:media'"))
    expect(withProxyProbe(config)).toBe(config)
    for (const mode of ['inherit', 'auto', 'off', 'manual', 'direct'] as const)
      expect(withProxyProbe(config, { mode, prefixes: '' })).toBe(config)
    expect(generateDNSConfig(config)).not.toContain('proxy_probe')
  })
})

describe('eCS action overrides', () => {
  const rules =
    "\nrouting {\n request {\n qname(full:media.example) -> route(main, ecs:'proxy_group:media')\n fallback: route(main, ecs:'off')\n }\n}\n"
  const text = input("enabled: 'true'\nproxy_probe: 'https://8.8.8.8/ip'\nupstream.main: 'upstream_egress'") + rules
  it('preserves explicit off and rule targets when renaming the resolver', () => {
    const c = parseDNSConfig(text)
    expect(c.requestRules.map((r) => r.ecs?.mode)).toEqual(['proxy_group', 'off'])
    const renamed = changeDnsNames(c, { upstreams: [{ ...c.upstreams[0], name: 'shared' }] })
    const serialized = generateDNSConfig(renamed)
    expect(serialized).toContain("fallback: route(shared, ecs:'off')")
    expect(serialized).toContain("route(shared, ecs:'proxy_group:media')")
    expect(
      validateDNSFormValues({ name: 'dns', text: serialized }, { groups: new Set(['media']), nodes: new Set() }),
    ).toEqual({})
    expect(validateDNSFormValues({ name: 'dns', text: serialized }, { groups: new Set(), nodes: new Set() }).text).toBe(
      'ecsMissingTarget',
    )
    expect(
      validateDNSFormValues({
        name: 'dns',
        text: serialized.replace('shared:', 'deleted:').replace('upstream.shared', 'upstream.deleted'),
      }).text,
    ).toBe('ecsInvalidTarget')
  })
  it('checks a stable node ID even when the resource list is unavailable', () => {
    const values = { name: 'dns', text: text.replace('proxy_group:media', 'node:42') }
    expect(validateDNSFormValues(values, null).text).toBe('ecsPendingTargets')
    expect(validateDNSFormValues(values, { groups: new Set(), nodes: new Set(['42']) })).toEqual({})
    expect(validateDNSFormValues(values, { groups: new Set(), nodes: new Set(['display name']) }).text).toBe(
      'ecsMissingTarget',
    )
    expect(generateDNSConfig(parseDNSConfig(values.text))).toContain("route(main, ecs:'node:42')")
  })
  it('requires matching probe types and validates policy overrides', () => {
    expect(check("enabled: 'true'\ndefault: 'direct'\nproxy_probe: 'https://8.8.8.8'")).toBe('ecsNeedDirect')
    expect(check("enabled: 'true'\ndefault: 'node:sg01'\ndirect_probe: 'https://8.8.8.8'")).toBe('ecsNeedProxy')
    expect(check("default: 'manual:8.8.8.2/24'")).toBeUndefined()
    expect(
      validateDNSFormValues({ name: 'dns', text: text.replace('proxy_group:media', 'manual:127.0.0.1') }).text,
    ).toBe('ecsInvalidPrefix')
  })
})
