import { parseNodeUrl } from '@daeuniverse/dae-node-parser'
import { afterEach, expect, it, vi } from 'vitest'
import { mieruProtocol } from './mieru'

afterEach(() => vi.unstubAllGlobals())

it('generates a Mieru node and preserves its settings when editing', async () => {
  vi.stubGlobal('location', { hostname: '127.0.0.1', origin: 'http://127.0.0.1', protocol: 'http:' })
  const { adaptNode } = await import('../../../apis/resources/nodes')
  const fields = mieruProtocol.schema.parse({
    host: ' proxy.example ',
    port: 30775,
    mtu: 1400,
    username: 'user@home',
    password: 'pass:?#',
    name: 'Mieru node',
  })
  const link = mieruProtocol.generateLink(fields)
  const node = adaptNode({ id: 1, link, protocol: 'mieru', address: 'proxy.example:30775', name: 'Mieru node' })
  expect(node).toMatchObject({ protocol: 'mieru', transport: 'TCP', address: 'proxy.example:30775' })
  expect(parseNodeUrl(link)).toMatchObject({ type: 'mieru', data: fields })
  const edit = mieruProtocol.schema.parse(mieruProtocol.parseLink!(node.link))
  const updated = mieruProtocol.generateLink(mieruProtocol.schema.parse({ ...edit, port: 443 }))
  expect(updated).toContain('port=443')
  expect(updated).toContain('mtu=1400')
  expect(mieruProtocol.generateLink({ ...edit, mtu: 0 })).toContain('mtu=0')
  expect(mieruProtocol.generateLink({ ...edit, mtu: undefined })).not.toContain('mtu=')
  expect(mieruProtocol.schema.safeParse({ ...fields, mtu: 1279 }).success).toBe(false)
  expect(mieruProtocol.schema.safeParse({ ...fields, host: 'proxy.example:443' }).success).toBe(false)
})
