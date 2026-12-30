import { describe, expect, it } from 'vitest'

import { generateDNSConfig, parseCacheDurationInput, parseDNSConfig } from './parser'

describe('dns form parser', () => {
  it('preserves an outer dns block when switching through simple mode', () => {
    const parsed = parseDNSConfig(`
dns {
  upstream {
    local: 'udp://127.0.0.1:53'
  }
}
`)

    expect(parsed.wrappedInDNSBlock).toBe(true)
    expect(generateDNSConfig(parsed)).toContain('dns {\nupstream {')
    expect(parseDNSConfig(generateDNSConfig(parsed)).wrappedInDNSBlock).toBe(true)
  })

  it('keeps a plain config unwrapped', () => {
    const parsed = parseDNSConfig("upstream { local: 'udp://127.0.0.1:53' }")

    expect(parsed.wrappedInDNSBlock).toBe(false)
    expect(generateDNSConfig(parsed)).not.toMatch(/^dns\s*\{/)
  })

  it('roundtrips cache durations, comments and nested domain overrides', () => {
    const parsed = parseDNSConfig(`
dns {
  cache_ttl: 0x12c stale_retention: 30 # keep cache note
  fixed_domain_ttl {
    cache_ttl: 10
    example.org: 0
  }
}
`)
    expect(parsed.cacheTtl).toBe(300)
    expect(parsed.staleRetention).toBe(30)
    expect(parsed.domainTTLs?.map(({ domain, seconds }) => [domain, seconds])).toEqual([
      ['cache_ttl', '10'],
      ['example.org', '0'],
    ])
    expect(parsed.others).toContain('# keep cache note')

    const text = generateDNSConfig({ ...parsed, cacheTtl: 600, staleRetention: 0 })
    expect(text).toContain('cache_ttl: 600')
    expect(text).toContain('stale_retention: 0')
    const again = parseDNSConfig(text)
    expect(again).toMatchObject({ cacheTtl: 600, staleRetention: 0, others: parsed.others })
    expect(generateDNSConfig(again)).toBe(text)

    const cleared = generateDNSConfig({ ...parsed, cacheTtl: undefined, staleRetention: undefined })
    expect(parseDNSConfig(cleared).cacheTtl).toBeUndefined()
    expect(parseDNSConfig(cleared).staleRetention).toBeUndefined()
    expect(cleared).toContain('cache_ttl: 10')
  })

  it('validates cache durations as unsigned integer seconds', () => {
    expect(parseCacheDurationInput('')).toBeUndefined()
    expect(parseCacheDurationInput('030')).toBe(30)
    expect(parseCacheDurationInput('4294967295')).toBe(4294967295)
    for (const value of ['-1', '1.5', '4294967296', '30s']) {
      expect(parseCacheDurationInput(value)).toBeNull()
      expect(() => parseDNSConfig(`cache_ttl: ${value}`)).toThrow('cache_ttl')
    }
  })

  it('roundtrips encrypted upstreams and resident response routing matchers', () => {
    const parsed = parseDNSConfig(`
upstream {
  h3up: 'h3://dns.example/custom'
  doq: 'quic://dns.example'
  doh: 'https://dns.example/dns-query'
}
routing {
  request {
    qname(suffix:example.test) -> h3up
    fallback: doq
  }
  response {
    upstream(asis) -> doh
    ip(203.0.113.0/24) -> reject
    fallback: accept
  }
}
`)

    expect(parsed.upstreams.map(({ name, link }) => ({ name, link }))).toEqual([
      { name: 'h3up', link: 'h3://dns.example/custom' },
      { name: 'doq', link: 'quic://dns.example' },
      { name: 'doh', link: 'https://dns.example/dns-query' },
    ])
    expect(parsed.responseRules.map(({ matcher, target }) => ({ matcher, target }))).toEqual([
      { matcher: 'upstream(asis)', target: 'doh' },
      { matcher: 'ip(203.0.113.0/24)', target: 'reject' },
      { matcher: 'fallback', target: 'accept' },
    ])

    expect(generateDNSConfig(parsed)).toContain("h3up: 'h3://dns.example/custom'")
    expect(generateDNSConfig(parsed)).toContain('upstream(asis) -> doh')
    expect(generateDNSConfig(parsed)).toContain('ip(203.0.113.0/24) -> reject')
    expect(generateDNSConfig(parsed)).toContain('fallback: accept')
  })

  it('preserves comments and unknown lines in their original DNS blocks', () => {
    const parsed = parseDNSConfig(`
# outer comment
upstream {
  # upstream comment
  doh: 'https://resolver.example/dns-query#fragment' # keep upstream note
  include_upstreams('private.dae')
}
routing {
  # routing comment
  strategy: strict
  request {
    # request comment
    qname(suffix:example.test) -> doh # keep request note
    custom_request_directive()
  }
  response {
    # response comment
    ip(203.0.113.0/24) -> accept # keep response note
    custom_response_directive()
  }
}
`)

    expect(parsed.upstreams[0].link).toBe('https://resolver.example/dns-query#fragment')
    expect(parsed.requestRules[0].target).toBe('doh')
    expect(parsed.responseRules[0].target).toBe('accept')
    expect(parsed.preserved).toEqual({
      upstream: ['# upstream comment', '# keep upstream note', "include_upstreams('private.dae')"],
      resolver: [],
      routing: ['# routing comment', 'strategy: strict'],
      request: ['# request comment', '# keep request note', 'custom_request_directive()'],
      response: ['# response comment', '# keep response note', 'custom_response_directive()'],
    })

    const generated = generateDNSConfig(parsed)
    expect(generated).toContain('# outer comment')
    expect(generated).toContain("doh: 'https://resolver.example/dns-query#fragment'")
    expect(generated).toContain('  strategy: strict')
    expect(generated).toContain('    custom_request_directive()')
    expect(generated).toContain('    custom_response_directive()')
    expect(parseDNSConfig(generated).preserved).toEqual(parsed.preserved)
  })
})

describe('bootstrap directive', () => {
  it.each(['[2400:3200::1]:53', '1.1.1.1:5353'])('preserves %s through both editor modes', (value) => {
    const config = parseDNSConfig(`dns {
      bootstrap: '${value}' cache_ttl: 15 # keep this
      hosts { bootstrap: '192.0.2.10' }
      upstream { secure: 'https://dns.example/dns-query' }
    }`)
    expect(config.bootstrap).toBe(value)
    expect(config.cacheTtl).toBe(15)
    expect(config.others).toContain('# keep this')
    expect(config.others).toContain("bootstrap: '192.0.2.10'")
    const rendered = generateDNSConfig({ ...config, bootstrap: '127.0.0.1:5353' })
    expect(rendered).not.toContain(value)
    expect(parseDNSConfig(rendered).bootstrap).toBe('127.0.0.1:5353')
    expect(parseDNSConfig(generateDNSConfig({ ...config, bootstrap: '' })).bootstrap).toBeUndefined()
  })
})

describe('dNS response capacity', () => {
  it('preserves automatic sizing and limits without rewriting other directives', () => {
    const base = 'cache_ttl: 3600\nstale_retention: 30\n# cache_size: 77\n'
    const config = parseDNSConfig(base)
    expect(config.cacheSize).toBeUndefined()
    for (const size of [0, 256, 8192, 16385, 262144]) {
      const text = generateDNSConfig({ ...config, cacheSize: size })
      expect(parseDNSConfig(text)).toMatchObject({ cacheSize: size, cacheTtl: 3600, staleRetention: 30 })
      expect(generateDNSConfig({ ...parseDNSConfig(text), cacheSize: undefined })).toEqual(generateDNSConfig(config))
    }
  })
  it('rejects ambiguous or invalid entry counts', () => {
    for (const raw of ['-1', '255', '262145', '1s', '512.0', '0x400', '0\ncache_size: 256'])
      expect(() => parseDNSConfig(`cache_size: ${raw}`)).toThrow()
  })
})
