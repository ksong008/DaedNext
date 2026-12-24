import { describe, expect, it } from 'vitest'

import { validateDNSFormValues } from './validation'

describe('dNS form validation', () => {
  it('rejects whitespace-only names and DNS documents', () => {
    expect(validateDNSFormValues({ name: '  ', text: '\n\t' })).toEqual({
      name: 'required',
      text: 'required',
    })
  })

  it('accepts non-empty values without rewriting user text', () => {
    expect(validateDNSFormValues({ name: ' default ', text: ' upstream {} ' })).toEqual({})
  })
})

describe('bootstrap DNS', () => {
  const validate = (text: string) => validateDNSFormValues({ text, name: 'test' }).text
  it.each(['https', 'tls', 'quic', 'h3', 'http3', 'tcp', 'udp', 'tcp+udp', 'udp+tcp'])(
    'requires Bootstrap when a %s hostname is present alongside an IP',
    (scheme) => {
      const body = `upstream {\n ip: 'udp://1.1.1.1'\n second: '${scheme}://dns.example:443/dns-query'\n}`
      expect(validate(body)).toBe('bootstrapRequired')
      expect(validate(`dns { bootstrap: '[2400:3200::1]:53' ${body} }`)).toBeUndefined()
      expect(validate(`bootstrap: 1.1.1.1:53\n${body}`)).toBeUndefined()
    },
  )
  it.each(['1.1.1.1', '1.1.1.1:443/path', '[::1]', '[::1]:443/path', '2001:db8::1'])(
    'does not require Bootstrap for literal %s',
    (host) => {
      expect(validate(`upstream { ip: 'https://${host}' }`)).toBeUndefined()
    },
  )
  it.each([
    '',
    'resolver.test:53',
    'https://1.1.1.1',
    '1.1.1.1',
    '1.1.1.1:0',
    '[::]:53',
    '0.0.0.0:53',
    '001.0.0.1:53',
    '224.0.0.1:53',
    '[::1]:65536',
    '[ff02::1]:53',
    '[::ffff:0.0.0.0]:53',
    '[:::1]:53',
  ])('rejects invalid address %s even without a hostname', (value) => {
    expect(validate(`bootstrap: '${value}'`)).toBe('bootstrapInvalid')
  })
  it('requires quotes around a bracketed IPv6 endpoint in advanced mode', () => {
    expect(validate('bootstrap: [2400:3200::1]:53')).toBe('bootstrapQuoteIPv6')
    expect(validate('bootstrap: "[2400:3200::1]:53"')).toBeUndefined()
  })
  it('does not accept duplicate directives or use commented addresses', () => {
    expect(validate("bootstrap: '1.1.1.1:53' bootstrap: '[::1]:53'")).toBe('bootstrapInvalid')
    expect(validate("# bootstrap: '1.1.1.1:53'\nupstream { a: 'tls://dns.example' }")).toBe('bootstrapRequired')
  })
})

it('checks compact upstream lists and wrapped documents with outer comments', () => {
  const body = "upstream { a: 'udp://1.1.1.1' b: 'tls://dns.example' }"
  expect(validateDNSFormValues({ name: 'test', text: body }).text).toBe('bootstrapRequired')
  const text = `# legacy\ndns { bootstrap: '1.1.1.1:53' ${body} } # retained`
  expect(validateDNSFormValues({ name: 'test', text })).toEqual({})
})
