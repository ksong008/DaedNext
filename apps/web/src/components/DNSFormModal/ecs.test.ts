import { describe, expect, it } from 'vitest'
import { createDNSFormDocument } from './document'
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
