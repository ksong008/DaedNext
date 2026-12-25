import { describe, expect, it } from 'vitest'
import { createDNSFormDocument, updateDNSFormDocumentFromCode, updateDNSFormDocumentFromSimple } from './document'
import { generateDNSConfig, parseDNSConfig } from './parser'
import { changeDnsNames, resolverInUse, resolverIssue } from './resolvers'
import { validateDNSFormValues } from './validation'

const upstreams = `upstream {
  ali: 'udp://223.5.5.5' dnspod: 'udp://119.29.29.29'
  cf: 'udp://1.1.1.1' google: 'udp://8.8.8.8'
}`

const pair = `dns {
${upstreams}
resolver {
  domestic: 'parallel(ali, dnspod)' # keep domestic
  world: "parallel(cf,google)"
}
routing {
  request {
    qtype(a,aaaa) -> domestic
    fallback: world
  }
  response {
    upstream(world) -> accept
    qname(suffix:world.test) && upstream(ali, dnspod) -> world
    ip(geoip:cn) -> accept
    fallback: accept
  }
}
}`

describe('dns resolver groups', () => {
  it('round trips a two-pair config through both modes without leaving a second block', () => {
    const { document } = createDNSFormDocument(pair)
    const parsed = document.parsed
    expect(parsed.others).toBe('')
    expect(parsed.resolvers).toMatchObject([
      { name: 'domestic', strategy: 'parallel', members: ['ali', 'dnspod'] },
      { name: 'world', strategy: 'parallel', members: ['cf', 'google'] },
    ])
    parsed.resolvers[1].strategy = 'ordered'
    parsed.resolvers[1].members.reverse()
    const next = updateDNSFormDocumentFromSimple(parsed)
    expect(next.text.match(/resolver \{/g)).toHaveLength(1)
    expect(next.text).toContain('# keep domestic')
    expect(next.text).toContain("world: 'ordered(google,cf)'")
    expect(next.text).toContain('upstream(world) -> accept')
    const sync = updateDNSFormDocumentFromCode(next, next.text.replace('ordered', 'staggered'))
    expect(sync.document.parsed.resolvers[1].strategy).toBe('staggered')
    expect(sync.document.parsed.resolvers[1].members).toEqual(['google', 'cf'])
    expect(validateDNSFormValues({ name: 'ok', text: next.text })).toEqual({})
  })

  it('preserves aliases, nested groups, comments and unknown syntax in an unwrapped fragment', () => {
    const source = `${upstreams}
resolver {
  # rule for cf
  alias: 'cf' local: 'staggered(ali,dnspod)'
  total: 'staggered(local,alias)'
  foo: 'future(foo)' # extra
}
views { raw: 'resolver { a }' }`
    const parsed = parseDNSConfig(source)
    expect(parsed.resolvers).toHaveLength(2)
    expect(resolverIssue(parsed, parsed.resolvers[1])).toBeUndefined()
    const next = generateDNSConfig(parsed)
    for (const value of [
      '# rule for cf',
      "alias: 'cf'",
      "foo: 'future(foo)'",
      '# extra',
      "views { raw: 'resolver { a }' }",
    ])
      expect(next).toContain(value)
    expect(parseDNSConfig(next).preserved.resolver).toEqual(parsed.preserved.resolver)
    expect(next).not.toMatch(/^dns\s*\{/)
  })

  it('updates rule targets, fallback and upstream() after partial renames without touching names in qname()', () => {
    let parsed = parseDNSConfig(pair)
    for (const name of ['', 'ali', 'global-dns']) {
      parsed = changeDnsNames(parsed, { resolvers: parsed.resolvers.map((g, i) => (i === 1 ? { ...g, name } : g)) })
    }
    parsed = changeDnsNames(parsed, {
      upstreams: parsed.upstreams.map((u, i) => (i === 0 ? { ...u, name: 'ali2' } : u)),
    })
    const text = generateDNSConfig(parsed)
    expect(text).toContain('fallback: global-dns')
    expect(text).toContain('upstream(global-dns) -> accept')
    expect(text).toContain('qname(suffix:world.test) && upstream(ali2, dnspod) -> global-dns')
    expect(text).toContain('parallel(ali2,dnspod)')
    expect(text).toContain('# keep domestic')
    expect(resolverInUse(parsed, parsed.resolvers[1])).toBe(true)
    expect(resolverInUse({ ...parsed, requestRules: [], responseRules: [] }, parsed.resolvers[1])).toBe(false)
  })

  it('keeps aliases in sync and protects inline groups against stale member names', () => {
    const parsed = parseDNSConfig(`${upstreams}
resolver { x: 'ali' }
routing { request { fallback: ordered(ali,cf) } }`)
    const changed = changeDnsNames(parsed, {
      upstreams: parsed.upstreams.map((u) => (u.name === 'ali' ? { ...u, name: 'one' } : u)),
    })
    expect(generateDNSConfig(changed)).toContain("x: 'one'")
    expect(changed.requestRules[0].target).toBe('ordered(one,cf)')
  })

  it('does not invent a group for an old document or a nested unrelated block', () => {
    const old = parseDNSConfig("views { resolver { test: 'ordered(a,b)' } }")
    expect(old.resolvers).toHaveLength(0)
    expect(old.others).toContain('resolver {')
    expect(generateDNSConfig(parseDNSConfig(upstreams))).not.toContain('resolver')
  })

  it.each([
    ["local: 'parallel(ali)'", 'resolverTooFew'],
    ["local: 'ordered(ali,ali)'", 'resolverDuplicateMember'],
    ["local: 'ordered(ali,missing)'", 'resolverMissing'],
    ["local: 'parallel(ali,cf)' local: 'ordered(ali,dnspod)'", 'resolverDuplicateName'],
    ["local: 'ali' local: 'ordered(ali,dnspod)'", 'resolverDuplicateName'],
    ["ali: 'parallel(ali,cf)'", 'resolverDuplicateName'],
    ["asis: 'parallel(ali,cf)'", 'resolverInvalidName'],
    ["local: 'ordered(ali,other)' other: 'ordered(cf,local)'", 'resolverInvalidNested'],
    ["local: 'parallel(ali,other)' other: 'ordered(cf,google)'", 'resolverInvalidNested'],
    ["local: 'ordered(ali,other)' other: 'ordered(cf,ali)'", 'resolverDuplicateMember'],
    ["local: 'ordered(ali,other)' other: 'ali'", 'resolverDuplicateMember'],
  ])('rejects invalid groups in advanced mode %s', (entries, error) => {
    expect(validateDNSFormValues({ name: 'test', text: `${upstreams} resolver { ${entries} }` }).text).toBe(error)
  })
})

it('renames only an actual source inside a compound matcher', () => {
  const config = parseDNSConfig(pair)
  config.responseRules[0].matcher = "qname(regex:'upstream(world)') && upstream (world)"
  config.requestRules[0].target = 'parallel(world, ali)'
  const next = changeDnsNames(config, {
    resolvers: config.resolvers.map((group) => (group.name === 'world' ? { ...group, name: 'foreign' } : group)),
  })
  expect(next.responseRules[0].matcher).toBe("qname(regex:'upstream(world)') && upstream (foreign)")
  expect(next.requestRules[0].target).toBe('parallel(foreign, ali)')
  expect(next.responseRules[0].target).toBe('accept')
})

it('does not steal rule references when creating a group that temporarily shadows an alias', () => {
  const config = parseDNSConfig(`${upstreams}
resolver { alias: 'ali' group: 'ordered(cf,google)' }
routing { request { fallback: alias } }`)
  config.resolvers[0].name = 'alias'
  const next = changeDnsNames(config, { resolvers: [{ ...config.resolvers[0], name: 'new' }] })
  expect(next.requestRules[0].target).toBe('alias')
})

it('retains four named policies with three or four shared upstreams and separate rule targets', () => {
  const config = parseDNSConfig(`${upstreams}
resolver {
  domestic: 'parallel(ali,dnspod,cf)'
  world: 'ordered(dnspod,google,cf)'
  backup: 'staggered(cf,dnspod,ali,google)'
  extra: 'parallel(google,ali,cf,dnspod)'
}
routing {
  request {
    qtype(a) -> domestic
    qtype(aaaa) -> world
    qtype(https) -> backup
    fallback: extra
  }
  response {
    upstream(extra) -> accept
    fallback: accept
  }
}`)
  const text = generateDNSConfig(config)
  expect(validateDNSFormValues({ name: 'test', text })).toEqual({})
  const restored = parseDNSConfig(text)
  expect(restored.resolvers.map((g) => g.members.length)).toEqual([3, 3, 4, 4])
  expect(restored.resolvers[1].members).toEqual(['dnspod', 'google', 'cf'])
  expect(restored.requestRules.map((rule) => rule.target)).toEqual(['domestic', 'world', 'backup', 'extra'])
  expect(restored.resolvers.every((g) => resolverInUse(restored, g))).toBe(true)
})
