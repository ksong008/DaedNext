import { describe, expect, it } from 'vitest'
import { generateMieruURL, parseMieruUrl, parseNodeUrl } from '../src'

const shareLink =
  'mierus://user%40mail:p%3Aa%2Bs%25s@[2001:db8::1]?profile=home&port=30775&protocol=TCP&handshake-mode=HANDSHAKE_STANDARD#%E8%8A%82%E7%82%B9'

describe('parsing Mieru share links', () => {
  it('round-trips an IPv6 endpoint, profile, name, and escaped credentials', () => {
    const parsed = parseMieruUrl(shareLink)!
    expect(parsed).toEqual({
      host: '2001:db8::1',
      port: 30775,
      username: 'user@mail',
      password: 'p:a+s%s',
      profile: 'home',
      name: '节点',
    })
    const link = generateMieruURL({ ...parsed, port: 443 })
    expect(link).toContain('@[2001:db8::1]?')
    expect(link).toContain('protocol=TCP&multiplexing=MULTIPLEXING_OFF')
    expect(parseNodeUrl(link)).toEqual({ type: 'mieru', data: { ...parsed, port: 443 } })
  })

  it.each([0, 1280, 1400, 1500])('keeps MTU %i when editing an official profile', (mtu) => {
    const link = 'mierus://u:p@proxy.example?handshake-mode=HANDSHAKE_STANDARD&mtu=' + mtu
      + '&multiplexing=MULTIPLEXING_OFF&port=30775&profile=default&protocol=TCP'
    const parsed = parseMieruUrl('  ' + link + '\n')!
    expect(parsed.mtu).toBe(mtu)
    expect(parseMieruUrl(generateMieruURL({ ...parsed, port: 443 }))?.mtu).toBe(mtu)
    expect(generateMieruURL({ ...parsed, mtu: undefined })).not.toContain('mtu=')
  })

  it.each(['', '-1', '1279', '1501', '14e2', '1400.0', '1400&mtu=0'])('rejects invalid mtu=%s', (mtu) => {
    expect(parseNodeUrl(shareLink.replace('profile=', 'mtu=' + mtu + '&profile='))).toBeNull()
  })

  it.each([
    'mieru://config',
    'mierus://user:pass@example.com:443?protocol=TCP',
    'mierus://user:pass@example.com?port=0&protocol=TCP',
    'mierus://user:pass@example.com?port=65536&protocol=TCP',
    'mierus://user:pass@example.com?port=443&port=444&protocol=TCP',
    'mierus://user:pass@example.com?port=443&protocol=UDP',
    'mierus://user:pass@example.com?port=443&protocol=TCP&multiplexing=MULTIPLEXING_HIGH',
    'mierus://user:pass@example.com?port=443&protocol=TCP&handshake-mode=other',
    'mierus://user:pass@example.com?port=443&protocol=TCP&unknown=1',
    `mierus://user:${'界'.repeat(22)}@example.com?port=443&protocol=TCP`,
  ])('rejects unsupported or invalid links (%s)', (link) => {
    expect(parseMieruUrl(link)).toBeNull()
    expect(parseNodeUrl(link)).toBeNull()
  })
})
