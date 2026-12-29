import { expect, it, vi } from 'vitest'
import { TcpCheckHttpMethod, validCheckStatus } from './misc'
it('uses the health defaults only for new profiles', async () => {
  vi.stubGlobal('location', { protocol: 'http:', hostname: 'localhost' })
  const { DEFAULT_GROUP_POLICY, DEFAULT_CONFIG_WITH_LAN_INTERFACEs } = await import('./default')
  vi.unstubAllGlobals()
  expect(DEFAULT_GROUP_POLICY).toBe('min_moving_avg')
  expect(DEFAULT_CONFIG_WITH_LAN_INTERFACEs()).toMatchObject({
    tcpCheckHttpMethod: 'HEAD',
    checkTolerance: '20ms',
    checkInterval: '30s',
  })
  expect(Object.values(TcpCheckHttpMethod)).toEqual(['HEAD', 'GET'])
})
it('accepts only explicit HTTP response lists or automatic matching', () => {
  for (const codes of ['', '204', '200, 302']) expect(validCheckStatus(codes)).toBe(true)
  for (const codes of ['0', '199', '600', '200,', '20x']) expect(validCheckStatus(codes)).toBe(false)
})
