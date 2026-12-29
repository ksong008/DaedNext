import { describe, expect, it } from 'vitest'
import { adaptNodeLatencyProbeResults, mergeLatencySnapshot, rankedLatency } from './latency_result'

describe('latency snapshot reconciliation', () => {
  const older = { id: '12', alive: true, testedAt: '2026-12-29T08:00:00Z' }
  const newer = { ...older, alive: false, testedAt: '2026-12-29T08:01:00Z' }

  it('keeps a fresher manual result across a slow poll', () => {
    expect(mergeLatencySnapshot([newer], [older])).toEqual([newer])
  })

  it('accepts newer and corrected server results', () => {
    expect(mergeLatencySnapshot([older], [newer])).toEqual([newer])
    const corrected = { ...newer, alive: true }
    expect(mergeLatencySnapshot([newer], [corrected])).toEqual([corrected])
  })

  it('does not revive removed nodes or assume unknown timestamps are newer', () => {
    const other = { ...older, id: '15' }
    expect(mergeLatencySnapshot([newer], [other])).toEqual([other])
    expect(mergeLatencySnapshot([{ ...newer, testedAt: '' }], [older])).toEqual([older])
  })
})

it('ranks only unexpired explicit successes using server time and stable IPv4 preference', () => {
  const testedAt = new Date(1000_000).toISOString()
  const [item] = adaptNodeLatencyProbeResults(
    [
      {
        id: 1,
        testedAt,
        alive: true,
        latencyMs: 2,
        familyResults: [
          { family: 'ipv4', probeType: 'tcp', testedAt, status: 'ok', alive: true, latencyMs: 142 },
          { family: 'ipv6', probeType: 'tcp', testedAt, status: 'ok', alive: true, latencyMs: 2 },
        ],
      },
    ],
    { server_now: 2799, ttl_sec: 1800 },
  )
  const base = item.sampledAt!
  expect(rankedLatency(item, base).latencyMs).toBe(142)
  expect(rankedLatency(item, base + 1001).latencyMs).toBeNull()
  expect(rankedLatency({ ...item, alive: false }, base).latencyMs).toBeNull()
  expect(rankedLatency({ ...item, familyResults: [] }, base).latencyMs).toBeNull()
  expect(rankedLatency({ ...item, familyResults: item.familyResults?.slice(1) }, base).rankFamily).toBe('ipv6')
})
