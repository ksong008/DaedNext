import { describe, expect, it } from 'vitest'
import { draftBindings, filterDraft, poolDocument, poolDrafts } from './subscription_filters'

describe('subscription filter editor', () => {
  it('includes edits to existing bindings without changing membership', () => {
    const unchanged = filterDraft({ nameFilterRegex: '^JP' })
    const changed = {
      ...filterDraft({ nameFilterRegex: 'HK' }),
      include: '香港',
      protocols: ['trojan'],
      exclude: '维护',
    }
    expect(draftBindings(['4', '5'], { '4': changed, '5': unchanged })).toEqual([
      { subscriptionId: 4, nameFilter: { version: 1, include: '香港', exclude: '维护', protocols: ['trojan'] } },
      { subscriptionId: 5, nameFilterRegex: '^JP' },
    ])
  })
  it('retains an advanced tree and refuses malformed edits', () => {
    const condition = { not: { protocol: 'ss' } }
    const draft = filterDraft({ nameFilter: { version: 1, condition } })
    expect(draftBindings(['1'], { '1': draft })?.[0].nameFilter?.condition).toEqual(condition)
    expect(draftBindings(['1'], { '1': { ...draft, condition: '{' } })).toBeNull()
  })
})

it('round trips OR rows, preset identifiers and independent exclusion text', () => {
  const rules = [
    { include: 'HK', protocols: ['trojan', 'vless'] },
    { include: 'JP', exclude: 'test' },
  ]
  const source = {
    version: 1 as const,
    rules,
    globalExclude: { regex: 'maintenance', presets: ['info_nodes' as const] },
  }
  const rows = poolDrafts(source)
  expect(poolDocument(rows, source.globalExclude)?.filter).toEqual(source)
  expect(poolDocument([{ id: 1, value: filterDraft() }], source.globalExclude)).toBeNull()
  expect(poolDocument([], { regex: '', presets: [] })).toEqual({ filter: null })
})
