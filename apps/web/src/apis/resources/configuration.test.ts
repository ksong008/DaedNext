import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_CONFIG_WITH_LAN_INTERFACEs } from '~/constants/default'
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
