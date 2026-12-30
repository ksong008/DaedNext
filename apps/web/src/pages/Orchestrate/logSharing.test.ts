import { expect, it } from 'vitest'
import { buildLogNodeNames } from './logPresentation'
import { exportLogs, shareLog } from './logSharing'

const names = buildLogNodeNames(
  [{ id: '725', tag: '[US]West', name: 'original' }],
  [
    { id: '111', name: 'Paris', subscriptionID: '441' },
    { id: '112', name: 'Paris', subscriptionID: '442' },
    { id: '113', name: 'Paris', subscriptionID: '441' },
    { id: '114', name: 'Paris', subscriptionID: '443' },
  ],
  [
    { id: '441', tag: 'A' },
    { id: '442', tag: 'B' },
    { id: '443', tag: 'https://private.example' },
  ],
)
const daily = { strict: false, nodeName: names.sharedName } as const
const filter = { level: 'all', category: 'all', searched: true }
const row = { id: 12, level: 'info', ts: '2026-12-30T01:02:03Z', message: 'PRIVATE' }
const context = {
  category: 'tcp',
  event: 'tcp_connection_finished',
  outcome: 'ok',
  stage: 'close',
  bytes_client_to_proxy: '517',
  bytes_proxy_to_client: '4075',
  elapsed_ms: '561',
  network: 'tcp4',
  outbound: 'ai',
  policy: 'fixed',
  sniffed: 'www.example.com',
}
const fields = {
  ...context,
  dialer: '__daed_node_725',
  peer: '192.0.2.1:59638',
  ip: '198.51.100.50:443',
  mac: '00:11:22:33:44:55',
  pid: '8721',
  pname: 'PRIVATE',
  detail: 'PRIVATE',
  authorization: 'PRIVATE',
}
const entry = { ...row, fields }
const project = (data: Record<string, string>) => shareLog({ ...row, fields: data }, daily).fields

it('preserves the TCP diagnosis with masked addresses and the resolved name in copy and export', () => {
  const shared = shareLog(entry, daily)
  expect(shared.fields).toEqual({
    ...context,
    dialer: '[US]West',
    peer: '192.*.*.*:59638',
    ip: '198.*.*.*:443',
    mac: '00:**:**:**:**:**',
  })
  const text = exportLogs([entry], '3', filter, false, daily)
  expect(text).not.toMatch(/PRIVATE|725|original|8721|192\.0|51\.100|00:11/)
  expect(JSON.parse(text)).toMatchObject({ redaction: 'diagnostic', firstId: 12, lastId: 12, items: [shared] })
  expect(fields.dialer).toBe('__daed_node_725')
  const strict = exportLogs([entry], '3', filter, false, { strict: true })
  expect(strict).not.toMatch(/West|example|59638|443|PRIVATE|725|8721|outbound|mac|peer/)
  expect(JSON.parse(strict).items).toEqual([shareLog(entry, { strict: true })])
})

it('disambiguates names with subscription labels only and never falls back to IDs or links', () => {
  expect(project({ dialer: '__daed_node_111', node_tag: '__daed_node_112' })).toEqual({
    dialer: 'Paris (A)',
    node_tag: 'Paris (B)',
  })
  expect(project({ dialer: '113', node_tag: '__daed_node_114' })).toEqual({ dialer: 'Paris (A)', node_tag: 'Paris' })
  expect(project({ dialer: '__daed_node_999', node_tag: '888' })).toEqual({})
  expect(project({ dialer: 'direct', node_tag: '[US]West' })).toEqual({
    dialer: 'direct',
    node_tag: '[US]West',
  })
})

it('masks IPv6, mapped IPv4, MAC and alternate paths without losing DNS and UDP context', () => {
  expect(
    project({
      peer: '[2001:db8::5533]:42000',
      client_ip: 'fd00::ab',
      src: '[::ffff:192.0.2.9]:41',
      original_dst: '192.0.2.5:53',
      dial_target: 'server.example:443',
      direct_target: '[fe80::1234]:80',
      qname: 'www.example.',
      qtype: 'AAAA',
      upstream: '1.1.1.1:53',
      sniffed_domain: '192.0.2.1',
      mac: 'AA-02-B3-C4-DE-00',
      request_bytes: '80',
      reply_forwarded: 'true',
      error_code: 'timeout',
    }),
  ).toEqual({
    peer: '[2001:*:*:*:*:*:*:*]:42000',
    client_ip: 'fd00:*:*:*:*:*:*:*',
    src: '[0:*:*:*:*:*:*:*]:41',
    original_dst: '192.*.*.*:53',
    dial_target: 'server.example:443',
    direct_target: '[fe80:*:*:*:*:*:*:*]:80',
    qname: 'www.example.',
    qtype: 'AAAA',
    upstream: '1.*.*.*:53',
    sniffed_domain: '192.*.*.*',
    mac: 'AA:**:**:**:**:**',
    request_bytes: '80',
    reply_forwarded: 'true',
    error_code: 'timeout',
  })
})

it('drops malformed clients, embedded addresses, reverse DNS and unsafe metadata', () => {
  expect(
    project({
      mac: '10:11:22:33:invalid',
      peer: 'alice.local:99',
      client: '192.0.2.3:99999',
      src_ip: '999.555.0.1',
      ip: '[not:ip]:22',
      target_ip: '192.0.2.3 secret',
      sniffed: '1.0.0.127.in-addr.arpa.',
      dialer: 'fast 10.0.0.1',
      node_tag: 'host [2001:db8::ca]',
      outbound: '01-02-03-04-05-06',
      qname: '0123.ip6.arpa',
      upstream: 'https://private/dns?token=private',
      proxy_group: 'Authorization: Basic secret',
      final_outbound: '__daed_node_345',
      network: 'token=secret',
      error: 'secret',
      detail: 'secret',
      transport_attempts: 'secret',
    }),
  ).toEqual({})
})
