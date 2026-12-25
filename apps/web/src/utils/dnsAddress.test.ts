import { describe, expect, it } from 'vitest'

import { isDnsAddress, optionalDnsAddress } from './dnsAddress'

describe('subscription DNS overrides', () => {
  it('accepts empty values and trims explicit addresses', () => {
    expect(optionalDnsAddress.parse('  ')).toBe('')
    expect(optionalDnsAddress.parse(' 127.0.0.1:5353 ')).toBe('127.0.0.1:5353')
    expect(optionalDnsAddress.parse('[::1]:53')).toBe('[::1]:53')
  })

  it.each([
    'dns..test:53',
    '0.0.0.0:53',
    '[::]:53',
    '[ff02::1]:53',
    '127.0.0.1:0',
    '127.0.0.1:65536',
    'http://dns.test/dns-query',
    'tls://dns.test/path',
    'https://user@dns.test/x',
    'quic://[ff02::1]:853',
    'https://0.0.0.0/x',
    'https://dns.test:0',
    "https://dns.test/x'bad",
    'tls://-bad.test',
    'tls://127.0.0.999',
  ])('rejects %s', (value) => {
    expect(optionalDnsAddress.safeParse(value).success).toBe(false)
  })

  it.each([
    'dns.test:53',
    'udp://1.1.1.1:53',
    'tcp://[::1]:53',
    'udp+tcp://dns.test',
    'tls://dns.test',
    'https://dns.test:8443/dns-query',
    'quic://dns.test',
    'h3://dns.test/dns-query',
    'dot://dns.test',
    'doq://dns.test',
    'doh://dns.test',
  ])('accepts %s only as a dedicated DNS server', (value) => {
    expect(optionalDnsAddress.parse(value)).toBe(value)
    expect(isDnsAddress(value)).toBe(false)
  })
})
