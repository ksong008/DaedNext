import { expect, it } from 'vitest'
import { buildLogNodeNames, levelNotice, outsideCapture, presentLog } from './logPresentation'
import { exportLogs } from './logSharing'
const row = {
  id: 2,
  ts: '2026-12-28T22:11:22+08:00',
  level: 'warn',
  message: 'PRIVATE message',
  fields: {
    event: 'dns_bind_query_failed',
    category: 'dns',
    op_id: 'op-14',
    peer: '[fd00::1234]:9001',
    mac: 'PRIVATE-MAC',
    pid: '5353',
    pname: 'PRIVATE-PROC',
    qname: 'site.example',
    outbound: 'node-7',
    error_code: 'timeout',
    elapsed_ms: '345',
    truncated: 'true',
    detail: 'PRIVATE',
    transport_attempts: 'PRIVATE',
  },
}
it('shows the client in daily mode and omits missing process data', () => {
  const fields = presentLog(row, false).fields
  for (const key of ['peer', 'mac', 'pid', 'pname', 'qname', 'outbound'] as const) {
    expect(fields[key]).toBe(row.fields[key])
  }
  expect(fields).not.toHaveProperty('detail')
  for (const pid of ['0', '00', '', '-1', 'invalid']) {
    const visible = presentLog({ ...row, fields: { pid, pname: ' ', peer: '192.0.2.3:77' } }, false)
    expect(visible.fields).toEqual({ peer: '192.0.2.3:77' })
  }
})
it('uses the alias, then subscription name, disambiguates duplicates and handles missing nodes', () => {
  const { display: names } = buildLogNodeNames(
    [
      { id: '1', tag: ' Custom ', name: 'original' },
      { id: '2', name: 'Same' },
    ],
    [
      { id: '3', tag: ' ', name: '订阅节点' },
      { id: '4', name: 'Same', subscriptionID: '12' },
    ],
    [{ id: '12', tag: '订阅A' }],
  )
  for (const [id, expected] of [
    ['1', 'Custom'],
    ['2', 'Same (Manual)'],
    ['3', '订阅节点'],
    ['4', 'Same (订阅A)'],
    ['5', '节点 #5'],
  ]) {
    const tag = `__daed_node_${id}`
    const input = { ...row, fields: { ...row.fields, dialer: tag, node_tag: tag } }
    expect(presentLog(input, false, names, '节点').fields).toMatchObject({ dialer: expected, node_tag: expected })
    expect(input.fields.dialer).toBe(tag)
    const masked = presentLog(input, true, names)
    expect(JSON.stringify(masked)).not.toMatch(
      /PRIVATE|__daed|5353|fd00|original|Custom|Same|订阅节点|site.example|node-7/,
    )
    expect(
      JSON.parse(exportLogs([input], '1', { category: 'all', level: 'all', searched: false }, false, { strict: true }))
        .items[0],
    ).toEqual(masked)
  }
  expect(presentLog({ ...row, fields: { dialer: 'direct', node_tag: 'my-proxy' } }, false, names).fields).toEqual({
    dialer: 'direct',
    node_tag: 'my-proxy',
  })
})
it('never substitutes links or credentials for a name and suppresses unsafe identity fields', () => {
  const { display: names } = buildLogNodeNames([
    { id: '5', name: 'proxy://private.example', tag: 'password=private' },
    { id: '6', name: 'safe', tag: 'Authorization: Bearer private' },
    { id: '7', name: '__daed_node_8' },
  ])
  const fields = {
    dialer: '__daed_node_5',
    node_tag: '__daed_node_6',
    pname: 'token=private',
    mac: 'https://private',
    device: 'cookie=private',
  }
  expect(presentLog({ ...row, fields }, false, names).fields).toEqual({ dialer: 'Node #5', node_tag: 'safe' })
  expect(names.has('7')).toBe(false)
})
it('exports the strict projection when privacy masking is enabled, with no raw fields or search text', () => {
  const exported = exportLogs([row], '7', { category: 'dns', level: 'warn+', searched: true }, false, { strict: true })
  expect(exported).not.toMatch(/PRIVATE|fd00|node-7|site.example|op-14/)
  expect(JSON.parse(exported).items).toEqual([presentLog(row, true)])
  expect(exported).toContain('timeout')
})
it('distinguishes stored history from ongoing capture', () => {
  expect(levelNotice('trace', 'debug+', 'dns')).toBe('dnsNotice')
  expect(levelNotice('warn', 'info', 'all')).toBe('oldNotice')
  expect(levelNotice('warn', 'info+', 'all')).toBe('aboveNotice')
})

it('disambiguates by subscription before id without exposing private subscription URLs', () => {
  const { display: names } = buildLogNodeNames(
    [],
    [
      { id: '1', name: 'Tokyo', subscriptionID: '1' },
      { id: '2', name: 'Tokyo', subscriptionID: '2' },
      { id: '3', name: 'Tokyo', subscriptionID: '1' },
      { id: '4', name: 'Tokyo', subscriptionID: '3' },
      { id: '5', name: 'Tokyo', subscriptionID: '4' },
      { id: '6', name: 'Tokyo', subscriptionID: '5' },
    ],
    [
      { id: '1', tag: 'A' },
      { id: '2', tag: 'B' },
      { id: '3', tag: 'https://private' },
      { id: '4', tag: 'B' },
    ],
    { manual: '手动', subscription: '订阅' },
  )
  expect([...names.values()]).toEqual([
    'Tokyo (A) #1',
    'Tokyo (B) #2',
    'Tokyo (A) #3',
    'Tokyo (订阅 #3)',
    'Tokyo (B) #5',
    'Tokyo (订阅 #5)',
  ])
  const uniqueSources = buildLogNodeNames(
    [],
    [
      { id: '1', name: 'Paris', subscriptionID: '1' },
      { id: '2', name: 'Paris', subscriptionID: '2' },
    ],
    [
      { id: '1', tag: 'A' },
      { id: '2', tag: 'B' },
    ],
  )
  expect([...uniqueSources.display.values()]).toEqual(['Paris (A)', 'Paris (B)'])
})

it('distinguishes detailed history from new captures and explains DNS requirements', () => {
  expect(outsideCapture('info', 'trace')).toBe(true)
  expect(outsideCapture('info', 'debug')).toBe(true)
  for (const level of ['info', 'warning', 'error', 'fatal', 'panic']) expect(outsideCapture('info', level)).toBe(false)
  expect(outsideCapture('', 'trace')).toBe(false)
  expect(levelNotice('info', 'all', 'dns')).toBe('dnsCaptureNotice')
})
