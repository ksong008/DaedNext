import { describe, expect, it } from 'vitest'
import { Policy } from '~/apis/types'
import { derivePoolStatus, tcpGroupHealth } from './pool_status'

describe('configuration next to runtime status', () => {
  const running = { running: true, runtimeRevision: { desiredMatchesActive: true } }
  const group = { name: 'sample', referenced: true, materializedCandidateCount: 0 }
  it('leaves startup and shutdown descriptions to the runtime', () => {
    expect(derivePoolStatus(undefined, []).configStatus).toBeNull()
    expect(derivePoolStatus({ ...running, running: false }, []).configStatus).toBeNull()
  })
  it('does not treat missing version data as applied', () => {
    expect(derivePoolStatus({ running: true }, []).configStatus).toBe('unknown')
    expect(derivePoolStatus(running, []).configStatus).toBe('aligned')
  })
  it('keeps pending changes and inconsistent states distinct', () => {
    const pending = { desiredMatchesActive: true, pending: true }
    expect(derivePoolStatus({ running: true, runtimeRevision: pending }, []).configStatus).toBe('pending')
    expect(
      derivePoolStatus({ running: true, runtimeRevision: { ...pending, activationIdentityConsistent: false } }, [])
        .configStatus,
    ).toBe('inconsistent')
  })
  it('keeps actionable group issues even if the runtime is stopped', () => {
    expect(derivePoolStatus({ running: false }, [group])).toEqual({
      blocked: ['sample'],
      problems: [group],
      configStatus: 'blocked',
    })
    const explicit = { desiredMatchesActive: true, desired: { blockedGroups: [] } }
    expect(derivePoolStatus({ running: true, runtimeRevision: explicit }, [group])).toEqual({
      blocked: [],
      problems: [group],
      configStatus: 'aligned',
    })
  })
})

it('distinguishes cold start, available and exhausted TCP pools', () => {
  const base = {
    policy: Policy.Random,
    runtimeTcpInitializing: true,
    runtimeCandidateCount: 10,
    runtimeAliveCandidateCount: 0,
  }
  expect(tcpGroupHealth(base)).toBe('pending')
  expect(tcpGroupHealth({ ...base, runtimeTcpInitializing: false })).toBe('down')
  expect(tcpGroupHealth({ ...base, runtimeAliveCandidateCount: 1 })).toBe('ready')
  expect(tcpGroupHealth({ ...base, policy: Policy.Fixed })).toBeNull()
  expect(tcpGroupHealth({ ...base, runtimeTcpInitializing: null })).toBeNull()
})
