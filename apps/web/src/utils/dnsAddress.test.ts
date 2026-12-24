import { describe, expect, it } from 'vitest'

import { optionalDnsAddress } from './dnsAddress'

describe('subscription DNS overrides', () => {
  it('accepts empty values and trims explicit addresses', () => {
    expect(optionalDnsAddress.parse('  ')).toBe('')
    expect(optionalDnsAddress.parse(' 127.0.0.1:5353 ')).toBe('127.0.0.1:5353')
    expect(optionalDnsAddress.parse('[::1]:53')).toBe('[::1]:53')
  })

  it.each([
    'dns.test:53',
    '0.0.0.0:53',
    '[::]:53',
    '[ff02::1]:53',
    '127.0.0.1:0',
    '127.0.0.1:65536',
    'udp://1.1.1.1:53',
  ])('rejects %s', (value) => {
    expect(optionalDnsAddress.safeParse(value).success).toBe(false)
  })
})
