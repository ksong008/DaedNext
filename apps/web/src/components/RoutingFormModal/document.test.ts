import { describe, expect, it } from 'vitest'
import { kindNames, kinds, parseCondition, renderCondition, validCondition } from './conditions'
import { changeDocument, conflicts, destination, parseDocument, writeRule } from './document'
import { buildRoutingTemplate, modes } from './templates'

const mac = '02:00:00:00:00:01'
const block = 'dport(443) -> block'
const custom = "domain(regex:'^a(#b|c)$') -> rules(mark:1)"
const fallback = 'fallback: direct'
const mixed = ['# keep', '', '  domain ( geosite:cn )  ->  "Hong Kong"   # local', custom, block, fallback].join('\r\n')

describe('routing document', () => {
  it.each(modes)('edits every rule in %s without rewriting a preset', (mode) => {
    const rows = parseDocument(buildRoutingTemplate(mode, 'home', [mac]))
    for (const row of rows) {
      expect(row.rule).toBeDefined()
      expect(writeRule(row.rule!, row)).toBe(row.raw)
    }
  })
  it.each(kindNames)('round-trips a negated %s list', (kind) => {
    const c = { kind, not: true, value: kinds[kind][2] }
    expect(validCondition(c)).toBe(true)
    expect(parseCondition(renderCondition(c))).toEqual(c)
  })
  it('preserves comments, spaces, unknown rules, quotes, CRLF and final newline', () => {
    const text = `${mixed}\r\n`
    const rows = parseDocument(text)
    expect(rows[3].rule).toBeUndefined()
    const row = rows[2]
    expect(row.rule?.target).toBe('Hong Kong')
    expect(changeDocument(rows, { type: 'edit', row, rule: { ...row.rule!, target: 'Tokyo' } })).toBe(
      text.replace('"Hong Kong"', 'Tokyo'),
    )
    expect(
      changeDocument(rows, {
        type: 'edit',
        row,
        rule: { conditions: [{ kind: 'geosite', value: 'jp', not: true }], target: 'Hong Kong' },
      }),
    ).toBe(text.replace('domain ( geosite:cn )  ->  ', '!domain(geosite:jp) -> '))
    expect(changeDocument(rows, { type: 'remove', row })).toContain(`  # local\r\n${custom}`)
  })
  it('adds before fallback and quotes MAC, IPv6 and special destinations', () => {
    const rule = {
      conditions: [
        { kind: 'mac' as const, value: mac, not: false },
        { kind: 'dip' as const, value: '2001:db8::/32', not: true },
      ],
      target: 'HK #1',
    }
    const text = changeDocument(parseDocument(mixed), { type: 'add', rule })
    expect(text).toBe(mixed.replace(fallback, `mac('${mac}') && !dip('2001:db8::/32') -> "HK #1"\r\n${fallback}`))
    expect(parseDocument(text)[5].rule).toEqual(rule)
    expect(() =>
      changeDocument(parseDocument(text), { type: 'add', rule: { conditions: [], target: 'direct' } }),
    ).toThrow()
  })
  it('keeps comments, read-only fragments and fallback anchored when sorting', () => {
    const rows = parseDocument(mixed)
    expect(changeDocument(rows, { type: 'move', row: rows[2], to: rows[4] })).toBe(mixed)
    const extra = `${block}\n# keep\n\nsip(192.0.2.1) -> direct\n${fallback}`
    const movable = parseDocument(extra)
    expect(changeDocument(movable, { type: 'move', row: movable[3], to: movable[0] })).toBe(
      `sip(192.0.2.1) -> direct\n# keep\n\n${block}\n${fallback}`,
    )
  })
  it('toggles commented rules and flags duplicate active expressions', () => {
    const rows = parseDocument(mixed)
    const text = changeDocument(rows, { type: 'toggle', row: rows[2] })
    const off = parseDocument(text)
    expect(off[2].disabled).toBe(true)
    expect(changeDocument(off, { type: 'toggle', row: off[2] })).toBe(mixed)
    const copy = parseDocument(changeDocument(rows, { type: 'copy', row: rows[4] }))
    expect(conflicts(copy).get(6)).toBe(5)
    expect(conflicts(parseDocument(changeDocument(copy, { type: 'toggle', row: copy[4] }))).size).toBe(0)
    expect(conflicts(parseDocument(`${fallback}\nfallback: home`)).get(2)).toBe(1)
    expect(off[2].raw).toBe('  # domain ( geosite:cn )  ->  "Hong Kong"   # local')
  })
  it.each([
    'dport(65536)',
    'sport(500-4)',
    'sip(not-ip)',
    'l4proto(icmp)',
    'dip(10.0.0.0/40)',
    'domain(geosite:cn,regex:test)',
    'mac(bad)',
    'domain()',
    'ipversion(5)',
    'dport(1,,2)',
  ])('does not rewrite %s', (expr) => {
    const rows = parseDocument(`${expr} -> block\n${fallback}`)
    expect(rows[0].rule).toBeUndefined()
    expect(rows[1].rule?.target).toBe('direct')
  })
  it.each([
    `domain(regex:'a\n${block}\nb') -> direct`,
    `domain(geosite:cn) &&\n# comment\n${block}`,
    `routing {\n${block}\n}`,
    `${block}\n(mark:1)`,
  ])('protects multiline syntax %s', (fragment) => {
    const rows = parseDocument(`${fragment}\n${fallback}`)
    expect(rows.slice(0, -1).every((row) => !row.rule)).toBe(true)
    expect(rows.at(-1)?.rule?.target).toBe('direct')
  })
})

