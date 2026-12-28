import type { SimpleRouting } from './templates'
import { describe, expect, it } from 'vitest'

import { buildRoutingTemplate, detectSimpleMode, renderSimpleRouting, simpleRoutingForText } from './templates'

const group = 'home-proxy'
const header = 'pname(NetworkManager, systemd-resolved, dnsmasq) -> must_direct\ndip(geoip:private) -> direct'
const cn = 'dip(geoip:cn) -> direct\ndomain(geosite:cn) -> direct'
const fallback = `fallback: ${group}`
const standard = [header, cn, fallback].join('\n')
const addresses = ['02:00:00:00:00:01', 'Aa:bb:CC:dd:EE:ff']
const mac = `mac('${addresses[0]}') -> ${group}`

describe('simple routing templates', () => {
  it.each(['gfw', 'nonCn', 'cnOnly', 'global', 'macOnly'] as const)('round-trips %s with either MAC action', (mode) => {
    const text = buildRoutingTemplate(mode, group)
    expect(detectSimpleMode(text, group)).toEqual({ mode, macControlEnabled: false, macList: [], macAction: 'proxy' })
    for (const macAction of ['proxy', 'direct'] as const) {
      const text = buildRoutingTemplate(mode, group, addresses, macAction)
      expect(detectSimpleMode(text, group)).toEqual({ mode, macControlEnabled: true, macList: addresses, macAction })
    }
  })

  it('accepts indentation, CRLF, blank lines and valid MAC quoting', () => {
    const text = [header, '', `mac("${addresses[0]}", ${addresses[1]}) -> direct`, cn, fallback].join('\n')
    expect(detectSimpleMode(text.replaceAll('\n', '\r\n  '), group)).toEqual({
      mode: 'nonCn',
      macControlEnabled: true,
      macList: addresses,
      macAction: 'direct',
    })
  })

  it.each([
    ['custom process', standard.replace(header.split('\n')[0], 'pname(custom_test) -> block')],
    ['extra process', `pname(custom_test) -> direct\n${standard}`],
    ['changed private action', standard.replace('private) -> direct', 'private) -> block')],
    ['extra condition', standard.replace('private)', 'private) && dport(80)')],
    ['missing header', `${cn}\n${fallback}`],
    ['reversed rules', standard.split('\n').reverse().join('\n')],
    ['reordered rules', [header, ...cn.split('\n').reverse(), fallback].join('\n')],
    ['other domain action', [header, 'domain(geosite:gfw) -> other', fallback].join('\n')],
    ['extra duplicate', [header, cn, cn, fallback].join('\n')],
    ['second fallback', `${standard}\nfallback: block`],
    ['same-line fallback suffix', `${standard}:other`],
    ['commented exception', `# dport(443) -> block\n${standard}`],
    ['inline comment', standard.replace('must_direct', 'must_direct # keep this')],
    ['extra MAC', [header, mac, mac, cn, fallback].join('\n')],
    ['late MAC', [header, cn, mac, fallback].join('\n')],
    ['unknown MAC group', [header, mac.replace(group, 'other'), cn, fallback].join('\n')],
    ['blocked MAC', [header, mac.replace(group, 'block'), cn, fallback].join('\n')],
    ['empty MAC', [header, 'mac() -> direct', cn, fallback].join('\n')],
    ['empty MAC element', [header, mac.replace(')', ',)'), cn, fallback].join('\n')],
    ['invalid MAC', [header, 'mac(bad) -> direct', cn, fallback].join('\n')],
    ['mismatched quotes', [header, mac.replace("'", '"'), cn, fallback].join('\n')],
  ])('keeps %s in the advanced editor', (_, text) => {
    expect(detectSimpleMode(text, group)).toBeUndefined()
  })

  it('checks the current group even if only the MAC rule references it', () => {
    const text = buildRoutingTemplate('macOnly', group, addresses)
    expect(detectSimpleMode(text, 'other')).toBeUndefined()
  })
})

describe('routing editor synchronization', () => {
  const pending: SimpleRouting = { mode: 'nonCn', macControlEnabled: true, macList: [''], macAction: 'direct' }

  it('keeps unfinished MAC controls while the text still matches', () => {
    expect(renderSimpleRouting(pending, group)).toBe(standard)
    expect(simpleRoutingForText(standard, group, pending)).toBe(pending)
  })

  it('never restores a previous template over custom text or a different target', () => {
    expect(simpleRoutingForText(`# keep this\n${standard}`, group, pending)).toBeUndefined()
    expect(simpleRoutingForText(standard, 'other', pending)).toBeUndefined()
  })

  it('re-reads changed mode, addresses and target from the current text', () => {
    const edited = buildRoutingTemplate('global', group, addresses, 'proxy')
    expect(simpleRoutingForText(edited, group, pending)).toEqual({
      mode: 'global',
      macList: addresses,
      macControlEnabled: true,
      macAction: 'proxy',
    })
  })

  it('clears stale controls on an empty document', () => {
    expect(simpleRoutingForText('', group, pending)).toEqual({
      mode: 'gfw',
      macList: [],
      macControlEnabled: false,
      macAction: 'proxy',
    })
  })
})
