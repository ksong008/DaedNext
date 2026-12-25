import { describe, expect, it } from 'vitest'
import { editFallback } from '~/utils/dnsAddress'
import { createDNSFormDocument } from './document'
import { fallbackConflict, rawFallback } from './fallbackConflict'
import { validateDNSFormValues } from './validation'

const primary = { name: 'ali', link: 'udp://223.5.5.5:53' }
const resolver = editFallback('223.5.5.5')

describe('emergency DNS provider warning', () => {
  it('names all matching literal upstreams across transports, ports and paths', () => {
    expect(
      fallbackConflict(resolver, [
        primary,
        { name: 'dot', link: 'tls://223.5.5.5:853' },
        { name: 'doh', link: 'https://223.5.5.5/dns-query' },
        { name: 'other', link: 'tcp+udp://223.5.5.50:53' },
        { name: 'name', link: 'https://dns.example/223.5.5.5' },
      ]),
    ).toEqual({ ip: '223.5.5.5', upstreams: 'ali, dot, doh' })
  })

  it('normalizes IPv6 literals and mapped IPv4', () => {
    const v6 = { name: 'v6', link: 'quic://[2001:0db8:0:0::1]:853' }
    expect(fallbackConflict(editFallback('2001:db8::1'), [v6])).toEqual({ ip: '2001:db8::1', upstreams: 'v6' })
    expect(fallbackConflict(editFallback('[::ffff:223.5.5.5]:53'), [primary])?.upstreams).toBe('ali')
  })

  it('ignores blank, invalid, different and legacy entries', () => {
    for (const entry of [
      undefined,
      editFallback(''),
      '223.5.5.5:53',
      editFallback('223.5.5.5:0'),
      editFallback('1.1.1.1'),
    ]) {
      expect(fallbackConflict(entry, [primary])).toBeUndefined()
    }
  })

  it('reads the current global directive without using comments or quoted examples', () => {
    const comment = "# fallback_resolver: 'tcp+udp://1.1.1.1:53'\n"
    expect(rawFallback(`${comment}log: 'fallback_resolver: tcp+udp://1.1.1.1:53'`)).toBe('')
    for (const quote of ["'", '"', '']) {
      const value = `${quote}tcp+udp://223.5.5.5:53${quote}`
      const draft = `${comment}global { fallback_resolver: ${value} }`
      expect(fallbackConflict(rawFallback(draft), [primary])?.upstreams).toBe('ali')
    }
    expect(rawFallback("fallback_resolver: ''")).toBe('')
  })

  it('warns without rejecting a matching profile and ignores Bootstrap on a later edit', () => {
    const text = "bootstrap: '223.5.5.5:53'\nupstream { ali: 'udp://223.5.5.5:53' }"
    const read = (draft: string) => createDNSFormDocument(draft).document.parsed.upstreams
    expect(fallbackConflict(resolver, read(text))?.upstreams).toBe('ali')
    expect(validateDNSFormValues({ name: 'my dns', text })).toEqual({})
    expect(fallbackConflict(resolver, read(text.replace('udp://223.5.5.5', 'udp://dns.example')))).toBeUndefined()
  })
})