it('does not append a rule inside a multiline expression', () => {
  const rows = parseDocument("domain(regex:'line\n# unfinished")
  expect(rows.at(-1)?.unfinished).toBe(true)
  expect(() => changeDocument(rows, { type: 'add', rule: { conditions: [], target: 'direct' } })).toThrow()
})

describe('simple routing round trips', () => {
  const bank = 'domain(geosite:category-bank-cn, geosite:boc@!cn, geosite:synology) -> direct'
  const quic =
    'domain(geosite:category-ai-!cn, geosite:google, geosite:category-entertainment, geosite:gfw, geosite:github, geosite:spotify) && l4proto(udp) && dport(443) -> block'
  const media = 'domain(suffix: cn2gias.uk, suffix: sntp.uk, keyword: emby) -> sntp'

  it.each([bank, quic, media])('can add and edit %s', (text) => {
    const [row] = parseDocument(text)
    expect(row.rule).toBeDefined()
    expect(writeRule(row.rule!, row)).toBe(text)
    const added = changeDocument(parseDocument(fallback), { type: 'add', rule: row.rule! })
    expect(parseDocument(added)[0].rule).toEqual(row.rule)
    expect(changeDocument([row], { type: 'edit', row, rule: { ...row.rule!, target: 'must_proxy' } })).toBe(
      text.replace(/-> .+$/, '-> must_proxy'),
    )
  })

  it('keeps OR inside the call and AND between calls, with independent negation', () => {
    const expr = '!domain(geosite:boc@!cn, suffix:alpha.org, keyword:video, suffix:beta.org) && !l4proto(udp)'
    const [row] = parseDocument(`${expr} -> must_proxy`)
    expect(row.rule?.conditions).toHaveLength(2)
    const [domain, protocol] = row.rule!.conditions
    expect(domain).toEqual({
      kind: 'geosite',
      value: 'boc@!cn',
      not: true,
      alternatives: [
        { kind: 'suffix', value: 'alpha.org' },
        { kind: 'keyword', value: 'video' },
        { kind: 'suffix', value: 'beta.org' },
      ],
    })
    expect(renderCondition({ ...domain, not: false })).toBe(expr.slice(1).split(' && ')[0])
    expect(renderCondition(protocol)).toBe('!l4proto(udp)')
    expect(parseDocument(quic)[0].rule?.conditions[0].not).toBe(false)
    expect(parseDocument(bank)[0].rule?.conditions[0].not).toBe(false)
  })

  it.each(['#', '# ', '#   ', '##', '# daed:off '])(
    'recognizes %s only for a complete rule and preserves comments',
    (prefix) => {
      const text = `  ${prefix}${media}  # note\r\n`
      const rows = parseDocument(text)
      const row = rows[0]
      expect(row.disabled).toBe(true)
      expect(row.rule?.target).toBe('sntp')
      expect(writeRule(row.rule!, row)).toBe(row.raw)
      const edited = changeDocument(rows, { type: 'edit', row, rule: { ...row.rule!, target: 'direct' } })
      expect(edited).toBe(text.replace('-> sntp', '-> direct'))
      const enabled = changeDocument(rows, { type: 'toggle', row })
      expect(enabled).toBe(`  ${media}  # note\r\n`)
      const [on] = parseDocument(enabled)
      expect(changeDocument([on], { type: 'toggle', row: on })).toBe(`  # ${media}  # note\r\n`)
    },
  )
  it.each([
    '# Notes -> proxy',
    '# Example: dport(443) -> block',
    '# domain(geosite:boc@!cn) -> direct added later',
    '# domain(',
    '# random "quote',
    '# dport(0) ->',
    '# ===== rules =====',
    '# dport(65536) -> proxy',
  ])('leaves %s as a note', (note) => {
    const rows = parseDocument(`${note}\n${bank}`)
    expect(rows[0].note).toBe(note)
    expect(rows[0].rule).toBeUndefined()
    expect(rows[1].rule).toBeDefined()
  })
  it('handles explicit domain keys without rewriting the original on a target change', () => {
    const text = 'domain(domain: a.test, suffix:b.test, full:c.test) -> direct'
    const [row] = parseDocument(text)
    expect(row.rule?.conditions[0].kind).toBe('domain')
    expect(writeRule({ ...row.rule!, target: 'must_direct' }, row)).toBe(text.replace('-> direct', '-> must_direct'))
  })
  it('rejects unsupported alternates and invalid attribute names', () => {
    for (const arg of [
      'geosite:cn, regex:.*',
      'geosite:boc@!',
      'geosite:boc@@cn',
      'geosite:!cn',
      'geosite:abc!cn',
      'keyword:!cn',
    ]) {
      expect(parseCondition(`domain(${arg})`)).toBeUndefined()
    }
  })
  it('keeps control actions distinct from a must prefix on a group or built-in action', () => {
    for (const name of ['proxy', 'Streaming', 'direct', 'block', 'Hong Kong']) {
      expect(destination(`must_${name}`)).toEqual({ name, must: true, special: false })
      expect(destination(name).must).toBe(false)
    }
    expect(destination('must_rules')).toEqual({ name: 'must_rules', must: false, special: true })
    expect(destination('must_rules', true)).toEqual({ name: 'rules', must: true, special: false })
  })
})

