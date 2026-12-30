import { describe, expect, it } from 'vitest'
import { kindNames, kinds, parseCondition, renderCondition, validCondition } from './conditions'
import { changeDocument, conflicts, parseDocument, writeRule } from './document'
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
  it('toggles only the explicit marker and flags duplicate active expressions', () => {
    const rows = parseDocument(mixed)
    const text = changeDocument(rows, { type: 'toggle', row: rows[2] })
    const off = parseDocument(text)
    expect(off[2].disabled).toBe(true)
    expect(changeDocument(off, { type: 'toggle', row: off[2] })).toBe(mixed)
    const copy = parseDocument(changeDocument(rows, { type: 'copy', row: rows[4] }))
    expect(conflicts(copy).get(6)).toBe(5)
    expect(conflicts(parseDocument(changeDocument(copy, { type: 'toggle', row: copy[4] }))).size).toBe(0)
    expect(conflicts(parseDocument(`${fallback}\nfallback: home`)).get(2)).toBe(1)
    expect(parseDocument(`# ${block}`)[0].rule).toBeUndefined()
  })
  it.each([
    'dport(65536)',
    'sport(500-4)',
    'sip(not-ip)',
    'l4proto(icmp)',
    'dip(10.0.0.0/40)',
    'domain(geosite:cn,full:example.com)',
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
