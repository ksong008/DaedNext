import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_CONFIG_WITH_LAN_INTERFACEs } from '~/constants/default'
import { UTLSImitate } from '~/constants/misc'
import { RESIDENT_RUNTIME_PROFILES } from '../types'
import { normalizeConfigGlobal } from './configuration'

vi.hoisted(() => {
  vi.stubGlobal('location', { protocol: 'http:', hostname: '127.0.0.1' })
})

describe('performance profile', () => {
  it('uses automatic selection for new and legacy configurations', () => {
    expect(DEFAULT_CONFIG_WITH_LAN_INTERFACEs().residentRuntimeProfile).toBe('auto')
    expect(normalizeConfigGlobal({ logLevel: 'info' }).residentRuntimeProfile).toBe('auto')
  })

  it.each(RESIDENT_RUNTIME_PROFILES)('preserves %s and explicit resource limits', (residentRuntimeProfile) => {
    const config = { residentRuntimeProfile, residentTcpConnectionLimit: 1000 }
    expect(normalizeConfigGlobal(config)).toMatchObject(config)
  })
})

describe('uTLS fingerprints', () => {
  it('keeps plain TLS as the default and selects automatic Chrome when uTLS is enabled', () => {
    expect(DEFAULT_CONFIG_WITH_LAN_INTERFACEs()).toMatchObject({ tlsImplementation: 'tls', utlsImitate: 'chrome_auto' })
  })

  it.each([
    'chrome',
    'chrome_auto',
    'chrome_155',
    'chrome_152',
    'chrome_132',
    'firefox',
    'firefox_auto',
    'firefox_150',
    'firefox_105',
    'safari',
    'safari_auto',
    'safari_27_2',
    'safari_16_0',
  ])('offers and preserves %s', (utlsImitate) => {
    expect(Object.values(UTLSImitate)).toContain(utlsImitate)
    expect(normalizeConfigGlobal({ utlsImitate }).utlsImitate).toBe(utlsImitate)
  })
})