describe('mixed IP alternatives', () => {
  it.each([
    "dip(224.0.0.0/3, 'ff00::/8', geoip:private) -> direct",
    "!sip(geoip:private, 'fd00::/8', 192.0.2.1, geoip:cn) && dport(443) -> must_proxy",
    "# dip(geoip:private, 'ff00::/8', geoip:cn) -> direct # keep",
  ])('edits a single call with both addresses and GeoIP: %s', (text) => {
    const [row] = parseDocument(text)
    expect(row.rule).toBeDefined()
    const rule = row.rule!
    expect(renderCondition(rule.conditions[0])).toBe(text.replace(/^# /, '').split(/ && | -> /)[0])
    expect(writeRule({ ...rule, target: 'block' }, row)).toBe(text.replace(/-> \w+/, '-> block'))
    const added = changeDocument(parseDocument(fallback), { type: 'add', rule })
    expect(parseDocument(added)[0].rule).toEqual(rule)
  })
  it('rejects incompatible selectors and invalid address lists', () => {
    const condition = { kind: 'dip', value: '224.0.0.0/3', not: false } as const
    expect(validCondition({ ...condition, alternatives: [{ kind: 'sourceGeoip', value: 'cn' }] })).toBe(false)
    expect(validCondition({ ...condition, alternatives: [{ kind: 'suffix', value: 'test' }] })).toBe(false)
    expect(parseCondition("dip('ff00::/129', geoip:private)")).toBeUndefined()
    expect(parseCondition('dip(192.0.2.1, geosite:cn)')).toBeUndefined()
  })
})
